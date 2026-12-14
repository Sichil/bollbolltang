import { CONFIG, type GameConfig } from '../game/config';
import { clamp, smoothstep } from '../game/math';
import type { MapDef } from '../game/maps';
import { Rng } from '../game/rng';

/**
 * 地形用「高度图」表达：一份 257 采样点的 y 数组同时驱动
 *  - 物理：每段相邻采样之间生成一个静态刚体（旋转矩形）
 *  - 渲染：按同一数组填出地表、土层、岩层
 * 因此视觉地形与碰撞体天然同步，做地形破坏时也不会错位。
 *
 * 「几何空间」这种中间带虚空的地图，用 voidRange 标出一段没有地面的采样区间：
 * 该区间内 heights 填成 VOID_Y（远在世界之外），物理上等于空无一物，
 * 渲染时按连续地面段分别建路径，于是两边各成一块平台、中间是黑域。
 */
export interface TerrainModel {
  seed: number;
  width: number;
  sampleCount: number;
  spacing: number;
  heights: Float64Array;
  /** 每次挖坑递增，渲染层据此重建缓存路径。 */
  version: number;
  /** 虚空采样区间（含端点）；null = 整张地图连续地面。 */
  voidRange: { from: number; to: number } | null;
}

/** 虚空里的"地面"高度：落在世界外，炮弹在到达之前就已被判出界。 */
export const VOID_Y = 2600;

type TerrainCfg = GameConfig['terrain'];

const T = CONFIG.terrain;

export interface TerrainOptions {
  cfg?: TerrainCfg;
  /** 地图定义；不传就是经典的起伏草原。 */
  map?: MapDef;
}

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

function limitSlope(
  heights: Float64Array,
  spacing: number,
  maxSlope: number,
  from = 0,
  to = heights.length - 1,
): void {
  const maxDelta = maxSlope * spacing;
  for (let pass = 0; pass < 3; pass++) {
    for (let i = from + 1; i <= to; i++) {
      const d = heights[i] - heights[i - 1];
      if (d > maxDelta) heights[i] = heights[i - 1] + maxDelta;
      else if (d < -maxDelta) heights[i] = heights[i - 1] - maxDelta;
    }
    for (let i = to - 1; i >= from; i--) {
      const d = heights[i] - heights[i + 1];
      if (d > maxDelta) heights[i] = heights[i + 1] + maxDelta;
      else if (d < -maxDelta) heights[i] = heights[i + 1] - maxDelta;
    }
  }
}

function smooth(heights: Float64Array, from = 0, to = heights.length - 1): void {
  const copy = Float64Array.from(heights);
  for (let i = from; i <= to; i++) {
    const a = copy[Math.max(from, i - 1)];
    const b = copy[i];
    const c = copy[Math.min(to, i + 1)];
    heights[i] = a * 0.25 + b * 0.5 + c * 0.25;
  }
}

/** 把 map.center 的世界坐标换算成采样下标区间。 */
function voidRangeOf(
  map: MapDef,
  spacing: number,
  sampleCount: number,
): { from: number; to: number } | null {
  if (!map.center) return null;
  const from = Math.max(1, Math.ceil(map.center.left / spacing));
  const to = Math.min(sampleCount - 2, Math.floor(map.center.right / spacing));
  if (to - from < 2) return null;
  return { from, to };
}

function isVoidIndex(range: { from: number; to: number } | null, i: number): boolean {
  return range !== null && i >= range.from && i <= range.to;
}

/** 连续地面段（用于物理分段与渲染路径）。 */
export function solidRuns(
  model: Pick<TerrainModel, 'sampleCount' | 'voidRange'>,
): Array<{ from: number; to: number }> {
  const last = model.sampleCount - 1;
  if (!model.voidRange) return [{ from: 0, to: last }];
  const runs: Array<{ from: number; to: number }> = [];
  const { from, to } = model.voidRange;
  if (from - 1 >= 1) runs.push({ from: 0, to: from - 1 });
  if (to + 1 <= last - 1) runs.push({ from: to + 1, to: last });
  return runs;
}

function buildRolling(
  heights: Float64Array,
  cfg: TerrainCfg,
  rng: Rng,
  spacing: number,
  sampleCount: number,
): number {
  const low = octave(rng, 5, sampleCount);
  const mid = octave(rng, 11, sampleCount);
  const high = octave(rng, 23, sampleCount);

  const base = cfg.baseline + rng.range(-18, 18);
  for (let i = 0; i < sampleCount; i++) {
    heights[i] = base + cfg.amplitude * (low[i] * 0.62 + mid[i] * 0.27 + high[i] * 0.11);
  }

  // 出生点压平成平台，避免开局角色卡在陡坡或洞里。
  for (const sx of CONFIG.fighter.spawnX) {
    const py = base + rng.range(-14, 22);
    flattenAround(heights, sx, py, cfg.spawnFlatRadius, spacing, sampleCount);
  }

  smooth(heights);
  limitSlope(heights, spacing, cfg.maxSlope);
  return base;
}

