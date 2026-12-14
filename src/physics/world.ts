import Matter from 'matter-js';
import { CONFIG, type GameConfig, speedForPower } from '../game/config';
import { clamp, degToRad } from '../game/math';
import { fighterBounds, type FighterBounds, type MapDef } from '../game/maps';
import type { PhysicsEvent, Side, Vec2 } from '../game/types';
import { ObstacleField, type ObstacleProbe } from './obstacles';
import { carveCrater, heightAt, isVoidX, solidRuns, type TerrainModel } from './terrain';

const { Bodies, Body, Composite, Engine, Query } = Matter;

/**
 * 碰撞分组：空气墙只挡角色，不挡炮弹。
 * Matter 的规则是双向的 —— a.mask & b.category 与 b.mask & a.category 都要非零。
 */
const CAT = {
  /** 地形、边界墙、地面（Matter 默认分组）。 */
  world: 0x0001,
  fighter: 0x0002,
  shell: 0x0004,
  barrier: 0x0008,
};

export interface FighterRender {
  x: number;
  y: number;
  grounded: boolean;
}

export interface RenderData {
  player: FighterRender;
  ai: FighterRender;
  shell: Vec2 | null;
  trail: Vec2[];
}

/**
 * 物理世界封装。
 *
 * 分工：
 *  - Matter 负责刚体运动、碰撞检测、弹性/摩擦衰减、位置修正；
 *  - 本文件把「重力 + 风力」作为弹道参数逐步施加到炮弹速度上
 *    （不依赖 Matter 的力单位换算，跨帧率一致、可复现）；
 *  - 中部几何障碍物走解析碰撞（见 obstacles.ts），只改炮弹速度与位置；
 *  - 伤害、回合、胜负不在这里，World 只吐事实事件。
 */
export class World {
  readonly cfg: GameConfig;
  readonly engine: Matter.Engine;
  terrain: TerrainModel;
  wind = 0;

  private map: MapDef | null = null;
  private bounds: { player: FighterBounds; ai: FighterBounds } | null = null;
  private segments: Array<Matter.Body | null> = [];
  private walls: Matter.Body[] = [];
  private barriers: Matter.Body[] = [];
  private fighters: Record<Side, Matter.Body>;
  private sizes!: Record<Side, { width: number; height: number }>;
  private moveDir: Record<Side, -1 | 0 | 1> = { player: 0, ai: 0 };
  /** 本步实际横向位移（引擎积分之后测量）：Match 用它判断"是否真的走了"。 */
  private moveDx: Record<Side, number> = { player: 0, ai: 0 };
  /** 本步是否在顶着边界往外推（这种输入不消耗移动预算）。 */
  private blockedPushing: Record<Side, boolean> = { player: false, ai: false };
  private lastBlockAt: Record<Side, number> = { player: -9999, ai: -9999 };
  private grounded: Record<Side, boolean> = { player: false, ai: false };
  private shell: Matter.Body | null = null;
  private obstacleField: ObstacleField | null = null;

  private events: PhysicsEvent[] = [];
  private trail: Vec2[] = [];
  private shellAgeMs = 0;
  private slowMs = 0;
  private hitFlags: Record<Side, boolean> = { player: false, ai: false };
  private lastImpactSpeed = 0;
  private lastBumpAt = -9999;
  private timeMs = 0;
  private exploded = false;

  private prev: { player: FighterRender; ai: FighterRender; shell: Vec2 | null };
  private cur: { player: FighterRender; ai: FighterRender; shell: Vec2 | null };

