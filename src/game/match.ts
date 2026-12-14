import { CONFIG, damageForImpact, type GameConfig } from './config';
import { clamp, easeInOutQuad, lerp } from './math';
import type {
  Difficulty,
  FighterState,
  MatchEvent,
  MatchState,
  Phase,
  Side,
} from './types';
import { Rng } from './rng';
import { generateTerrain, type TerrainModel } from '../physics/terrain';
import { World } from '../physics/world';
import { planShot, type AiPlan } from './ai';
import { DEFAULT_CHARACTER_ID, getCharacter, hitboxOf, isCharacterId, pickOpponentId } from './characters';
import { getMap, isMapId, type MapDef } from './maps';

export interface MatchOptions {
  seed: number;
  difficulty?: Difficulty;
  cfg?: GameConfig;
  /** 地图；不传则用默认草原图（测试与旧存档都走这条）。 */
  mapId?: string;
}

const SIDES: Side[] = ['player', 'ai'];

function freshFighter(side: Side, cfg: GameConfig): FighterState {
  return {
    side,
    hp: cfg.damage.maxHp,
    maxHp: cfg.damage.maxHp,
    angleDeg: cfg.launch.defaultAngle,
    power: 0,
    facing: side === 'player' ? 1 : -1,
    x: 0,
    y: 0,
    hitFlash: 0,
  };
}

/**
 * 对局状态机。除了渲染/HUD 之外的一切都发生在这里：
 * 回合、风、蓄力、AI 节奏、伤害结算、胜负。
 * 不依赖 DOM，可以在 Node 里直接跑完整对局（测试用）。
 */
export class Match {
  readonly cfg: GameConfig;
  readonly world: World;
  readonly state: MatchState;

  private rng: Rng;
  private seed: number;
  private mapDef: MapDef;
  private listeners = new Set<(e: MatchEvent) => void>();

  private resolveMs = 0;
  private aiTimer = 0;
  private aiPlan: AiPlan | null = null;
  private aiStartAngle = 0;
  private hitstopMs = 0;
  private pausedFrom: Phase = 'aiming';
  private shellHitSides = new Set<Side>();

  constructor(opts: MatchOptions) {
    this.cfg = opts.cfg ?? CONFIG;
    this.seed = opts.seed >>> 0;
    this.rng = new Rng(this.seed);
    this.mapDef = getMap(opts.mapId);

    const terrain = generateTerrain(this.seed, { map: this.mapDef });
    this.world = new World(terrain, this.cfg);
    this.world.setMap(this.mapDef);

    this.state = {
      phase: 'menu',
      turn: 'player',
      round: 1,
      wind: 0,
      player: freshFighter('player', this.cfg),
      ai: freshFighter('ai', this.cfg),
      difficulty: opts.difficulty ?? 'normal',
      winner: null,
      turnTimeLeftMs: this.cfg.turn.timeLimitMs,
      moveLeftMs: this.cfg.fighter.moveBudgetMs,
      shots: 0,
      hits: 0,
      seed: this.seed,
      playerChar: DEFAULT_CHARACTER_ID,
      aiChar: 'gpt',
      mapId: this.mapDef.id,
    };
    this.syncFighters();
  }

  get terrain(): TerrainModel {
    return this.world.terrain;
  }

  get map(): MapDef {
    return this.mapDef;
  }

  on(cb: (e: MatchEvent) => void): () => void {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }

  private emit(e: MatchEvent): void {
    for (const cb of this.listeners) cb(e);
  }

  // ------------------------------------------------------------- 生命周期

  start(
    difficulty: Difficulty = this.state.difficulty,
    seed?: number,
    characterId?: string,
    mapId?: string,
  ): void {
    if (typeof seed === 'number') {
      this.seed = seed >>> 0;
      this.rng = new Rng(this.seed);
    } else {
      this.rng = new Rng(this.seed ^ (this.state.shots + 1) * 0x9e3779b9);
    }
    this.state.seed = this.seed;
    this.state.difficulty = difficulty;
    if (isMapId(mapId)) this.mapDef = getMap(mapId);
    this.state.mapId = this.mapDef.id;

    if (isCharacterId(characterId)) this.state.playerChar = characterId as string;
    // 同种子 + 同角色 → 对手固定，方便复现；对手总与玩家不同。
    this.state.aiChar = pickOpponentId(this.state.playerChar, () => this.rng.next());

    // 不同角色身材不同，碰撞盒按角色配置；必须在 reset 重建刚体前设置。
    this.world.setFighterSize('player', hitboxOf(getCharacter(this.state.playerChar)));
    this.world.setFighterSize('ai', hitboxOf(getCharacter(this.state.aiChar)));

    // 地图决定地形（中部有无虚空）、空气墙与障碍物；同样要在 reset 之前。
    this.world.setMap(this.mapDef);

    const terrain = generateTerrain(this.seed, { map: this.mapDef });
    this.world.reset(terrain);
    this.world.wind = 0;

    for (const side of SIDES) {
      const f = this.state[side];
      f.hp = this.cfg.damage.maxHp;
      f.angleDeg = this.cfg.launch.defaultAngle;
      f.power = 0;
      f.hitFlash = 0;
    }

    this.state.round = 1;
    this.state.shots = 0;
    this.state.hits = 0;
    this.state.winner = null;
    this.state.phase = 'aiming';
    this.hitstopMs = 0;
    this.resolveMs = 0;
    this.syncFighters();

    this.emit({ type: 'start', difficulty });
    this.beginTurn('player');
  }

