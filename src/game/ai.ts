import { CONFIG, type GameConfig } from './config';
import { clamp } from './math';
import { muzzlePoint, simulateShot, solveShot } from './ballistics';
import { Rng } from './rng';
import type { Difficulty, Vec2 } from './types';
import type { TerrainModel } from '../physics/terrain';

export interface AiPlan {
  angleDeg: number;
  power: number;
  /** 预测最近距离，调试面板会显示。 */
  distance: number;
}

export interface AiPlanInput {
  difficulty: Difficulty;
  self: Vec2;
  target: Vec2;
  facing: 1 | -1;
  wind: number;
  terrain: TerrainModel;
  rng: Rng;
  cfg?: GameConfig;
}

function wouldHitSelf(
  self: Vec2,
  facing: 1 | -1,
  angleDeg: number,
  power: number,
  wind: number,
  terrain: TerrainModel,
  cfg: GameConfig,
): boolean {
  const origin = muzzlePoint(self, facing, angleDeg, cfg);
  const shot = simulateShot(
    { x: origin.x, y: origin.y, angleDeg, power, facing, wind },
    terrain,
    cfg,
  );
  return shot.path.some(
    (p) => p.x !== origin.x && Math.hypot(p.x - self.x, p.y - self.y) < 44,
  );
}

/**
 * AI 决策：网格求解 + 难度误差 + 自伤重掷。
 * 不追求完美弹道预测，失误来自角度/力度噪声与风力补偿不足。
 */
export function planShot(input: AiPlanInput): AiPlan {
  const cfg = input.cfg ?? CONFIG;
  const tune = cfg.ai.difficulties[input.difficulty];

  // 风力补偿不足：AI "以为" 的风比真实的小，于是打偏。
  const perceivedWind = input.wind * tune.windComp;
  const base = solveShot({
    self: input.self,
    target: input.target,
    facing: input.facing,
    wind: perceivedWind,
    terrain: input.terrain,
    cfg,
    grid: tune.grid,
  });

  let fallback: AiPlan | null = null;

  for (let attempt = 0; attempt <= cfg.ai.reRollLimit; attempt++) {
    const angleDeg = clamp(
      base.angleDeg + input.rng.range(-tune.angleError, tune.angleError),
      cfg.launch.minAngle,
      cfg.launch.maxAngle,
    );
    const power = clamp(
      base.power * (1 + input.rng.range(-tune.powerError, tune.powerError) / 100),
      15,
      100,
    );

    if (!wouldHitSelf(input.self, input.facing, angleDeg, power, input.wind, input.terrain, cfg)) {
      const origin = muzzlePoint(input.self, input.facing, angleDeg, cfg);
      const preview = simulateShot(
        { x: origin.x, y: origin.y, angleDeg, power, facing: input.facing, wind: input.wind },
        input.terrain,
        cfg,
        input.target,
      );
      return { angleDeg, power, distance: preview.minDist };
    }
    fallback ??= { angleDeg, power, distance: base.distance };
  }

  // 连续重掷仍会砸到自己：抬高角度往前打，至少不自杀。
  return fallback ?? { angleDeg: 62, power: 78, distance: base.distance };
}
