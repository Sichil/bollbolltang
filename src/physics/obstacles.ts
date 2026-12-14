import type { ObstacleConfig } from '../game/config';
import { clamp } from '../game/math';
import { Rng } from '../game/rng';
import type { Vec2 } from '../game/types';

/**
 * 中部随机几何障碍物（几何空间地图专属）。
 *
 * 形状是「空心」的：只让炮弹撞在圆环 / 多边形描边上，中间可以穿过去。
 * 因此这里走解析几何而不是 Matter 刚体——环厚只有十几像素，
 * 用刚体要做多边形挖洞，反而更麻烦；解析法还能精确跟着缩放动画走。
 */
export type ShapeKind = 'circle' | 'triangle' | 'square' | 'pentagon' | 'hexagon';

export const SHAPE_KINDS: readonly ShapeKind[] = [
  'circle',
  'triangle',
  'square',
  'pentagon',
  'hexagon',
];

const SIDES: Record<ShapeKind, number> = {
  circle: 0,
  triangle: 3,
  square: 4,
  pentagon: 5,
  hexagon: 6,
};

export interface Obstacle {
  id: number;
  kind: ShapeKind;
  /** 0 = 圆环，n = 正 n 边形描边。 */
  sides: number;
  cx: number;
  cy: number;
  /** 满尺寸外接半径（缩放前）。 */
  radius: number;
  /** 描边厚度。 */
  thickness: number;
  /** 弧度。 */
  rotation: number;
  spin: number;
  ageMs: number;
  lifeMs: number;
  /** 0-1 左右的当前缩放（放大阶段会轻微过冲）。 */
  scale: number;
  /** 0-1，收缩末尾淡出。 */
  opacity: number;
  growMs: number;
  holdMs: number;
  shrinkMs: number;
}

export interface ObstacleRegion {
  left: number;
  right: number;
}

export interface ObstacleProbe {
  obstacle: Obstacle;
  /** 推出去之后的炮弹圆心。 */
  x: number;
  y: number;
  /** 边界法线（从描边指向炮弹，单位向量）。 */
  nx: number;
  ny: number;
}

const easeOutBack = (t: number): number => {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  const x = t - 1;
  return 1 + c3 * x * x * x + c1 * x * x;
};

/** 正多边形顶点（世界坐标）。圆环返回空数组，用半径画。 */
export function outline(o: Obstacle): Vec2[] {
  const n = o.sides;
  const r = o.radius * o.scale;
  if (n < 3) return [];
  const pts: Vec2[] = [];
  for (let i = 0; i < n; i++) {
    const a = o.rotation + (i * Math.PI * 2) / n;
    pts.push({ x: o.cx + Math.cos(a) * r, y: o.cy + Math.sin(a) * r });
  }
  return pts;
}

/** 描边半径（含厚度的一半）。 */
export function ringRadius(o: Obstacle): number {
  return o.radius * o.scale;
}

function closestOnSegment(px: number, py: number, ax: number, ay: number, bx: number, by: number): Vec2 {
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  if (len2 < 1e-9) return { x: ax, y: ay };
  const t = clamp(((px - ax) * dx + (py - ay) * dy) / len2, 0, 1);
  return { x: ax + dx * t, y: ay + dy * t };
}

/** 点到「描边」的最近点，以及带符号距离（负数 = 落在空心内部）。 */
function boundaryOf(o: Obstacle, px: number, py: number): { cx: number; cy: number; dist: number } {
  const r = ringRadius(o);
  if (o.sides < 3) {
    const dx = px - o.cx;
    const dy = py - o.cy;
    const len = Math.hypot(dx, dy);
    if (len < 1e-6) return { cx: o.cx, cy: o.cy - r, dist: -r };
    return { cx: o.cx + (dx / len) * r, cy: o.cy + (dy / len) * r, dist: len - r };
  }

  const pts = outline(o);
  let best: Vec2 = pts[0];
  let bestDist = Infinity;
  let sign = 1;
  const inside = ((): boolean => {
    let neg = 0;
    let pos = 0;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      const cross = (b.x - a.x) * (py - a.y) - (b.y - a.y) * (px - a.x);
      if (cross < 0) neg += 1;
      else pos += 1;
    }
    return neg === 0 || pos === 0;
  })();

  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    const c = closestOnSegment(px, py, a.x, a.y, b.x, b.y);
    const d = Math.hypot(px - c.x, py - c.y);
    if (d < bestDist) {
      bestDist = d;
      best = c;
    }
  }
  if (inside) sign = -1;
  return { cx: best.x, cy: best.y, dist: bestDist * sign };
}