  constructor(terrain: TerrainModel, cfg: GameConfig = CONFIG) {
    this.cfg = cfg;
    this.terrain = terrain;
    this.sizes = {
      player: { width: cfg.fighter.width, height: cfg.fighter.height },
      ai: { width: cfg.fighter.width, height: cfg.fighter.height },
    };

    this.engine = Engine.create({ enableSleeping: false });
    this.engine.gravity.x = 0;
    this.engine.gravity.y = 0;
    this.engine.gravity.scale = 0;
    this.engine.positionIterations = cfg.physics.positionIterations;
    this.engine.velocityIterations = cfg.physics.velocityIterations;

    this.buildTerrain();
    this.buildWalls();
    this.buildBarriers();
    this.fighters = {
      player: this.createFighter('player'),
      ai: this.createFighter('ai'),
    };
    Composite.add(this.engine.world, [this.fighters.player, this.fighters.ai]);

    const p = this.posOf(this.fighters.player);
    const a = this.posOf(this.fighters.ai);
    this.prev = { player: { ...p, grounded: true }, ai: { ...a, grounded: true }, shell: null };
    this.cur = { player: { ...p, grounded: true }, ai: { ...a, grounded: true }, shell: null };
    this.refreshGrounded();
  }

  // ---------------------------------------------------------------- 地图

  /** 设定当前地图：决定空气墙、角色活动范围与中部障碍物。需在 reset 前调用。 */
  setMap(map: MapDef): void {
    this.map = map;
    this.bounds = fighterBounds(map, this.cfg);
    this.rebuildBarriers();
  }

  get mapDef(): MapDef | null {
    return this.map;
  }

  /** 中部随机障碍物；没有障碍物的地图返回 null。 */
  get obstacles(): ObstacleField | null {
    return this.obstacleField;
  }

  // ---------------------------------------------------------------- 地形

  private buildTerrain(): void {
    const bodies: Matter.Body[] = [];
    this.segments = new Array(Math.max(0, this.terrain.sampleCount - 1)).fill(null);
    for (const run of solidRuns(this.terrain)) {
      for (let i = run.from; i < run.to; i++) {
        const body = this.segmentBody(i);
        if (!body) continue;
        this.segments[i] = body;
        bodies.push(body);
      }
    }
    Composite.add(this.engine.world, bodies);
  }

  private segmentBody(i: number): Matter.Body | null {
    const { spacing, heights } = this.terrain;
    const x0 = i * spacing;
    const y0 = heights[i];
    const x1 = (i + 1) * spacing;
    const y1 = heights[i + 1];
    if (!Number.isFinite(y0) || !Number.isFinite(y1)) return null;
    const dx = x1 - x0;
    const dy = y1 - y0;
    const len = Math.hypot(dx, dy) || 1;
    const angle = Math.atan2(dy, dx);
    const t = this.cfg.terrain.segmentThickness;
    // 方向向量右侧（顺时针 90°）即向下法线，把矩形整体压到地表线以下。
    const nx = -dy / len;
    const ny = dx / len;
    return Bodies.rectangle((x0 + x1) / 2 + nx * (t / 2), (y0 + y1) / 2 + ny * (t / 2), len + 3, t, {
      isStatic: true,
      angle,
      friction: this.cfg.physics.shellFriction,
      restitution: this.cfg.physics.shellRestitution,
      label: 'terrain',
    });
  }

  private buildWalls(): void {
    const { width, height } = this.cfg.world;
    this.walls = [
      Bodies.rectangle(-30, height / 2, 60, height * 3, { isStatic: true, label: 'wall' }),
      Bodies.rectangle(width + 30, height / 2, 60, height * 3, { isStatic: true, label: 'wall' }),
      Bodies.rectangle(width / 2, height + 260, width * 2, 120, { isStatic: true, label: 'floor' }),
    ];
    Composite.add(this.engine.world, this.walls);
  }

  /**
   * 中央空气墙：立在虚空两侧，只和角色分组碰撞。
   * 炮弹的 mask 里没有 barrier 位，所以照常穿过。
   */
  private buildBarriers(): void {
    const center = this.map?.center;
    if (!center) return;
    const { height } = this.cfg.world;
    const thickness = 40;
    const mask = CAT.fighter;
    this.barriers = [center.left, center.right].map((x) =>
      Bodies.rectangle(x, height / 2, thickness, height * 2.6, {
        isStatic: true,
        label: 'barrier',
        collisionFilter: { category: CAT.barrier, mask, group: 0 },
      }),
    );
    Composite.add(this.engine.world, this.barriers);
  }

