import Matter from 'matter-js';
import { CONFIG, type GameConfig, speedForPower } from '../game/config';
import { clamp, degToRad } from '../game/math';
import type { PhysicsEvent, Side, Vec2 } from '../game/types';
import { carveCrater, heightAt, type TerrainModel } from './terrain';

const { Bodies, Body, Composite, Engine, Query } = Matter;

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
 *  - 伤害、回合、胜负不在这里，World 只吐事实事件。
 */
export class World {
  readonly cfg: GameConfig;
  readonly engine: Matter.Engine;
  terrain: TerrainModel;
  wind = 0;

  private segments: Matter.Body[] = [];
  private walls: Matter.Body[] = [];
  private fighters: Record<Side, Matter.Body>;
  private sizes!: Record<Side, { width: number; height: number }>;
  private moveDir: Record<Side, -1 | 0 | 1> = { player: 0, ai: 0 };
  private grounded: Record<Side, boolean> = { player: false, ai: false };
  private shell: Matter.Body | null = null;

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

  // ---------------------------------------------------------------- 地形

  private buildTerrain(): void {
    const bodies: Matter.Body[] = [];
    for (let i = 0; i < this.terrain.sampleCount - 1; i++) bodies.push(this.segmentBody(i));
    this.segments = bodies;
    Composite.add(this.engine.world, bodies);
  }

  private segmentBody(i: number): Matter.Body {
    const { spacing, heights } = this.terrain;
    const x0 = i * spacing;
    const y0 = heights[i];
    const x1 = (i + 1) * spacing;
    const y1 = heights[i + 1];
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

  /** 地形破坏后重建受影响分段，视觉与碰撞体保持同步。 */
  private rebuildSegments(from: number, to: number): void {
    for (let i = from; i <= to; i++) {
      const old = this.segments[i];
      if (!old) continue;
      Composite.remove(this.engine.world, old);
      const next = this.segmentBody(i);
      this.segments[i] = next;
      Composite.add(this.engine.world, next);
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
    for (const side of ['player', 'ai'] as const) {
      this.grounded[side] = Query.collides(this.fighters[side], this.segments).length > 0;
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
    const { moveSpeed, minX, maxX } = this.cfg.fighter;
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
      const x = clamp(b.position.x, minX, maxX);
      if (x !== b.position.x) {
        Body.setPosition(b, { x, y: b.position.y });
        Body.setVelocity(b, { x: 0, y: b.velocity.y });
      }
      Body.setAngle(b, 0);
      Body.setAngularVelocity(b, 0);
    }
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

    const terrainHits = Query.collides(shell, this.segments);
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

    const out = p.x < -120 || p.x > this.cfg.world.width + 120 || p.y > this.cfg.world.height + 200;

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

    this.applyFighterGravity(dtMs);
    this.applyMove();
    this.applyShellDynamics(dtMs);
    Engine.update(this.engine, dtMs);
    this.refreshGrounded();
    this.inspectShell(dtMs);
    this.syncNow();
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
    this.buildTerrain();
    this.buildWalls();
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
    this.refreshGrounded();
    this.syncNow();
    this.prev = {
      player: { ...this.cur.player },
      ai: { ...this.cur.ai },
      shell: null,
    };
  }

  dispose(): void {
    this.removeShell();
    Composite.clear(this.engine.world, false, true);
    Engine.clear(this.engine);
  }
}
