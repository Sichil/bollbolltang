import { describe, expect, it } from 'vitest';
import { CONFIG } from '../src/game/config';
import { planShot } from '../src/game/ai';
import { muzzlePoint, simulateShot } from '../src/game/ballistics';
import { Rng } from '../src/game/rng';
import { generateTerrain, heightAt } from '../src/physics/terrain';
import type { Side, Vec2 } from '../src/game/types';
import type { Difficulty } from '../src/game/types';

function duel(seed: number) {
  const terrain = generateTerrain(seed);
  const self: Vec2 = { x: 260, y: heightAt(terrain, 260) - 23 };
  const target: Vec2 = { x: 1340, y: heightAt(terrain, 1340) - 23 };
  return { terrain, self, target };
}

function sample(difficulty: Difficulty, seed: number, shots = 10) {
  const { terrain, self, target } = duel(seed);
  const rng = new Rng(seed ^ 0xabcd);
  let hits = 0;
  let worstMs = 0;
  const plans: Array<{ angleDeg: number; power: number; dist: number; selfHit: boolean }> = [];

  for (let i = 0; i < shots; i++) {
    const wind = rng.range(-CONFIG.wind.max, CONFIG.wind.max);
    const t0 = performance.now();
    const plan = planShot({ difficulty, self, target, facing: 1, wind, terrain, rng });
    worstMs = Math.max(worstMs, performance.now() - t0);

    const origin = muzzlePoint(self, 1, plan.angleDeg);
    const real = simulateShot(
      { x: origin.x, y: origin.y, angleDeg: plan.angleDeg, power: plan.power, facing: 1, wind },
      terrain,
      CONFIG,
      target,
    );
    if (real.minDist < 46) hits++;
    const selfHit = real.path.some(
      (p) => p.x !== origin.x && Math.hypot(p.x - self.x, p.y - self.y) < 44,
    );
    plans.push({ angleDeg: plan.angleDeg, power: plan.power, dist: real.minDist, selfHit });
  }
  return { rate: hits / shots, worstMs, plans };
}

describe('AI 启发式瞄准', () => {
  it('困难难度在两座平台的典型距离上命中率足够高', () => {
    const { rate } = sample('hard', 4321, 12);
    expect(rate).toBeGreaterThanOrEqual(0.75);
  });

  it('简单难度的误差明显大于困难', () => {
    const hard = sample('hard', 99, 14).rate;
    const simple = sample('simple', 99, 14).rate;
    expect(simple).toBeLessThan(hard);
  });

  it('求解耗时在可接受范围', () => {
    const { worstMs } = sample('hard', 7, 4);
    expect(worstMs).toBeLessThan(150);
  });

  it('不会把炮弹砸到自己身上', () => {
    const { plans } = sample('normal', 2024, 12);
    for (const p of plans) expect(p.selfHit).toBe(false);
  });

  it('AI 朝左也能瞄准', () => {
    const { terrain } = duel(11);
    const self: Vec2 = { x: 1340, y: heightAt(terrain, 1340) - 23 };
    const target: Vec2 = { x: 260, y: heightAt(terrain, 260) - 23 };
    const plan = planShot({
      difficulty: 'hard',
      self,
      target,
      facing: -1,
      wind: 0,
      terrain,
      rng: new Rng(5),
    });
    const origin = muzzlePoint(self, -1, plan.angleDeg);
    const res = simulateShot(
      { x: origin.x, y: origin.y, angleDeg: plan.angleDeg, power: plan.power, facing: -1, wind: 0 },
      terrain,
      CONFIG,
      target,
    );
    expect(res.minDist).toBeLessThan(60);
  });

  it('面向参数只影响左右，不会越界角度', () => {
    const { terrain, self, target } = duel(3);
    const plan = planShot({
      difficulty: 'simple',
      self,
      target,
      facing: 1 as const,
      wind: -90,
      terrain,
      rng: new Rng(1),
    });
    expect(plan.angleDeg).toBeGreaterThanOrEqual(CONFIG.launch.minAngle);
    expect(plan.angleDeg).toBeLessThanOrEqual(CONFIG.launch.maxAngle);
    expect(plan.power).toBeGreaterThan(0);
    expect(plan.power).toBeLessThanOrEqual(100);
  });
});

// 保证类型被使用（Side 仅用于文档）
const _side: Side = 'ai';
void _side;