  private rebuildBarriers(): void {
    if (this.barriers.length > 0) Composite.remove(this.engine.world, this.barriers);
    this.barriers = [];
    this.buildBarriers();
  }

  /** 地形破坏后重建受影响分段，视觉与碰撞体保持同步。 */
  private rebuildSegments(from: number, to: number): void {
    for (let i = from; i <= to; i++) {
      const old = this.segments[i];
      if (!old) continue;
      Composite.remove(this.engine.world, old);
      const next = this.segmentBody(i);
      this.segments[i] = next;
      if (next) Composite.add(this.engine.world, next);
    }
  }

  carveAt(x: number, y: number): boolean {
    const d = this.cfg.terrain.destruction;
    if (!d.enabled) return false;
    const range = carveCrater(this.terrain, x, y, d.radius, d.depth);
    if (!range) return false;
    this.rebuildSegments(range.from, range.to);
    return true;
  }

  private solidSegments(): Matter.Body[] {
    const out: Matter.Body[] = [];
    for (const s of this.segments) if (s) out.push(s);
    return out;
  }

  // ---------------------------------------------------------------- 角色

  /** 设置某个角色的碰撞盒尺寸（角色外观不同，盒子也不同）。需在 reset/开局前调用。 */
  setFighterSize(side: Side, size: { width: number; height: number }): void {
    this.sizes[side] = {
      width: Math.max(16, Math.round(size.width)),
      height: Math.max(24, Math.round(size.height)),
    };
  }

  fighterSize(side: Side): { width: number; height: number } {
    return this.sizes[side];
  }

  private createFighter(side: Side): Matter.Body {
    const { spawnX, frictionAir } = this.cfg.fighter;
    const { width, height } = this.sizes[side];
    const x = spawnX[side === 'player' ? 0 : 1];
    const y = heightAt(this.terrain, x) - height / 2 - 2;
    const body = Bodies.rectangle(x, y, width, height, {
      chamfer: { radius: 8 },
      friction: 0.05,
      frictionStatic: 0.12,
      frictionAir,
      restitution: 0,
      density: 0.002,
      label: `fighter-${side}`,
      collisionFilter: {
        category: CAT.fighter,
        // 地形 / 对手 / 炮弹 / 空气墙，四类都要能碰到。
        mask: CAT.world | CAT.fighter | CAT.shell | CAT.barrier,
        group: 0,
      },
    });
    Body.setInertia(body, Infinity);
    return body;
  }

  placeFighters(): void {
    for (const side of ['player', 'ai'] as const) {
      const b = this.fighters[side];
      const x = this.cfg.fighter.spawnX[side === 'player' ? 0 : 1];
      const y = heightAt(this.terrain, x) - this.sizes[side].height / 2 - 2;
      Body.setPosition(b, { x, y });
      Body.setVelocity(b, { x: 0, y: 0 });
      Body.setAngle(b, 0);
    }
    this.refreshGrounded();
    this.syncNow();
  }

  setMove(side: Side, dir: -1 | 0 | 1): void {
    this.moveDir[side] = dir;
  }

  private refreshGrounded(): void {
    const segments = this.solidSegments();
    for (const side of ['player', 'ai'] as const) {
      this.grounded[side] = Query.collides(this.fighters[side], segments).length > 0;
    }
  }

  /**
   * 角色也吃重力。Matter 引擎的重力是关掉的（弹道由游戏逻辑算），
   * 所以角色必须自己补上，否则走下坡时会悬在半空、只升不降。
   */
  private applyFighterGravity(dtMs: number): void {
    const dt = dtMs / 1000;
    const dv = (this.cfg.physics.gravity * dt) / 60; // px/步
    const maxFall = 18; // px/步，避免高速下坠穿地形
    for (const side of ['player', 'ai'] as const) {
      const b = this.fighters[side];
      const vy = Math.min(b.velocity.y + dv, maxFall);
      Body.setVelocity(b, { x: b.velocity.x, y: vy });
    }
  }