/**
 * 障碍物场：负责生成、放大缩小动画、以及炮弹与描边的碰撞。
 * 全部走种子随机，同一局同一节奏可复现（测试与 ?seed= 都依赖这点）。
 */
export class ObstacleField {
  readonly list: Obstacle[] = [];

  private rng: Rng;
  private nextId = 1;
  private spawnIn: number;
  private cfg: ObstacleConfig;
  private region: ObstacleRegion;

  constructor(cfg: ObstacleConfig, region: ObstacleRegion, seed: number) {
    this.cfg = cfg;
    this.region = region;
    this.rng = new Rng((seed ^ 0x6b43e5a1) >>> 0);
    this.spawnIn = cfg.firstDelayMs;
  }

  clear(): void {
    this.list.length = 0;
    this.spawnIn = this.cfg.firstDelayMs;
  }

  private get totalLifeMs(): number {
    return this.cfg.growMs + this.cfg.holdMs + this.cfg.shrinkMs;
  }

  update(dtMs: number, avoid?: Vec2 | null): void {
    const cfg = this.cfg;

    for (let i = this.list.length - 1; i >= 0; i--) {
      const o = this.list[i];
      o.ageMs += dtMs;
      o.rotation += o.spin * (dtMs / 1000);

      const grow = o.ageMs / cfg.growMs;
      const shrink = (o.ageMs - cfg.growMs - cfg.holdMs) / cfg.shrinkMs;

      if (o.ageMs >= o.lifeMs) {
        this.list.splice(i, 1);
        continue;
      }
      if (grow < 1) {
        o.scale = clamp(easeOutBack(grow), 0.02, 1.12);
        o.opacity = clamp(grow / 0.45, 0, 1);
      } else if (shrink <= 0) {
        o.scale = 1;
        o.opacity = 1;
      } else {
        const t = clamp(shrink, 0, 1);
        o.scale = 1 - t * t;
        o.opacity = clamp(1 - t * 1.15, 0, 1);
      }
    }

    this.spawnIn -= dtMs;
    if (this.spawnIn > 0) return;
    if (this.list.length >= cfg.maxActive) {
      this.spawnIn = 260;
      return;
    }
    this.spawn(avoid ?? null);
    this.spawnIn = this.rng.range(cfg.minGapMs, cfg.maxGapMs);
  }

  private spawn(avoid: Vec2 | null): void {
    const cfg = this.cfg;
    const pad = cfg.edgePadX;
    const left = this.region.left + pad;
    const right = this.region.right - pad;
    if (right - left < 60) return;

    for (let attempt = 0; attempt < 8; attempt++) {
      const radius = this.rng.range(cfg.minRadius, cfg.maxRadius);
      const x = this.rng.range(left, right);
      const y = this.rng.range(cfg.spawnTop, cfg.spawnBottom);

      // 不糊在炮弹脸上，也不和已有的环重叠
      if (avoid && Math.hypot(avoid.x - x, avoid.y - y) < cfg.minGapToShell + radius) continue;
      let overlapped = false;
      for (const o of this.list) {
        if (Math.hypot(o.cx - x, o.cy - y) < (o.radius + radius) * 1.05) overlapped = true;
      }
      if (overlapped) continue;

      const kind = this.rng.pick(SHAPE_KINDS);
      this.list.push({
        id: this.nextId++,
        kind,
        sides: SIDES[kind],
        cx: x,
        cy: y,
        radius,
        thickness: cfg.thickness,
        rotation: this.rng.range(0, Math.PI * 2),
        spin: this.rng.range(-0.55, 0.55),
        ageMs: 0,
        lifeMs: this.totalLifeMs,
        scale: 0.02,
        opacity: 0,
        growMs: cfg.growMs,
        holdMs: cfg.holdMs,
        shrinkMs: cfg.shrinkMs,
      });
      return;
    }
  }

  /** 炮弹圆心 (x, y) 是否压到某个环的描边；命中则给出推出位置与法线。 */
  probe(x: number, y: number, shellRadius: number): ObstacleProbe | null {
    for (const o of this.list) {
      if (o.scale < 0.28) continue;
      const b = boundaryOf(o, x, y);
      const band = shellRadius + o.thickness / 2;
      if (Math.abs(b.dist) > band) continue;

      let nx = x - b.cx;
      let ny = y - b.cy;
      const len = Math.hypot(nx, ny);
      if (len < 1e-6) {
        nx = 0;
        ny = -1;
      } else {
        nx /= len;
        ny /= len;
      }
      return {
        obstacle: o,
        x: b.cx + nx * (band + 0.6),
        y: b.cy + ny * (band + 0.6),
        nx,
        ny,
      };
    }
    return null;
  }
}