  restart(): void {
    this.start(
      this.state.difficulty,
      (this.seed * 1664525 + 1013904223) >>> 0,
      this.state.playerChar,
      this.mapDef.id,
    );
  }

  /** 回到标题（只切状态，不动物理世界）。 */
  toMenu(): void {
    this.state.phase = 'menu';
    this.movingDir = 0;
    this.world.setMove('player', 0);
    this.world.setMove('ai', 0);
  }

  pause(): void {
    if (this.state.phase === 'paused' || this.state.phase === 'menu' || this.state.phase === 'gameOver') {
      return;
    }
    this.pausedFrom = this.state.phase;
    this.state.phase = 'paused';
    this.world.setMove('player', 0);
    this.world.setMove('ai', 0);
  }

  resume(): void {
    if (this.state.phase !== 'paused') return;
    this.state.phase = this.pausedFrom === 'charging' ? 'aiming' : this.pausedFrom;
    if (this.pausedFrom === 'charging') this.state.player.power = 0;
  }

  // ------------------------------------------------------------- 回合

  private rollWind(): number {
    const { min, max, minAbs } = this.cfg.wind;
    const sign = this.rng.chance(0.5) ? 1 : -1;
    let w = this.rng.range(min, max) * sign;
    if (Math.abs(w) < minAbs) w = minAbs * sign;
    return Math.round(w);
  }

  private beginTurn(side: Side): void {
    this.state.turn = side;
    this.state.wind = this.rollWind();
    this.world.wind = this.state.wind;
    this.state.turnTimeLeftMs = this.cfg.turn.timeLimitMs;
    this.state.moveLeftMs = this.cfg.fighter.moveBudgetMs;
    this.world.setMove('player', 0);
    this.world.setMove('ai', 0);
    this.state.player.power = 0;
    this.state.ai.power = 0;
    this.aiTimer = 0;
    this.aiPlan = null;
    this.movingDir = 0;

    if (side === 'player') {
      this.state.phase = 'aiming';
    } else {
      this.state.phase = 'aiThinking';
      this.aiTimer = this.cfg.ai.thinkMs;
    }
    this.syncFighters();
    this.emit({ type: 'turn', side, wind: this.state.wind, round: this.state.round });
  }

  private endTurn(): void {
    const dead = SIDES.filter((s) => this.state[s].hp <= 0);
    if (dead.length > 0) {
      if (dead.length === 2) this.state.winner = null;
      else this.state.winner = dead[0] === 'player' ? 'ai' : 'player';
      this.state.phase = 'gameOver';
      this.world.setMove('player', 0);
      this.world.setMove('ai', 0);
      this.emit({ type: 'gameover', winner: this.state.winner });
      return;
    }

    const next: Side = this.state.turn === 'player' ? 'ai' : 'player';
    if (next === 'player') this.state.round += 1;
    this.beginTurn(next);
  }

  // ------------------------------------------------------------- 输入

  adjustAngle(delta: number): void {
    if (this.state.turn !== 'player') return;
    if (this.state.phase !== 'aiming' && this.state.phase !== 'charging') return;
    const f = this.state.player;
    f.angleDeg = clamp(f.angleDeg + delta, this.cfg.launch.minAngle, this.cfg.launch.maxAngle);
  }

  setAngle(deg: number): void {
    if (this.state.turn !== 'player') return;
    if (this.state.phase !== 'aiming' && this.state.phase !== 'charging') return;
    this.state.player.angleDeg = clamp(deg, this.cfg.launch.minAngle, this.cfg.launch.maxAngle);
  }

