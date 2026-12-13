import { muzzlePoint, simulateShot } from '../game/ballistics';
import { getCharacter } from '../game/characters';
import { CONFIG, type GameConfig } from '../game/config';
import { clamp, degToRad } from '../game/math';
import type { Match } from '../game/match';
import type { FighterState, MatchEvent, Vec2 } from '../game/types';
import { heightAt, type TerrainModel } from '../physics/terrain';
import { Camera } from './camera';
import { characterHeight, drawCharacter } from './chibi';
import { Particles } from './particles';
import { FONT_STACK, GROUND, HILL_FAR, HILL_NEAR, CLOUD, SKY, TEAM } from './theme';

interface FloatText {
  x: number;
  y: number;
  text: string;
  color: string;
  life: number;
  max: number;
}

interface Decal {
  x: number;
  y: number;
  r: number;
  tone: number;
}

function rr(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

/** 伪随机（只用于装饰，不影响玩法）。 */
function noise(seed: number): number {
  const x = Math.sin(seed * 12.9898) * 43758.5453;
  return x - Math.floor(x);
}

export class Renderer {
  private ctx: CanvasRenderingContext2D;
  private camera: Camera;
  private particles: Particles;
  private floats: FloatText[] = [];
  private decals: Decal[] = [];
  private time = 0;
  private dpr = 1;
  private dprCap = 2;
  private terrainCache: { model: TerrainModel; version: number; soil: Path2D; grass: Path2D } | null = null;
  private guideCache: { key: string; points: Vec2[] } | null = null;

  constructor(
    private canvas: HTMLCanvasElement,
    private cfg: GameConfig = CONFIG,
    camera?: Camera,
  ) {
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) throw new Error('Canvas 2D 不可用');
    this.ctx = ctx;
    this.camera = camera ?? new Camera(cfg);
    this.particles = new Particles(cfg.effects.maxParticles);
  }

  get activeCamera(): Camera {
    return this.camera;
  }

  get dprValue(): number {
    return this.dpr;
  }

  setDprCap(cap: number): void {
    this.dprCap = cap;
  }

  setParticleLimit(limit: number): void {
    this.particles.setLimit(limit);
  }

  resize(): void {
    const rect = this.canvas.getBoundingClientRect();
    this.dpr = Math.min(window.devicePixelRatio || 1, this.dprCap);
    const w = Math.max(1, Math.round(rect.width));
    const h = Math.max(1, Math.round(rect.height));
    const pw = Math.round(w * this.dpr);
    const ph = Math.round(h * this.dpr);
    if (this.canvas.width !== pw || this.canvas.height !== ph) {
      this.canvas.width = pw;
      this.canvas.height = ph;
    }
    this.camera.resize(w, h);
  }

  reset(): void {
    this.particles.clear();
    this.floats = [];
    this.decals = [];
    this.camera.snap();
  }

  onEvent(e: MatchEvent): void {
    switch (e.type) {
      case 'launch': {
        const dir = e.side === 'player' ? 1 : -1;
        const rad = degToRad(e.angleDeg);
        for (let i = 0; i < 10; i++) {
          this.particles.spawn(
            e.x,
            e.y,
            Math.cos(rad) * dir * 120 + (Math.random() - 0.5) * 90,
            -Math.sin(rad) * 120 + (Math.random() - 0.5) * 90,
            { color: i % 3 === 0 ? '#ffd9a0' : 'rgba(255,255,255,0.65)', size: 4, gravity: 60, life: 0.42, drag: 0.9 },
          );
        }
        this.camera.shake(3, 160);
        break;
      }
      case 'hit': {
        const palette = TEAM[e.side];
        this.particles.burst(e.x, e.y, 16, { color: palette.main, size: 4, gravity: 260, life: 0.5 }, 320);
        this.particles.burst(e.x, e.y, 6, { color: '#fff6d8', size: 3, gravity: 120, life: 0.32 }, 190);
        this.addFloat(e.x, e.y - 8, `-${e.damage}`, palette.main);
        this.camera.shake(7, 240);
        break;
      }
      case 'blast': {
        this.particles.burst(e.x, e.y, 22, { color: '#ffb347', size: 6, gravity: 420, life: 0.55 }, 420);
        this.particles.burst(e.x, e.y, 14, { color: 'rgba(255,240,210,0.8)', size: 9, gravity: -40, life: 0.75, drag: 0.88 }, 220);
        this.particles.spawn(e.x, e.y, 0, 0, { color: 'rgba(255,200,120,0.5)', size: 26, ring: true, gravity: 0, life: 0.4 });
        this.decals.push({ x: e.x, y: e.y, r: 16 + Math.random() * 8, tone: Math.random() });
        if (this.decals.length > 24) this.decals.shift();
        this.camera.shake(11, 320);
        break;
      }
      case 'bump': {
        const k = clamp(e.impact / 900, 0.2, 1);
        this.particles.burst(e.x, e.y, Math.round(4 + k * 6), { color: 'rgba(214,190,150,0.8)', size: 3, gravity: 320, life: 0.34 }, 150 * k);
        if (e.impact > 500) this.camera.shake(2.5, 140);
        break;
      }
      case 'settle':
        this.particles.burst(e.x, e.y, 5, { color: 'rgba(210,190,160,0.55)', size: 3, gravity: 200, life: 0.4 }, 90);
        break;
      case 'start':
        this.reset();
        break;
      default:
        break;
    }
  }

  private addFloat(x: number, y: number, text: string, color: string): void {
    this.floats.push({ x, y, text, color, life: 0.95, max: 0.95 });
  }

  // ------------------------------------------------------------- 绘制

  draw(match: Match, alpha: number, dtMs: number): void {
    this.time += dtMs;
    const ctx = this.ctx;
    const data = match.world.renderData(alpha);
    const state = match.state;

    const focus: Vec2 = data.shell ?? {
      x: state.turn === 'player' ? state.player.x : state.ai.x,
      y: state.turn === 'player' ? state.player.y : state.ai.y,
    };
    const aiming = state.turn === 'player' && (state.phase === 'aiming' || state.phase === 'charging');
    this.camera.update(
      focus,
      dtMs,
      aiming ? { a: { x: data.player.x, y: data.player.y }, b: { x: data.ai.x, y: data.ai.y } } : undefined,
    );

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    this.drawSky();

    this.camera.apply(ctx, this.dpr);
    this.drawClouds(match);
    this.drawHills();
    this.drawTerrain(match.terrain);
    this.drawDecals();
    this.drawWindStreaks(match.state.wind);
    this.drawGuide(match, alpha);
    this.drawFighter(state.player, data.player.x, data.player.y, state.turn === 'player' && state.phase !== 'gameOver', match);
    this.drawFighter(state.ai, data.ai.x, data.ai.y, state.turn === 'ai' && state.phase !== 'gameOver', match);
    this.drawShell(
      data.shell,
      data.trail,
      getCharacter(state.turn === 'player' ? state.playerChar : state.aiChar),
    );
    this.particles.update(dtMs);
    this.particles.draw(ctx);
    this.drawFloats(dtMs);
    this.drawOffscreenMarkers(state, data);
  }

  private drawOffscreenMarkers(
    state: { player: FighterState; ai: FighterState },
    data: { player: { x: number; y: number }; ai: { x: number; y: number } },
  ): void {
    const ctx = this.ctx;
    const w = this.camera.width;
    const h = this.camera.height;
    const margin = 26;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `700 12px ${FONT_STACK}`;

    for (const side of ['player', 'ai'] as const) {
      const target = side === 'player' ? data.player : data.ai;
      const proj = this.camera.project({ x: target.x, y: target.y - 34 });
      if (proj.x > margin && proj.x < w - margin) continue;
      if (state[side].hp <= 0) continue;

      const toLeft = proj.x <= w / 2;
      const boxW = 96;
      const boxH = 30;
      const inset = 14;
      const x = toLeft ? margin + inset + boxW / 2 : w - margin - inset - boxW / 2;
      const y = clamp(proj.y, 132, h - 176);
      const palette = TEAM[side];

      ctx.save();
      ctx.globalAlpha = 0.9;
      ctx.fillStyle = 'rgba(8, 16, 26, 0.78)';
      ctx.strokeStyle = 'rgba(255,255,255,0.18)';
      ctx.lineWidth = 1;
      rr(ctx, x - boxW / 2, y - boxH / 2, boxW, boxH, 10);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = palette.main;
      ctx.beginPath();
      const tipX = toLeft ? margin : w - margin;
      const baseX = toLeft ? x - boxW / 2 - 2 : x + boxW / 2 + 2;
      ctx.moveTo(tipX, y);
      ctx.lineTo(baseX, y - 7);
      ctx.lineTo(baseX, y + 7);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#ffffff';
      const meters = Math.round(Math.abs(target.x - this.camera.x) / 10);
      ctx.fillText(`${side === 'player' ? '你' : '对手'} ${meters}m`, x, y);
      ctx.restore();
    }
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
  }

  private drawSky(): void {
    const ctx = this.ctx;
    const w = this.canvas.width;
    const h = this.canvas.height;
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, SKY.top);
    g.addColorStop(0.45, SKY.mid);
    g.addColorStop(0.78, SKY.low);
    g.addColorStop(1, SKY.horizon);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    // 太阳光晕
    const sunX = w * 0.72;
    const sunY = h * 0.16;
    const sun = ctx.createRadialGradient(sunX, sunY, 0, sunX, sunY, h * 0.45);
    sun.addColorStop(0, 'rgba(255, 226, 176, 0.55)');
    sun.addColorStop(0.25, 'rgba(255, 214, 150, 0.18)');
    sun.addColorStop(1, 'rgba(255, 214, 150, 0)');
    ctx.fillStyle = sun;
    ctx.fillRect(0, 0, w, h);
  }

  private drawClouds(match: Match): void {
    const ctx = this.ctx;
    const wind = match.state.wind;
    const drift = (this.time / 1000) * (wind / 90);
    ctx.save();
    ctx.fillStyle = CLOUD;
    for (let i = 0; i < 7; i++) {
      const baseX = noise(i + 1) * 2200;
      const x = ((baseX + drift * (0.4 + noise(i + 8)) + 2600) % 2400) - 400;
      const y = 70 + noise(i + 20) * 180;
      const s = 0.55 + noise(i + 30) * 0.9;
      ctx.beginPath();
      ctx.ellipse(x, y, 90 * s, 30 * s, 0, 0, Math.PI * 2);
      ctx.ellipse(x + 60 * s, y + 6 * s, 62 * s, 24 * s, 0, 0, Math.PI * 2);
      ctx.ellipse(x - 58 * s, y + 8 * s, 54 * s, 20 * s, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private hillPath(baseY: number, amp: number, freq: number, phase: number): Path2D {
    const p = new Path2D();
    const width = this.cfg.world.width;
    p.moveTo(-600, 1400);
    for (let x = -600; x <= width + 600; x += 24) {
      const y =
        baseY -
        Math.sin(x * freq + phase) * amp -
        Math.sin(x * freq * 2.3 + phase * 1.7) * amp * 0.35;
      p.lineTo(x, y);
    }
    p.lineTo(width + 600, 1400);
    p.closePath();
    return p;
  }

  private drawHills(): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.fillStyle = HILL_FAR;
    ctx.fill(this.hillPath(540, 54, 0.0032, 1.1));
    ctx.fillStyle = HILL_NEAR;
    ctx.fill(this.hillPath(600, 40, 0.0051, 3.4));
    ctx.restore();
  }

  private buildTerrainPaths(model: TerrainModel): { soil: Path2D; grass: Path2D } {
    const { heights, spacing, sampleCount, width } = model;
    const soil = new Path2D();
    soil.moveTo(-600, heights[0]);
    for (let i = 0; i < sampleCount; i++) soil.lineTo(i * spacing, heights[i]);
    soil.lineTo(width + 600, heights[sampleCount - 1]);
    soil.lineTo(width + 600, 1500);
    soil.lineTo(-600, 1500);
    soil.closePath();

    const grass = new Path2D();
    grass.moveTo(-600, heights[0]);
    for (let i = 0; i < sampleCount; i++) grass.lineTo(i * spacing, heights[i]);
    for (let i = sampleCount - 1; i >= 0; i--) grass.lineTo(i * spacing, heights[i] + 24);
    grass.closePath();
    return { soil, grass };
  }

  private drawTerrain(model: TerrainModel): void {
    const ctx = this.ctx;
    if (!this.terrainCache || this.terrainCache.model !== model || this.terrainCache.version !== model.version) {
      this.terrainCache = { model, version: model.version, ...this.buildTerrainPaths(model) };
    }
    const { soil, grass } = this.terrainCache;

    const g = ctx.createLinearGradient(0, 520, 0, 1100);
    g.addColorStop(0, GROUND.soilTop);
    g.addColorStop(0.35, GROUND.soilMid);
    g.addColorStop(1, GROUND.soilBottom);
    ctx.fillStyle = g;
    ctx.fill(soil);

    // 草皮：只覆盖地表以下 24px 的带状区域
    ctx.save();
    ctx.clip(grass);
    const rg = ctx.createLinearGradient(0, 480, 0, 860);
    rg.addColorStop(0, GROUND.grassTop);
    rg.addColorStop(1, GROUND.grassBottom);
    ctx.fillStyle = rg;
    ctx.fillRect(-600, 400, this.cfg.world.width + 1200, 560);
    ctx.restore();

    // 地表高光线
    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let i = 0; i < model.sampleCount; i++) {
      const x = i * model.spacing;
      const y = model.heights[i];
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();

    // 土层石子
    for (let i = 0; i < 120; i++) {
      const x = noise(i * 3.1 + 7) * this.cfg.world.width;
      const depth = 40 + noise(i * 7.7 + 3) * 220;
      const y = heightAt(model, x) + depth;
      if (y > 1200) continue;
      ctx.fillStyle = GROUND.pebble;
      ctx.beginPath();
      ctx.ellipse(x, y, 3 + noise(i * 2.3) * 5, 2 + noise(i * 5.9) * 3, noise(i) * 3, 0, Math.PI * 2);
      ctx.fill();
    }

    // 草丛
    ctx.strokeStyle = 'rgba(72, 150, 78, 0.85)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 90; i++) {
      const x = noise(i * 1.7 + 11) * this.cfg.world.width;
      const y = heightAt(model, x);
      const h = 6 + noise(i * 4.3) * 8;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo(x + 2, y - h * 0.6, x + 4, y - h);
      ctx.stroke();
    }
  }

  private drawDecals(): void {
    const ctx = this.ctx;
    for (const d of this.decals) {
      const g = ctx.createRadialGradient(d.x, d.y, 0, d.x, d.y, d.r);
      g.addColorStop(0, 'rgba(40, 24, 12, 0.55)');
      g.addColorStop(1, 'rgba(40, 24, 12, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(d.x, d.y, d.r * 1.4, d.r * 0.6, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private drawWindStreaks(wind: number): void {
    if (Math.abs(wind) < 25) return;
    const ctx = this.ctx;
    const dir = Math.sign(wind);
    const strength = Math.min(Math.abs(wind) / 130, 1);
    ctx.save();
    ctx.strokeStyle = `rgba(255,255,255,${0.22 + strength * 0.28})`;
    ctx.lineWidth = 2;
    for (let i = 0; i < 14; i++) {
      const speed = 40 + strength * 180;
      const baseX = noise(i + 3) * 2000;
      const x = ((baseX + (dir * this.time * speed) / 1000 + 2600) % 2200) - 300;
      const y = 90 + noise(i + 40) * 380;
      const len = 24 + strength * 40 + noise(i + 9) * 20;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + dir * len, y);
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawGuide(match: Match, _alpha: number): void {
    const st = match.state;
    if (st.turn !== 'player' || (st.phase !== 'aiming' && st.phase !== 'charging')) return;
    const f = st.player;
    const key = `${f.angleDeg.toFixed(1)}|${f.power.toFixed(0)}|${st.wind}|${f.x.toFixed(1)}|${f.y.toFixed(1)}`;
    if (!this.guideCache || this.guideCache.key !== key) {
      const from = muzzlePoint({ x: f.x, y: f.y }, 1, f.angleDeg, this.cfg);
      const sim = simulateShot(
        {
          x: from.x,
          y: from.y,
          angleDeg: f.angleDeg,
          power: Math.max(f.power, 12),
          facing: 1,
          wind: st.wind,
        },
        match.terrain,
        this.cfg,
      );
      // 只画前 0.6 秒左右的短程提示：给出方向与力度感，但不替玩家算完整弹道。
      const points = sim.path.filter((_, i) => i > 2 && i % 4 === 0).slice(0, 10);
      this.guideCache = { key, points };
    }
    const ctx = this.ctx;
    ctx.save();
    for (let i = 0; i < this.guideCache.points.length; i++) {
      const p = this.guideCache.points[i];
      const t = 1 - i / this.guideCache.points.length;
      ctx.globalAlpha = 0.15 + t * 0.4;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(p.x, p.y, 2.2 + t * 1.1, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private drawFighter(
    f: FighterState,
    x: number,
    y: number,
    active: boolean,
    match: Match,
  ): void {
    const ctx = this.ctx;
    const palette = TEAM[f.side];
    const groundY = heightAt(match.terrain, x);
    const def = getCharacter(f.side === 'player' ? match.state.playerChar : match.state.aiChar);
    // 物理刚体高度随角色不同，脚底 = 中心 + 半高
    const bodyH = match.world.fighterSize(f.side).height;
    const feetY = y + bodyH / 2;
    const bob = active ? Math.sin(this.time / 520) * 1.4 : 0;

    // 阴影
    if (this.cfg.effects.shadow) {
      ctx.save();
      ctx.globalAlpha = 0.24;
      ctx.fillStyle = '#12202f';
      ctx.beginPath();
      ctx.ellipse(x, groundY + 3, 24, 7, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    drawCharacter(ctx, def, x, feetY, {
      scale: 0.66,
      facing: f.facing,
      angleDeg: f.angleDeg,
      bob,
    });

    // 立绘本身没有炮管，用一支短箭头补上瞄准方向
    if (def.sprite) {
      const rad = degToRad(f.angleDeg);
      const h = characterHeight(def) * 0.66;
      const bx = x + f.facing * 12;
      const by = feetY - h * 0.42;
      const len = 30 + Math.min(16, f.power * 0.16);
      const ex = bx + Math.cos(rad) * len * f.facing;
      const ey = by - Math.sin(rad) * len;
      const head = Math.atan2(ey - by, ex - bx);

      ctx.save();
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(bx, by);
      ctx.lineTo(ex, ey);
      ctx.strokeStyle = 'rgba(12, 20, 34, 0.35)';
      ctx.lineWidth = 5;
      ctx.stroke();
      ctx.globalAlpha = active ? 0.9 : 0.5;
      ctx.strokeStyle = def.accent;
      ctx.lineWidth = 2.6;
      ctx.stroke();

      ctx.fillStyle = def.accent;
      ctx.beginPath();
      ctx.moveTo(ex + Math.cos(head) * 3, ey + Math.sin(head) * 3);
      ctx.lineTo(ex - Math.cos(head - 0.5) * 9, ey - Math.sin(head - 0.5) * 9);
      ctx.lineTo(ex - Math.cos(head + 0.5) * 9, ey - Math.sin(head + 0.5) * 9);
      ctx.closePath();
      ctx.fill();

      ctx.beginPath();
      ctx.arc(bx, by, 2.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 受击闪光
    if (f.hitFlash > 0) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = f.hitFlash * 0.5;
      ctx.fillStyle = '#ffffff';
      rr(ctx, x - 22, y - 44, 44, 70, 20);
      ctx.fill();
      ctx.restore();
    }

    // 血条：按角色的实际高度（立绘/角/马尾/发饰）抬高，避免压在头发上
    const topUnits = def.sprite ? characterHeight(def) : def.horns ? 124 : def.hair.length === 'ponytail' ? 118 : 112;
    const barW = 46;
    const barY = feetY - topUnits * 0.66 - 7;
    ctx.fillStyle = 'rgba(10, 18, 28, 0.62)';
    rr(ctx, x - barW / 2, barY, barW, 6, 3);
    ctx.fill();
    const hpRatio = clamp(f.hp / f.maxHp, 0, 1);
    ctx.fillStyle = hpRatio > 0.5 ? palette.main : hpRatio > 0.25 ? '#ffb347' : '#ff5f5f';
    if (hpRatio > 0) {
      rr(ctx, x - barW / 2 + 1, barY + 1, Math.max(3, (barW - 2) * hpRatio), 4, 2);
      ctx.fill();
    }

    // 当前回合指示
    if (active) {
      const chevron = Math.sin(this.time / 220) * 2.5;
      ctx.fillStyle = palette.main;
      ctx.beginPath();
      ctx.moveTo(x, barY - 7 + chevron);
      ctx.lineTo(x - 6, barY - 16 + chevron);
      ctx.lineTo(x + 6, barY - 16 + chevron);
      ctx.closePath();
      ctx.fill();
    }
  }

  private drawShell(
    shell: Vec2 | null,
    trail: Vec2[],
    def: { shell: string; trail: string },
  ): void {
    const ctx = this.ctx;
    if (trail.length > 1) {
      ctx.save();
      ctx.lineCap = 'round';
      for (let i = 1; i < trail.length; i++) {
        const t = i / trail.length;
        ctx.globalAlpha = t * 0.5;
        ctx.strokeStyle = def.trail;
        ctx.lineWidth = 1 + t * 5;
        ctx.beginPath();
        ctx.moveTo(trail[i - 1].x, trail[i - 1].y);
        ctx.lineTo(trail[i].x, trail[i].y);
        ctx.stroke();
      }
      ctx.restore();
    }
    if (!shell) return;
    const g = ctx.createRadialGradient(shell.x - 2, shell.y - 3, 1, shell.x, shell.y, 14);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(0.45, def.shell);
    g.addColorStop(1, def.trail);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(shell.x, shell.y, 13, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(shell.x, shell.y, 6.2, 0, Math.PI * 2);
    ctx.fill();
  }

  private drawFloats(dtMs: number): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.textAlign = 'center';
    ctx.font = `700 20px ${FONT_STACK}`;
    for (let i = this.floats.length - 1; i >= 0; i--) {
      const f = this.floats[i];
      f.life -= dtMs / 1000;
      if (f.life <= 0) {
        this.floats.splice(i, 1);
        continue;
      }
      const t = f.life / f.max;
      f.y -= (dtMs / 1000) * 46;
      ctx.globalAlpha = t;
      ctx.lineWidth = 4;
      ctx.strokeStyle = 'rgba(10, 16, 24, 0.6)';
      ctx.strokeText(f.text, f.x, f.y);
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, f.x, f.y);
    }
    ctx.restore();
  }
}
