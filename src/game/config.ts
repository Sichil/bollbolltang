import type { Difficulty } from './types';

export interface DifficultyTuning {
  /** 角度随机误差（度）。 */
  angleError: number;
  /** 力度随机误差（百分比）。 */
  powerError: number;
  /** 风力补偿系数：1 = 完全补偿，0 = 完全不考虑风。 */
  windComp: number;
  /** 求解网格步长，越小越精确。 */
  grid: number;
}

/**
 * 中部随机几何障碍物（几何空间地图）。
 * 节奏控制在这里：出现间隔、放大/停留/缩小三段时长、尺寸与数量上限。
 */
export interface ObstacleConfig {
  /** 开局到第一个障碍出现的等待时间。 */
  firstDelayMs: number;
  minGapMs: number;
  maxGapMs: number;
  /** 放大阶段（带轻微过冲）。 */
  growMs: number;
  /** 满尺寸停留。 */
  holdMs: number;
  /** 缩小到消失。 */
  shrinkMs: number;
  minRadius: number;
  maxRadius: number;
  /** 描边厚度，也是火箭弹的碰撞带宽度。 */
  thickness: number;
  maxActive: number;
  spawnTop: number;
  spawnBottom: number;
  /** 距离虚空边界的内缩量，避免糊到空气墙上。 */
  edgePadX: number;
  /** 与飞行中的炮弹保持的最小距离。 */
  minGapToShell: number;
  /** 撞到描边时的弹性。 */
  bumpRestitution: number;
}

export interface GameConfig {
  world: { width: number; height: number };
  physics: {
    stepMs: number;
    gravity: number;
    shellRadius: number;
    shellRestitution: number;
    shellFriction: number;
    shellFrictionAir: number;
    maxShellSpeed: number;
    restSpeed: number;
    restMs: number;
    maxShellLifeMs: number;
    maxBounces: number;
    positionIterations: number;
    velocityIterations: number;
  };
  launch: {
    minSpeed: number;
    maxSpeed: number;
    powerCurve: number;
    minAngle: number;
    maxAngle: number;
    defaultAngle: number;
    defaultPower: number;
    chargeRate: number;
    muzzleOffsetX: number;
    muzzleOffsetY: number;
  };
  fighter: {
    width: number;
    height: number;
    spawnX: [number, number];
    moveSpeed: number;
    moveBudgetMs: number;
    frictionAir: number;
    minX: number;
    maxX: number;
  };
  damage: {
    maxHp: number;
    base: number;
    bonus: number;
    minSpeed: number;
    refSpeed: number;
    knockback: number;
    /** 落地爆炸半径：擦边也能磨血，避免"永远差一点"。 */
    splashRadius: number;
  };
  wind: { min: number; max: number; minAbs: number };
  turn: { timeLimitMs: number; resolveDelayMs: number; autoPower: number };
  ai: {
    thinkMs: number;
    aimAnimateMs: number;
    chargeMs: number;
    reRollLimit: number;
    difficulties: Record<Difficulty, DifficultyTuning>;
  };
  terrain: {
    sampleCount: number;
    minY: number;
    maxY: number;
    baseline: number;
    amplitude: number;
    maxSlope: number;
    segmentThickness: number;
    spawnFlatRadius: number;
    destruction: { enabled: boolean; radius: number; depth: number };
  };
  camera: { portraitWidth: number; portraitHeight: number };
  effects: { hitstopMs: number; maxParticles: number; shadow: boolean };
  obstacles: ObstacleConfig;
}

/**
 * 全部手感参数集中于此。
 * 调试：URL 加 ?debug=1 打开面板，可实时改重力/风/弹性并观察帧率。
 */
export const CONFIG: GameConfig = {
  world: { width: 1600, height: 900 },

  physics: {
    stepMs: 1000 / 60,
    gravity: 900, // px/s²
    shellRadius: 9,
    // 与地形使用相同的摩擦/弹性值：Matter 取 min(摩擦) / max(弹性)，
    // 两侧相等时无论合成规则如何都得到预期手感。
    shellRestitution: 0.42,
    shellFriction: 0.3,
    shellFrictionAir: 0.0004,
    maxShellSpeed: 1150,
    restSpeed: 55,
    restMs: 240,
    maxShellLifeMs: 7000,
    maxBounces: 3,
    positionIterations: 8,
    velocityIterations: 6,
  },

  launch: {
    minSpeed: 430,
    maxSpeed: 1050,
    powerCurve: 1.15,
    minAngle: 8,
    maxAngle: 85,
    defaultAngle: 45,
    defaultPower: 55,
    chargeRate: 0.1, // 力度/毫秒 → 满力约 1s
    muzzleOffsetX: 26,
    muzzleOffsetY: -10,
  },

  fighter: {
    width: 38,
    height: 50,
    spawnX: [260, 1340],
    moveSpeed: 165,
    moveBudgetMs: 2600,
    frictionAir: 0.02,
    minX: 48,
    maxX: 1552,
  },

  damage: {
    maxHp: 120,
    base: 11,
    bonus: 25,
    minSpeed: 150,
    refSpeed: 750,
    knockback: 110,
    splashRadius: 64,
  },

  wind: { min: 40, max: 130, minAbs: 28 },

  turn: { timeLimitMs: 35000, resolveDelayMs: 900, autoPower: 45 },

  ai: {
    thinkMs: 850,
    aimAnimateMs: 650,
    chargeMs: 750,
    reRollLimit: 2,
    difficulties: {
      simple: { angleError: 6, powerError: 8, windComp: 0.15, grid: 4 },
      normal: { angleError: 2.6, powerError: 3.6, windComp: 0.6, grid: 3 },
      hard: { angleError: 0.8, powerError: 1.2, windComp: 0.95, grid: 2 },
    },
  },

  terrain: {
    sampleCount: 257,
    minY: 520,
    maxY: 838,
    baseline: 700,
    amplitude: 118,
    maxSlope: 0.5,
    segmentThickness: 90,
    spawnFlatRadius: 150,
    destruction: { enabled: false, radius: 52, depth: 34 },
  },

  camera: { portraitWidth: 820, portraitHeight: 620 },

  effects: { hitstopMs: 70, maxParticles: 180, shadow: true },

  obstacles: {
    firstDelayMs: 900,
    minGapMs: 1650,
    maxGapMs: 2900,
    growMs: 380,
    holdMs: 1500,
    shrinkMs: 520,
    minRadius: 42,
    maxRadius: 88,
    thickness: 12,
    maxActive: 2,
    spawnTop: 330,
    spawnBottom: 600,
    edgePadX: 120,
    minGapToShell: 150,
    bumpRestitution: 0.58,
  },
};

export function speedForPower(power: number, cfg: GameConfig): number {
  const p = Math.min(Math.max(power, 0), 100) / 100;
  const { minSpeed, maxSpeed, powerCurve } = cfg.launch;
  return minSpeed + (maxSpeed - minSpeed) * Math.pow(p, powerCurve);
}

export function damageForImpact(speed: number, cfg: GameConfig): number {
  const { base, bonus, minSpeed, refSpeed } = cfg.damage;
  const t = Math.min(Math.max((speed - minSpeed) / refSpeed, 0), 1);
  return Math.round(base + bonus * t);
}