function flattenAround(
  heights: Float64Array,
  cx: number,
  cy: number,
  radius: number,
  spacing: number,
  sampleCount: number,
): void {
  for (let i = 0; i < sampleCount; i++) {
    const x = i * spacing;
    const d = Math.abs(x - cx);
    if (d >= radius) continue;
    const w = smoothstep(1 - d / radius);
    heights[i] = heights[i] * (1 - w * 0.92) + cy * (w * 0.92);
  }
}

/** 两块平台 + 中间虚空：平台只有轻微起伏，保证站位与瞄准手感干净。 */
function buildTwinPlatform(
  heights: Float64Array,
  cfg: TerrainCfg,
  map: MapDef,
  rng: Rng,
  spacing: number,
  sampleCount: number,
  voidRange: { from: number; to: number } | null,
): void {
  const [leftY, rightY] = map.platformY;
  const midX = map.center ? (map.center.left + map.center.right) / 2 : CONFIG.world.width / 2;
  const wobble = octave(rng, 6, sampleCount);

  for (let i = 0; i < sampleCount; i++) {
    if (isVoidIndex(voidRange, i)) {
      heights[i] = VOID_Y;
      continue;
    }
    const x = i * spacing;
    const baseY = x < midX ? leftY : rightY;
    heights[i] = baseY + wobble[i] * 4;
  }

  // 出生点附近压平：站姿稳定，也不会因为贴边被空气墙推下去。
  CONFIG.fighter.spawnX.forEach((sx, idx) => {
    flattenAround(heights, sx, idx === 0 ? leftY : rightY, cfg.spawnFlatRadius, spacing, sampleCount);
  });

  for (const run of solidRuns({ sampleCount, voidRange })) {
    smooth(heights, run.from, run.to);
    limitSlope(heights, spacing, cfg.maxSlope, run.from, run.to);
    for (let i = run.from; i <= run.to; i++) heights[i] = clamp(heights[i], cfg.minY, cfg.maxY);
  }
}

export function generateTerrain(seed: number, opts: TerrainOptions = {}): TerrainModel {
  const cfg = opts.cfg ?? T;
  const map = opts.map;
  const n = cfg.sampleCount;
  const width = CONFIG.world.width;
  const spacing = width / (n - 1);

  const rng = new Rng(seed ^ 0x51ed270b);
  const heights = new Float64Array(n);
  const twin = map?.terrain === 'twin-platform';
  const voidRange = map && twin ? voidRangeOf(map, spacing, n) : null;

  if (twin && map) {
    buildTwinPlatform(heights, cfg, map, rng, spacing, n, voidRange);
  } else {
    buildRolling(heights, cfg, rng, spacing, n);
    for (let i = 0; i < n; i++) heights[i] = clamp(heights[i], cfg.minY, cfg.maxY);
  }

  return { seed, width, sampleCount: n, spacing, heights, version: 0, voidRange };
}

/** 任意 x 处的地表 y（线性插值，越界按端点处理；虚空内返回 VOID_Y）。 */
export function heightAt(terrain: TerrainModel, x: number): number {
  const { heights, spacing, sampleCount } = terrain;
  const t = x / spacing;
  if (t <= 0) return heights[0];
  if (t >= sampleCount - 1) return heights[sampleCount - 1];
  const i = Math.floor(t);
  const f = t - i;
  return heights[i] * (1 - f) + heights[i + 1] * f;
}

/** 该 x 是否落在虚空（没有地面）里。 */
export function isVoidX(terrain: TerrainModel, x: number): boolean {
  const r = terrain.voidRange;
  if (!r) return false;
  const i = x / terrain.spacing;
  return i >= r.from - 0.5 && i <= r.to + 0.5;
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
  const { heights, spacing, sampleCount, voidRange } = terrain;
  const from = Math.max(1, Math.floor((cx - radius) / spacing));
  const to = Math.min(sampleCount - 2, Math.ceil((cx + radius) / spacing));
  if (to <= from) return null;

  let changed = false;
  for (let i = from; i <= to; i++) {
    if (voidRange && i >= voidRange.from && i <= voidRange.to) continue;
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