  setMove(dir: -1 | 0 | 1): void {
    if (dir !== 0) {
      if (this.state.turn !== 'player') return;
      if (this.state.phase !== 'aiming' && this.state.phase !== 'charging') return;
      if (this.state.moveLeftMs <= 0) return;
    }
    this.movingDir = dir;
    this.world.setMove('player', dir);
  }

  startCharge(): void {
    if (this.state.turn !== 'player' || this.state.phase !== 'aiming') return;
    this.state.phase = 'charging';
    this.state.player.power = 0;
  }

  releaseCharge(): void {
    if (this.state.phase !== 'charging') return;
    const power = Math.max(this.state.player.power, 12);
    this.doFire('player', this.state.player.angleDeg, power);
  }

  /** 供 AI 与测试使用；玩家侧只能通过蓄力释放。 */
  fire(side: Side, angleDeg: number, power: number): boolean {
    if (this.state.phase !== 'aiming' && this.state.phase !== 'charging' && this.state.phase !== 'aiCharging') {
      return false;
    }
    if (this.state.turn !== side) return false;
    this.doFire(side, angleDeg, power);
    return true;
  }

  private doFire(side: Side, angleDeg: number, power: number): void {
    const f = this.state[side];
    f.angleDeg = clamp(angleDeg, this.cfg.launch.minAngle, this.cfg.launch.maxAngle);
    f.power = clamp(power, 0, 100);
    const origin = this.world.launch(side, f.angleDeg, f.power);
    this.shellHitSides.clear();
    this.state.shots += 1;
    this.state.phase = 'flying';
    this.emit({
      type: 'launch',
      side,
      x: origin.x,
      y: origin.y,
      angleDeg: f.angleDeg,
      power: f.power,
    });
  }

  private finishShot(): void {
    if (this.state.phase !== 'flying') return;
    this.state.phase = 'resolving';
    this.resolveMs = this.cfg.turn.resolveDelayMs;
  }

  // ------------------------------------------------------------- 主更新

  update(dtMs: number): void {
    const phase = this.state.phase;
    if (phase === 'menu' || phase === 'paused' || phase === 'gameOver') return;

    if (this.hitstopMs > 0) {
      this.hitstopMs = Math.max(0, this.hitstopMs - dtMs);
      return;
    }

    this.world.step(dtMs);
    this.consumePhysicsEvents();
    if (this.state.phase === 'paused' || this.state.phase === 'gameOver') return;

    this.tickTimers(dtMs);
    this.tickAi(dtMs);
    this.decayFx(dtMs);
    this.syncFighters();
  }

  private consumePhysicsEvents(): void {
    const events = this.world.drainEvents();
    for (const ev of events) {
      switch (ev.type) {
        case 'shellFighterHit': {
          const dmg = damageForImpact(ev.impact, this.cfg);
          const target = this.state[ev.side];
          target.hp = Math.max(0, target.hp - dmg);
          target.hitFlash = 1;
          this.shellHitSides.add(ev.side);
          this.state.hits += 1;
          this.world.knockback(ev.side, ev.x);
          this.hitstopMs = this.cfg.effects.hitstopMs;
          this.emit({ type: 'hit', side: ev.side, damage: dmg, x: ev.x, y: ev.y });
          break;
        }
        case 'shellExplode':
          this.applyBlast(ev.x, ev.y);
          this.emit({ type: 'blast', x: ev.x, y: ev.y });
          break;
        case 'shellTerrainBump':
          this.emit({ type: 'bump', impact: ev.impact, x: ev.x, y: ev.y, kind: 'terrain' });
          break;
        case 'shellObstacleBump':
          this.emit({ type: 'bump', impact: ev.impact, x: ev.x, y: ev.y, kind: 'obstacle' });
          break;
        case 'fighterBlocked':
          this.emit({ type: 'blocked', side: ev.side, x: ev.x, y: ev.y });
          break;
        case 'shellSettled':
          this.emit({ type: 'settle', x: ev.x, y: ev.y });
          this.finishShot();
          break;
        case 'shellOut':
          this.emit({ type: 'settle', x: ev.x, y: ev.y });
          this.finishShot();
          break;
      }
    }
  }

  /** 落地爆炸：范围内角色按距离衰减扣血，已经直击过的目标不重复结算。 */
  private applyBlast(x: number, y: number): void {
    const { splashRadius, base, bonus } = this.cfg.damage;
    for (const side of SIDES) {
      if (this.shellHitSides.has(side)) continue;
      const p = this.state[side];
      const d = Math.hypot(p.x - x, p.y - y);
      if (d > splashRadius) continue;
      const t = 1 - d / splashRadius;
      const dmg = Math.max(1, Math.round((base + bonus * 0.55) * (0.35 + 0.65 * t)));
      this.state[side].hp = Math.max(0, this.state[side].hp - dmg);
      this.state[side].hitFlash = 1;
      this.shellHitSides.add(side);
      this.state.hits += 1;
      this.emit({ type: 'hit', side, damage: dmg, x: p.x, y: p.y - 16 });
    }
  }

