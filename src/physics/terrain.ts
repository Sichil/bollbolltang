import { CONFIG } from '../game/config';
import { clamp, smoothstep } from '../game/math';
import { Rng } from '../game/rng';

/**
 * 地形用「高度图」表达：一份 257 采样点的 y 数组同时驱动
 *  - 物理：每段相邻采样之间生成一个静态刚体（旋转矩形）
 *  - 渲染：按同一数组填出地表、土层、岩层
 * 因此视觉地形与碰撞体天然同步，做地形破坏时也不会错位。
 */
export interface TerrainModel {
  seed: number;
  width: number;
  sampleCount: number;
  spacing: number;
  heights: Float64Array;
  /** 每次挖坑递增，渲染层据此重建缓存路径。 */
  version: number;
}

const T = CONFIG.terrain;

function octave(rng: Rng, controls: number, samples: number): Float64Array {
  const points = new Float64Array(controls);
  for (let i = 0; i < controls; i++) points[i] = rng.next() * 2 - 1;

  const out = new Float64Array(samples);
  for (let i = 0; i < samples; i++) {
    const t = (i / (samples - 1)) * (controls - 1);
    const i0 = Math.min(controls - 1, Math.floor(t));
    const i1 = Math.min(controls - 1, i0 + 1);
    const f = smoothstep(t - i0);
    out[i] = points[i0] * (1 - f) + points[i1] * f;
  }
  return out;
}

function limitSlope(heights: Float64Array, spacing: number, maxSlope: number): void {
  const maxDelta = maxSlope * spacing;
  for (let pass = 0; pass < 3; pass++) {
    for (let i = 1; i < heights.length; i++) {
      const d = heights[i] - heights[i - 1];
      if (d > maxDelta) heights[i] = heights[i - 1] + maxDelta;
      else if (d < -maxDelta) heights[i] = heights[i - 1] - maxDelta;
    }
    for (let i = heights.length - 2; i >= 0; i--) {
      const d = heights[i] - heights[i + 1];
      if (d > maxDelta) heights[i] = heights[i + 1] + maxDelta;
      else if (d < -maxDelta) heights[i] = heights[i + 1] - maxDelta;
    }
  }
}

function smooth(heights: Float64Array): void {
  const copy = Float64Array.from(heights);
  for (let i = 0; i < heights.length; i++) {
    const a = copy[Math.max(0, i - 1)];
    const b = copy[i];
    const c = copy[Math.min(copy.length - 1, i + 1)];
    heights[i] = a * 0.25 + b * 0.5 + c * 0.25;
  }
}

export function generateTerrain(seed: number, cfg = T): TerrainModel {
  const rng = new Rng(seed ^ 0x51ed270b);
  const n = cfg.sampleCount;
  const width = CONFIG.world.width;
  const spacing = width / (n - 1);

  const low = octave(rng, 5, n);
  const mid = octave(rng, 11, n);
  const high = octave(rng, 23, n);

  const heights = new Float64Array(n);
  const base = cfg.baseline + rng.range(-18, 18);
  for (let i = 0; i < n; i++) {
    heights[i] = base + cfg.amplitude * (low[i] * 0.62 + mid[i] * 0.27 + high[i] * 0.11);
  }

  // 出生点压平成平台，避免开局角色卡在陡坡或洞里。
  const platforms: Array<{ x: number; y: number }> = [];
  for (const sx of CONFIG.fighter.spawnX) {
    platforms.push({ x: sx, y: base + rng.range(-14, 22) });
  }
  for (const p of platforms) {
    const r = cfg.spawnFlatRadius;
    for (let i = 0; i < n; i++) {
      const x = i * spacing;
      const d = Math.abs(x - p.x);
      if (d >= r) continue;
      const w = smoothstep(1 - d / r);
      heights[i] = heights[i] * (1 - w * 0.92) + p.y * (w * 0.92);
    }
  }

  smooth(heights);
  limitSlope(heights, spacing, cfg.maxSlope);

  for (let i = 0; i < n; i++) heights[i] = clamp(heights[i], cfg.minY, cfg.maxY);

  return { seed, width, sampleCount: n, spacing, heights, version: 0 };
}

/** 任意 x 处的地表 y（线性插值，越界按端点处理）。 */
export function heightAt(terrain: TerrainModel, x: number): number {
  const { heights, spacing, sampleCount } = terrain;
  const t = x / spacing;
  if (t <= 0) return heights[0];
  if (t >= sampleCount - 1) return heights[sampleCount - 1];
  const i = Math.floor(t);
  const f = t - i;
  return heights[i] * (1 - f) + heights[i + 1] * f;
}

/** 任意 x 处的坡度 dy/dx。 */
export function slopeAt(terrain: TerrainModel, x: number): number {
  const d = terrain.spacing;
  return (heightAt(terrain, x + d) - heightAt(terrain, x - d)) / (2 * d);
}

/** 第 i 段的地表法线（朝上的单位向量）。 */
export function normalAt(terrain: TerrainModel, x: number): { x: number; y: number } {
  const s = slopeAt(terrain, x);
  const len = Math.hypot(s, 1);
  return { x: s / len, y: -1 / len };
}

/**
 * 炮弹炸出的弹坑：只改高度图，物理分段由调用方按返回区间重建。
 * 返回受影响采样区间（闭区间），没有变化时返回 null。
 */
export function carveCrater(
  terrain: TerrainModel,
  cx: number,
  cy: number,
  radius: number,
  depth: number,
): { from: number; to: number } | null {
  const { heights, spacing, sampleCount } = terrain;
  const from = Math.max(1, Math.floor((cx - radius) / spacing));
  const to = Math.min(sampleCount - 2, Math.ceil((cx + radius) / spacing));
  if (to <= from) return null;

  let changed = false;
  for (let i = from; i <= to; i++) {
    const x = i * spacing;
    const dx = x - cx;
    const within = radius * radius - dx * dx;
    if (within <= 0) continue;
    const bowl = Math.sqrt(within) / radius;
    const surface = heightAt(terrain, x);
    if (surface > cy + radius * 0.9) continue; // 在弹坑上方，没被打到
    const next = clamp(surface + depth * bowl, T.minY, T.maxY);
    if (next > heights[i] + 0.5) {
      heights[i] = next;
      changed = true;
    }
  }
  if (!changed) return null;
  // 弹坑边缘做一次平滑，避免出现垂直尖刺。
  smooth(heights);
  limitSlope(heights, spacing, T.maxSlope * 1.6);
  terrain.version += 1;
  return { from: Math.max(1, from - 1), to: Math.min(sampleCount - 2, to + 1) };
}
