import { describe, expect, it } from 'vitest';
import { CONFIG } from '../src/game/config';
import { simulateShot } from '../src/game/ballistics';
import { generateTerrain, heightAt } from '../src/physics/terrain';
import type { Vec2 } from '../src/game/types';

const terrain = generateTerrain(20240607);

function origin(x: number): Vec2 {
  return { x, y: heightAt(terrain, x) - 40 };
}

function shot(overrides: Partial<Parameters<typeof simulateShot>[0]> = {}) {
  const o = origin(300);
  return simulateShot(
    { x: o.x, y: o.y, angleDeg: 45, power: 70, facing: 1, wind: 0, ...overrides },
    terrain,
  );
}

describe('弹道模拟', () => {
  it('相同输入给出逐点一致的轨迹', () => {
    const a = shot();
    const b = shot();
    expect(a.path.length).toBe(b.path.length);
    a.path.forEach((p, i) => {
      expect(p.x).toBeCloseTo(b.path[i].x, 10);
      expect(p.y).toBeCloseTo(b.path[i].y, 10);
    });
  });

  it('炮弹先上升后下落', () => {
    const res = shot({ power: 85 });
    const apex = Math.min(...res.path.map((p) => p.y));
    expect(apex).toBeLessThan(res.path[0].y - 60);
    expect(res.path[res.path.length - 1].y).toBeGreaterThan(apex);
  });

  it('风力使落点沿风向偏移', () => {
    const still = shot();
    const right = shot({ wind: 120 });
    const left = shot({ wind: -120 });
    expect(right.endX).toBeGreaterThan(still.endX + 25);
    expect(left.endX).toBeLessThan(still.endX - 25);
  });

  it('力度越大射程越远', () => {
    const weak = shot({ power: 40 });
    const strong = shot({ power: 95 });
    expect(strong.endX).toBeGreaterThan(weak.endX + 150);
  });

  it('不会穿出世界边界且会落地', () => {
    const res = shot({ power: 100, angleDeg: 80, wind: 130 });
    expect(res.endX).toBeGreaterThan(-120);
    expect(res.endX).toBeLessThan(CONFIG.world.width + 120);
    expect(res.reason).not.toBe('timeout');
  });
});
