import { CONFIG, type GameConfig } from '../game/config';
import { clamp, damp } from '../game/math';
import type { Vec2 } from '../game/types';

export interface Framing {
  a: Vec2;
  b: Vec2;
}

/**
 * 相机：桌面端铺满整张地图；竖屏手机在瞄准时把双方都框进来，
 * 飞行时放大跟随炮弹。同时负责屏幕震动。
 */
export class Camera {
  x = 800;
  y = 450;
  scale = 1;

  private w = 1;
  private h = 1;
  private seeded = false;
  private shakeMs = 0;
  private shakeTotal = 260;
  private shakeAmp = 0;
  private ox = 0;
  private oy = 0;

  constructor(private cfg: GameConfig = CONFIG) {}

  get width(): number {
    return this.w;
  }

  get height(): number {
    return this.h;
  }

  get isPortrait(): boolean {
    return this.w / this.h < 1.05;
  }

  resize(w: number, h: number): void {
    this.w = Math.max(1, w);
    this.h = Math.max(1, h);
  }

  shake(amplitude: number, ms = 260): void {
    this.shakeAmp = Math.max(this.shakeAmp * 0.6, amplitude);
    this.shakeTotal = ms;
    this.shakeMs = Math.max(this.shakeMs, ms);
  }

  update(focus: Vec2, dtMs: number, framing?: Framing): void {
    const dt = Math.min(dtMs, 50) / 1000;
    const { width, height } = this.cfg.world;
    const portrait = this.isPortrait;

    let targetScale: number;
    let tx: number;
    let ty: number;

    if (!portrait) {
      targetScale = Math.min(this.w / width, this.h / height);
      tx = width / 2;
      ty = height / 2;
    } else if (framing) {
      // 竖屏瞄准：把双方都放进画面，方便判断距离和角度。
      const spanX = Math.abs(framing.a.x - framing.b.x) + 200;
      const spanY = Math.abs(framing.a.y - framing.b.y) + 560;
      const fit = Math.min(this.w / spanX, this.h / spanY);
      targetScale = clamp(fit, this.w / width, this.w / 620);
      tx = (framing.a.x + framing.b.x) / 2;
      ty = Math.max(framing.a.y, framing.b.y) - 110;
    } else {
      targetScale = Math.min(this.w / this.cfg.camera.portraitWidth, this.h / this.cfg.camera.portraitHeight);
      tx = focus.x;
      ty = focus.y - 40;
    }

    if (!portrait) {
      const viewW = this.w / targetScale;
      const viewH = this.h / targetScale;
      if (viewW < width) tx = clamp(focus.x, viewW / 2, width - viewW / 2);
      if (viewH < height) ty = clamp(focus.y - 40, viewH / 2, height - viewH / 2);
    } else {
      const viewW = this.w / targetScale;
      const viewH = this.h / targetScale;
      tx = viewW < width ? clamp(tx, viewW / 2, width - viewW / 2) : width / 2;
      ty = viewH < height ? clamp(ty, viewH / 2, height - viewH / 2) : height / 2;
    }

    if (!this.seeded) {
      this.scale = targetScale;
      this.x = tx;
      this.y = ty;
      this.seeded = true;
    } else {
      this.scale = damp(this.scale, targetScale, 5, dt);
      this.x = damp(this.x, tx, 4.2, dt);
      this.y = damp(this.y, ty, 4.2, dt);
    }

    if (this.shakeMs > 0) {
      this.shakeMs = Math.max(0, this.shakeMs - dtMs);
      const k = this.shakeAmp * (this.shakeMs / this.shakeTotal);
      this.ox = (Math.random() * 2 - 1) * k;
      this.oy = (Math.random() * 2 - 1) * k;
      if (this.shakeMs === 0) this.shakeAmp = 0;
    } else {
      this.ox = 0;
      this.oy = 0;
    }
  }

  snap(): void {
    this.seeded = false;
  }

  apply(ctx: CanvasRenderingContext2D, dpr: number): void {
    const s = this.scale * dpr;
    const cx = this.w / 2 + this.ox;
    const cy = this.h / 2 + this.oy;
    ctx.setTransform(s, 0, 0, s, (cx - this.x * this.scale) * dpr, (cy - this.y * this.scale) * dpr);
  }

  project(p: Vec2): Vec2 {
    return {
      x: (p.x - this.x) * this.scale + this.w / 2 + this.ox,
      y: (p.y - this.y) * this.scale + this.h / 2 + this.oy,
    };
  }

  toWorld(clientX: number, clientY: number, rect: DOMRect): Vec2 {
    return {
      x: (clientX - rect.left - (this.w / 2 + this.ox)) / this.scale + this.x,
      y: (clientY - rect.top - (this.h / 2 + this.oy)) / this.scale + this.y,
    };
  }
}