  private tickTimers(dtMs: number): void {
    switch (this.state.phase) {
      case 'aiming':
      case 'charging':
      case 'aiThinking':
      case 'aiAiming':
      case 'aiCharging':
        this.state.turnTimeLeftMs = Math.max(0, this.state.turnTimeLeftMs - dtMs);
        if (this.state.turnTimeLeftMs === 0) this.autoFire();
        break;
      case 'resolving':
        this.resolveMs -= dtMs;
        if (this.resolveMs <= 0) this.endTurn();
        break;
      default:
        break;
    }

    if (this.state.phase === 'charging') {
      const f = this.state.player;
      f.power = Math.min(100, f.power + this.cfg.launch.chargeRate * dtMs);
    }

    // 移动预算：只在玩家按住方向键、且角色真的在走的时候消耗。
    // （顶着空气墙/地图边界空转不吃预算，否则会"卡在墙边动不了"）
    if (this.movingDir !== 0) {
      if (this.state.turn !== 'player' || (this.state.phase !== 'aiming' && this.state.phase !== 'charging')) {
        this.movingDir = 0;
        this.world.setMove('player', 0);
      } else {
        const moved = Math.abs(this.world.movedDx('player')) > 0.03;
        if (moved) this.state.moveLeftMs = Math.max(0, this.state.moveLeftMs - dtMs);
        if (this.state.moveLeftMs === 0) {
          this.movingDir = 0;
          this.world.setMove('player', 0);
        }
      }
    }
  }

  private movingDir: -1 | 0 | 1 = 0;

  private autoFire(): void {
    const side = this.state.turn;
    const f = this.state[side];
    if (side === 'player') {
      this.doFire('player', f.angleDeg, Math.max(f.power, this.cfg.turn.autoPower));
    } else {
      const plan = this.aiPlan;
      this.doFire('ai', plan?.angleDeg ?? f.angleDeg, plan?.power ?? this.cfg.turn.autoPower);
    }
  }

  private tickAi(dtMs: number): void {
    const target: 'player' | 'ai' = this.state.turn === 'player' ? 'ai' : 'player';

    switch (this.state.phase) {
      case 'aiThinking': {
        this.aiTimer -= dtMs;
        if (this.aiTimer > 0) return;
        const self = this.world.fighterPos('ai');
        this.aiPlan = planShot({
          difficulty: this.state.difficulty,
          self,
          target: this.world.fighterPos(target),
          facing: -1,
          wind: this.state.wind,
          terrain: this.terrain,
          rng: this.rng,
          cfg: this.cfg,
        });
        this.aiStartAngle = this.state.ai.angleDeg;
        this.aiTimer = this.cfg.ai.aimAnimateMs;
        this.state.phase = 'aiAiming';
        return;
      }
      case 'aiAiming': {
        this.aiTimer -= dtMs;
        const total = this.cfg.ai.aimAnimateMs;
        const t = clamp(1 - this.aiTimer / total, 0, 1);
        const plan = this.aiPlan;
        if (plan) this.state.ai.angleDeg = lerp(this.aiStartAngle, plan.angleDeg, easeInOutQuad(t));
        if (this.aiTimer <= 0 && plan) {
          this.state.ai.angleDeg = plan.angleDeg;
          this.state.phase = 'aiCharging';
          this.aiTimer = this.cfg.ai.chargeMs;
          this.state.ai.power = 0;
        }
        return;
      }
      case 'aiCharging': {
        this.aiTimer -= dtMs;
        const plan = this.aiPlan;
        const total = this.cfg.ai.chargeMs;
        const t = clamp(1 - this.aiTimer / total, 0, 1);
        if (plan) this.state.ai.power = plan.power * t;
        if (this.aiTimer <= 0 && plan) {
          this.doFire('ai', plan.angleDeg, plan.power);
        }
        return;
      }
      default:
        return;
    }
  }

  private decayFx(dtMs: number): void {
    for (const side of SIDES) {
      const f = this.state[side];
      if (f.hitFlash > 0) f.hitFlash = Math.max(0, f.hitFlash - dtMs / 260);
    }
  }

  private syncFighters(): void {
    for (const side of SIDES) {
      const p = this.world.fighterPos(side);
      this.state[side].x = p.x;
      this.state[side].y = p.y;
    }
  }
}
