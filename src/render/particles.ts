interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
  gravity: number;
  drag: number;
  ring: boolean;
}

export interface ParticleOptions {
  color: string;
  size?: number;
  gravity?: number;
  drag?: number;
  life?: number;
  ring?: boolean;
}

/** 简单对象池粒子，数量由性能档位限制。 */
export class Particles {
  private pool: Particle[] = [];
  private limit: number;

  constructor(limit: number) {
    this.limit = limit;
  }

  setLimit(limit: number): void {
    this.limit = limit;
    if (this.pool.length > limit) this.pool.length = limit;
  }

  get count(): number {
    return this.pool.length;
  }

  spawn(x: number, y: number, vx: number, vy: number, opts: ParticleOptions): void {
    if (this.pool.length >= this.limit) return;
    const life = opts.life ?? 0.6;
    this.pool.push({
      x,
      y,
      vx,
      vy,
      life,
      maxLife: life,
      size: opts.size ?? 4,
      color: opts.color,
      gravity: opts.gravity ?? 900,
      drag: opts.drag ?? 0.9,
      ring: opts.ring ?? false,
    });
  }

  burst(x: number, y: number, count: number, opts: ParticleOptions, speed = 260): void {
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + Math.random() * 0.5;
      const s = speed * (0.35 + Math.random() * 0.85);
      this.spawn(x, y, Math.cos(a) * s, Math.sin(a) * s, {
        ...opts,
        size: (opts.size ?? 4) * (0.6 + Math.random() * 0.8),
        life: (opts.life ?? 0.6) * (0.7 + Math.random() * 0.6),
      });
    }
  }

  update(dtMs: number): void {
    const dt = dtMs / 1000;
    for (let i = this.pool.length - 1; i >= 0; i--) {
      const p = this.pool[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.pool.splice(i, 1);
        continue;
      }
      p.vy += p.gravity * dt;
      p.vx *= p.drag;
      p.vy *= p.drag;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
  }

  draw(ctx: CanvasRenderingContext2D): void {
    for (const p of this.pool) {
      const t = Math.max(0, p.life / p.maxLife);
      ctx.globalAlpha = t;
      ctx.fillStyle = p.color;
      if (p.ring) {
        ctx.globalAlpha = t * 0.5;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * (2.2 - t), 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * (0.4 + t * 0.6), 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
  }

  clear(): void {
    this.pool.length = 0;
  }
}