  private applyMove(): void {
    const { moveSpeed } = this.cfg.fighter;
    const maxVx = 4.6; // px/step，防止被击退或碰撞弹飞
    for (const side of ['player', 'ai'] as const) {
      const b = this.fighters[side];
      const dir = this.moveDir[side];
      const v = b.velocity;
      if (this.grounded[side]) {
        // 站立时横向速度直接归零：既站得住，也不会顺着坡度慢慢下滑。
        const vx = dir !== 0 ? (dir * moveSpeed) / 60 : 0;
        Body.setVelocity(b, { x: clamp(vx, -maxVx, maxVx), y: v.y });
      } else if (dir !== 0) {
        // 空中只给很小的控制力，避免"飞天"。
        Body.setVelocity(b, { x: clamp(v.x + dir * 0.28, -maxVx, maxVx), y: v.y });
      } else {
        Body.setVelocity(b, { x: clamp(v.x * 0.93, -maxVx, maxVx), y: v.y });
      }
      // 有空气墙的地图按侧收紧活动范围，角色停在墙前而不是贴着边界。
      Body.setAngle(b, 0);
      Body.setAngularVelocity(b, 0);
    }
  }

  /**
   * 边界修正放在引擎积分之后：位置永远不会越界（贴墙时不会出现半像素抖动），
   * 而且只抵消"往墙里顶"的那部分速度 —— 若整个清零，就没法再往回走。
   */
  private clampToBounds(): void {
    const { minX, maxX } = this.cfg.fighter;
    for (const side of ['player', 'ai'] as const) {
      const b = this.fighters[side];
      const bounds = this.bounds?.[side] ?? { min: minX, max: maxX };
      const x = clamp(b.position.x, bounds.min, bounds.max);
      const hitEdge = x !== b.position.x;
      const atMax = x >= bounds.max - 0.001;
      const atMin = x <= bounds.min + 0.001;
      const dir = this.moveDir[side];
      // 必须"人就在边界上"且"还往边界外顶"才算撞墙。
      // 只看方向的话，人在场地中间往左走也会被当成撞墙（墙会莫名闪光、还不扣预算）。
      const pushingOut = (atMax && dir > 0) || (atMin && dir < 0);

      if (hitEdge) {
        const vx = b.velocity.x;
        const kept = atMax ? Math.min(vx, 0) : Math.max(vx, 0);
        Body.setPosition(b, { x, y: b.position.y });
        Body.setVelocity(b, { x: kept, y: b.velocity.y });
      }

      this.blockedPushing[side] = pushingOut;
      if (pushingOut && this.timeMs - this.lastBlockAt[side] > 480) {
        this.lastBlockAt[side] = this.timeMs;
        this.events.push({ type: 'fighterBlocked', side, x, y: b.position.y });
      }
    }
  }

  /** 上一步真正走了多少像素（负数=往左）。 */
  movedDx(side: Side): number {
    return this.moveDx[side];
  }

  /** 受击击退：物理表现放在这里，伤害数值由 Match 决定。 */
  knockback(side: Side, fromX: number): void {
    const b = this.fighters[side];
    const dir = b.position.x >= fromX ? 1 : -1;
    const k = this.cfg.damage.knockback / 60;
    Body.setVelocity(b, { x: dir * k, y: -k * 0.45 });
    this.grounded[side] = false;
  }

  // ---------------------------------------------------------------- 炮弹

