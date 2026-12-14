export type Side = 'player' | 'ai';

export type Difficulty = 'simple' | 'normal' | 'hard';

/**
 * 回合状态机阶段。
 * menu/gameOver 之外的阶段都由 Match.update 按固定步长推进。
 */
export type Phase =
  | 'menu'
  | 'aiming'
  | 'charging'
  | 'flying'
  | 'resolving'
  | 'aiThinking'
  | 'aiAiming'
  | 'aiCharging'
  | 'paused'
  | 'gameOver';

export interface FighterState {
  side: Side;
  hp: number;
  maxHp: number;
  /** 炮口角度，单位度，相对朝向。 */
  angleDeg: number;
  /** 蓄力力度 0-100。 */
  power: number;
  /** +1 朝右，-1 朝左。 */
  facing: 1 | -1;
  /** 世界坐标（由物理世界每步同步，用于 HUD 与相机）。 */
  x: number;
  y: number;
  /** 受击闪白剩余时间（秒），仅用于渲染。 */
  hitFlash: number;
}

export interface MatchState {
  phase: Phase;
  turn: Side;
  round: number;
  /** 风力加速度，单位 px/s²，正数向右。 */
  wind: number;
  player: FighterState;
  ai: FighterState;
  difficulty: Difficulty;
  winner: Side | null;
  turnTimeLeftMs: number;
  moveLeftMs: number;
  /** 本局已发射炮弹数。 */
  shots: number;
  /** 本局命中次数（含误伤自己）。 */
  hits: number;
  seed: number;
  /** 双方角色 id（只影响外观，见 characters.ts）。 */
  playerChar: string;
  aiChar: string;
  /** 当前地图 id（见 maps.ts）。 */
  mapId: string;
}

export type PhysicsEvent =
  | { type: 'shellFighterHit'; side: Side; impact: number; x: number; y: number }
  | { type: 'shellExplode'; impact: number; x: number; y: number }
  | { type: 'shellTerrainBump'; impact: number; x: number; y: number }
  | { type: 'shellObstacleBump'; impact: number; x: number; y: number }
  | { type: 'fighterBlocked'; side: Side; x: number; y: number }
  | { type: 'shellSettled'; x: number; y: number }
  | { type: 'shellOut'; x: number; y: number };

export type MatchEvent =
  | { type: 'launch'; side: Side; x: number; y: number; angleDeg: number; power: number }
  | { type: 'hit'; side: Side; damage: number; x: number; y: number }
  | { type: 'blast'; x: number; y: number }
  | { type: 'bump'; impact: number; x: number; y: number; kind?: 'terrain' | 'obstacle' }
  | { type: 'blocked'; side: Side; x: number; y: number }
  | { type: 'settle'; x: number; y: number }
  | { type: 'turn'; side: Side; wind: number; round: number }
  | { type: 'gameover'; winner: Side | null }
  | { type: 'start'; difficulty: Difficulty };

export interface Vec2 {
  x: number;
  y: number;
}
