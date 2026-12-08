import { describe, expect, it } from 'vitest';
import { CONFIG } from '../src/game/config';
import { generateTerrain, heightAt, slopeAt } from '../src/physics/terrain';

describe('地形高度图', () => {
  it('同种子生成完全一致的地形', () => {
    const a = generateTerrain(20240501);
    const b = generateTerrain(20240501);
    expect(Array.from(a.heights)).toEqual(Array.from(b.heights));
  });

  it('不同种子生成不同地形', () => {
    const a = generateTerrain(1);
    const b = generateTerrain(2);
    const same = Array.from(a.heights).every((h, i) => Math.abs(h - b.heights[i]) < 0.001);
    expect(same).toBe(false);
  });

  it('高度落在配置值域内', () => {
    for (const seed of [1, 77, 999, 123456]) {
      const t = generateTerrain(seed);
      for (const h of t.heights) {
        expect(h).toBeGreaterThanOrEqual(CONFIG.terrain.minY - 0.5);
        expect(h).toBeLessThanOrEqual(CONFIG.terrain.maxY + 0.5);
      }
    }
  });

  it('相邻采样落差受限，没有垂直墙', () => {
    const t = generateTerrain(424242);
    const maxDelta = CONFIG.terrain.maxSlope * t.spacing * 1.2 + 0.5;
    for (let i = 1; i < t.heights.length; i++) {
      expect(Math.abs(t.heights[i] - t.heights[i - 1])).toBeLessThan(maxDelta);
    }
  });

  it('出生点附近足够平缓', () => {
    const t = generateTerrain(31337);
    for (const x of CONFIG.fighter.spawnX) {
      expect(Math.abs(slopeAt(t, x))).toBeLessThan(0.18);
    }
  });

  it('高度采样覆盖整张地图且可插值', () => {
    const t = generateTerrain(8);
    expect(heightAt(t, 0)).toBeCloseTo(t.heights[0], 5);
    expect(heightAt(t, t.width)).toBeCloseTo(t.heights[t.sampleCount - 1], 5);
    const mid = heightAt(t, 800);
    expect(Number.isFinite(mid)).toBe(true);
  });
});