  launch(side: Side, angleDeg: number, power: number): Vec2 {
    const body = this.fighters[side];
    const facing = side === 'player' ? 1 : -1;
    const rad = degToRad(angleDeg);
    const speed = speedForPower(power, this.cfg);
    const { shellRadius, shellRestitution, shellFriction, shellFrictionAir } = this.cfg.physics;

    let x = body.position.x + facing * Math.cos(rad) * this.cfg.launch.muzzleOffsetX;
    let y = body.position.y - Math.sin(rad) * this.cfg.launch.muzzleOffsetX + this.cfg.launch.muzzleOffsetY;
    const ground = heightAt(this.terrain, x);
    if (y > ground - shellRadius - 4) y = ground - shellRadius - 4;

    const shell = Bodies.circle(x, y, shellRadius, {
      restitution: shellRestitution,
      friction: shellFriction,
      frictionAir: shellFrictionAir,
      density: 0.002,
      label: 'shell',
      collisionFilter: {
        category: CAT.shell,
        // 只和地形/对手碰撞：空气墙与中部障碍物都不走 Matter。
        mask: CAT.world | CAT.fighter,
        group: 0,
      },
    });
    Body.setVelocity(shell, {
      x: (Math.cos(rad) * speed * facing) / 60,
      y: (-Math.sin(rad) * speed) / 60,
    });

    Composite.add(this.engine.world, shell);
    this.shell = shell;
    this.events.length = 0;
    this.trail = [{ x, y }];
    this.shellAgeMs = 0;
    this.slowMs = 0;
    this.hitFlags = { player: false, ai: false };
    this.exploded = false;
    this.lastImpactSpeed = speed;
    this.prev.shell = { x, y };
    this.cur.shell = { x, y };
    return { x, y };
  }

  get shellActive(): boolean {
    return this.shell !== null;
  }

  get shellPos(): Vec2 | null {
    return this.shell ? this.posOf(this.shell) : null;
  }

  private removeShell(): void {
    if (!this.shell) return;
    Composite.remove(this.engine.world, this.shell);
    this.shell = null;
    this.trail = [];
    this.cur = { ...this.cur, shell: null };
    this.prev = { ...this.prev, shell: null };
  }

  /**
   * 与中部几何障碍物的碰撞：沿本步位移做几次采样，
   * 命中描边就把炮弹推出去并沿法线反弹（环中间是空的，可以穿过去）。
   */
  private bounceOffObstacles(from: Vec2, to: Vec2): void {
    const field = this.obstacleField;
    const shell = this.shell;
    if (!field || !shell || field.list.length === 0) return;

    const r = this.cfg.physics.shellRadius;
    const samples = 3;
    let hit: ObstacleProbe | null = null;
    for (let i = 1; i <= samples; i++) {
      const t = i / samples;
      const px = from.x + (to.x - from.x) * t;
      const py = from.y + (to.y - from.y) * t;
      const found = field.probe(px, py, r);
      if (found) {
        hit = found;
        break;
      }
    }
    if (!hit) return;

    const v = shell.velocity;
    const vx = v.x * 60;
    const vy = v.y * 60;
    const speed = Math.hypot(vx, vy);
    const dot = vx * hit.nx + vy * hit.ny;

    Body.setPosition(shell, { x: hit.x, y: hit.y });

    if (dot < 0) {
      const e = this.cfg.obstacles.bumpRestitution;
      const nx = (vx - (1 + e) * dot * hit.nx) * 0.97;
      const ny = (vy - (1 + e) * dot * hit.ny) * 0.97;
      const capped = Math.min(Math.hypot(nx, ny), this.cfg.physics.maxShellSpeed);
      const k = capped / (Math.hypot(nx, ny) || 1);
      Body.setVelocity(shell, { x: (nx * k) / 60, y: (ny * k) / 60 });
    }

    if (speed > 90) {
      this.events.push({ type: 'shellObstacleBump', impact: speed, x: hit.x, y: hit.y });
    }
  }

  private applyShellDynamics(dtMs: number): void {
    const shell = this.shell;
    if (!shell) return;
    const dt = dtMs / 1000;
    const v = shell.velocity;
    let vx = v.x * 60 + this.wind * dt;
    let vy = v.y * 60 + this.cfg.physics.gravity * dt;
    const speed = Math.hypot(vx, vy);
    const max = this.cfg.physics.maxShellSpeed;
    if (speed > max) {
      vx = (vx / speed) * max;
      vy = (vy / speed) * max;
    }
    this.lastImpactSpeed = Math.min(speed, max);
    Body.setVelocity(shell, { x: vx / 60, y: vy / 60 });
  }

  private inspectShell(dtMs: number): void {
    const shell = this.shell;
    if (!shell) return;
    this.shellAgeMs += dtMs;

    const p = this.posOf(shell);
    const v = shell.velocity;
    const speed = Math.hypot(v.x, v.y) * 60;

    if (speed > 45) {
      this.trail.push({ x: p.x, y: p.y });
      if (this.trail.length > 42) this.trail.shift();
    }

    // 角色直击优先于地形爆炸
    for (const side of ['player', 'ai'] as const) {
      if (this.hitFlags[side]) continue;
      if (Query.collides(shell, [this.fighters[side]]).length > 0) {
        this.hitFlags[side] = true;
        this.exploded = true;
        const v = shell.velocity;
        Body.setVelocity(shell, { x: v.x * 0.45, y: v.y * 0.45 });
        this.events.push({
          type: 'shellFighterHit',
          side,
          impact: this.lastImpactSpeed,
          x: p.x,
          y: p.y,
        });
      }
    }

    const terrainHits = Query.collides(shell, this.solidSegments());
    if (terrainHits.length > 0 && this.shellAgeMs > 50) {
      // 落地爆炸：弹坑/伤害由 Match 结算，这里只报事实。
      if (!this.exploded && this.lastImpactSpeed > 220) {
        this.exploded = true;
        this.events.push({ type: 'shellExplode', impact: this.lastImpactSpeed, x: p.x, y: p.y });
      }
      // 滚动阻尼：Matter 的圆体没有滚动摩擦，不加这一层炮弹会一直滚。
      const v = shell.velocity;
      const speedNow = Math.hypot(v.x, v.y) * 60;
      const damp = speedNow < 140 ? 0.86 : speedNow < 320 ? 0.965 : 0.996;
      Body.setVelocity(shell, { x: v.x * damp, y: v.y * damp });

      if (this.lastImpactSpeed > 110 && this.timeMs - this.lastBumpAt > 90) {
        this.lastBumpAt = this.timeMs;
        this.events.push({ type: 'shellTerrainBump', impact: this.lastImpactSpeed, x: p.x, y: p.y });
      }
      if (this.cfg.terrain.destruction.enabled && this.lastImpactSpeed > 380) {
        this.carveAt(p.x, p.y);
      }
    }

    const restSpeed = this.cfg.physics.restSpeed;
    if (speed < restSpeed) this.slowMs += dtMs;
    else this.slowMs = 0;

    // 掉进中部的虚空：没落地就结束了，早点收掉，别让它一路掉到世界外
    const fellIntoVoid = p.y > this.cfg.world.height + 40 && isVoidX(this.terrain, p.x);
    const out =
      fellIntoVoid || p.x < -120 || p.x > this.cfg.world.width + 120 || p.y > this.cfg.world.height + 200;

    if (out) {
      this.events.push({ type: 'shellOut', x: p.x, y: p.y });
      this.removeShell();
      return;
    }
    if (this.slowMs >= this.cfg.physics.restMs || this.shellAgeMs >= this.cfg.physics.maxShellLifeMs) {
      this.events.push({ type: 'shellSettled', x: p.x, y: p.y });
      this.removeShell();
    }
  }

  // ---------------------------------------------------------------- 主循环

  step(dtMs: number): void {
    this.timeMs += dtMs;
    this.prev = {
      player: { ...this.cur.player },
      ai: { ...this.cur.ai },
      shell: this.cur.shell ? { ...this.cur.shell } : null,
    };

    const shellFrom = this.shell ? this.posOf(this.shell) : null;
    this.obstacleField?.update(dtMs, shellFrom);

    this.applyFighterGravity(dtMs);
    this.applyMove();
    this.applyShellDynamics(dtMs);
    const beforeX = { player: this.fighters.player.position.x, ai: this.fighters.ai.position.x };
    Engine.update(this.engine, dtMs);
    this.clampToBounds();
    this.measureMove(beforeX);
    if (shellFrom && this.shell) this.bounceOffObstacles(shellFrom, this.posOf(this.shell));
    this.refreshGrounded();
    this.inspectShell(dtMs);
    this.syncNow();
  }

  /** 引擎积分之后量一次真实位移；顶着墙空转记为 0，避免白扣移动预算。 */
  private measureMove(before: Record<Side, number>): void {
    for (const side of ['player', 'ai'] as const) {
      this.moveDx[side] = this.blockedPushing[side] ? 0 : this.fighters[side].position.x - before[side];
    }
  }

  private syncNow(): void {
    const p = this.posOf(this.fighters.player);
    const a = this.posOf(this.fighters.ai);
    this.cur = {
      player: { ...p, grounded: this.grounded.player },
      ai: { ...a, grounded: this.grounded.ai },
      shell: this.shell ? this.posOf(this.shell) : null,
    };
  }

  private posOf(body: Matter.Body): Vec2 {
    return { x: body.position.x, y: body.position.y };
  }

  drainEvents(): PhysicsEvent[] {
    if (this.events.length === 0) return [];
    const out = this.events;
    this.events = [];
    return out;
  }

  renderData(alpha: number): RenderData {
    const t = clamp(alpha, 0, 1);
    const mix = (prev: FighterRender | null, cur: FighterRender): FighterRender =>
      prev
        ? { x: prev.x + (cur.x - prev.x) * t, y: prev.y + (cur.y - prev.y) * t, grounded: cur.grounded }
        : cur;
    const shell: Vec2 | null =
      this.prev.shell && this.cur.shell
        ? {
            x: this.prev.shell.x + (this.cur.shell.x - this.prev.shell.x) * t,
            y: this.prev.shell.y + (this.cur.shell.y - this.prev.shell.y) * t,
          }
        : this.cur.shell;
    return {
      player: mix(this.prev.player, this.cur.player),
      ai: mix(this.prev.ai, this.cur.ai),
      shell,
      trail: this.trail,
    };
  }

  fighterX(side: Side): number {
    return this.fighters[side].position.x;
  }

  fighterPos(side: Side): Vec2 {
    return this.posOf(this.fighters[side]);
  }

  reset(terrain: TerrainModel): void {
    this.terrain = terrain;
    this.removeShell();
    Composite.clear(this.engine.world, false, true);
    this.segments = [];
    this.walls = [];
    this.barriers = [];
    this.buildTerrain();
    this.buildWalls();
    this.buildBarriers();
    this.obstacleField = this.createObstacleField(terrain.seed);
    this.fighters = {
      player: this.createFighter('player'),
      ai: this.createFighter('ai'),
    };
    Composite.add(this.engine.world, [this.fighters.player, this.fighters.ai]);
    this.events = [];
    this.trail = [];
    this.shellAgeMs = 0;
    this.slowMs = 0;
    this.hitFlags = { player: false, ai: false };
    this.moveDir = { player: 0, ai: 0 };
    this.moveDx = { player: 0, ai: 0 };
    this.lastBlockAt = { player: -9999, ai: -9999 };
    this.refreshGrounded();
    this.syncNow();
    this.prev = {
      player: { ...this.cur.player },
      ai: { ...this.cur.ai },
      shell: null,
    };
  }

  private createObstacleField(seed: number): ObstacleField | null {
    const center = this.map?.center;
    if (!this.map?.obstacles || !center) return null;
    return new ObstacleField(this.cfg.obstacles, { left: center.left, right: center.right }, seed);
  }

  dispose(): void {
    this.removeShell();
    Composite.clear(this.engine.world, false, true);
    Engine.clear(this.engine);
  }
}
