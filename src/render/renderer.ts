import { muzzlePoint, simulateShot } from '../game/ballistics';
import { getCharacter } from '../game/characters';
import { CONFIG, type GameConfig } from '../game/config';
import type { MapDef } from '../game/maps';
import { clamp, degToRad } from '../game/math';
import type { Match } from '../game/match';
import type { FighterState, MatchEvent, Vec2 } from '../game/types';
import { outline, ringRadius, type Obstacle } from '../physics/obstacles';
import { heightAt, isVoidX, solidRuns, type TerrainModel } from '../physics/terrain';
import { Camera } from './camera';
import { characterHeight, drawCharacter } from './chibi';
import { Particles } from './particles';
import { CLOUD, FONT_STACK, GROUND, HILL_FAR, HILL_NEAR, SCIFI, SKY, TEAM } from './theme';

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

interface TerrainPaths {
  from: number;
  to: number;
  soil: Path2D;
  cap: Path2D;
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
  private scifi = false;
  /** 撞墙高亮剩余强度（0-1）。 */
  private wallFlash = 0;
  private dpr = 1;
  private dprCap = 2;
  private terrainCache: { model: TerrainModel; version: number; runs: TerrainPaths[] } | null = null;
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
        const obstacle = e.kind === 'obstacle';
        const color = obstacle || this.scifi ? 'rgba(150, 240, 255, 0.9)' : 'rgba(214,190,150,0.8)';
        this.particles.burst(e.x, e.y, Math.round(4 + k * 6), { color, size: 3, gravity: 320, life: 0.34 }, 150 * k);
        if (obstacle) {
          this.particles.spawn(e.x, e.y, 0, 0, {
            color: 'rgba(126, 240, 255, 0.55)',
            size: 18,
            ring: true,
            gravity: 0,
            life: 0.32,
          });
        }
        if (e.impact > 500) this.camera.shake(obstacle ? 3.5 : 2.5, 140);
        break;
      }
      case 'blocked': {
        // 撞到空气墙 / 地图边界：给一次冷色火花 + 墙面闪一下，明确"是墙挡住的"
        const color = this.scifi ? 'rgba(126, 240, 255, 0.85)' : 'rgba(255, 255, 255, 0.75)';
        this.particles.burst(e.x, e.y, 6, { color, size: 2.6, gravity: 40, life: 0.3 }, 110);
        this.particles.spawn(e.x, e.y, 0, 0, { color, size: 13, ring: true, gravity: 0, life: 0.28 });
        this.wallFlash = 1;
        break;
      }
      case 'settle':
        if (this.scifi) {
          this.particles.burst(e.x, e.y, 6, { color: 'rgba(126, 232, 255, 0.55)', size: 3, gravity: -30, life: 0.45 }, 70);
          this.particles.spawn(e.x, e.y, 0, 0, {
            color: 'rgba(126, 232, 255, 0.45)',
            size: 14,
            ring: true,
            gravity: 0,
            life: 0.36,
          });
        } else {
          this.particles.burst(e.x, e.y, 5, { color: 'rgba(210,190,160,0.55)', size: 3, gravity: 200, life: 0.4 }, 90);
        }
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
    this.wallFlash = Math.max(0, this.wallFlash - dtMs / 420);
    const ctx = this.ctx;
    const data = match.world.renderData(alpha);
    const state = match.state;
    const map = match.map;
    const scifi = map.theme === 'scifi';
    this.scifi = scifi;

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
    if (scifi) this.drawVoidSky();
    else this.drawSky();

    this.camera.apply(ctx, this.dpr);
    if (scifi) {
      this.drawStars();
      this.drawSilhouettes();
    } else {
      this.drawClouds(match);
      this.drawHills();
    }
    this.drawTerrain(match.terrain, scifi);
    if (scifi) {
      this.drawVoid(map);
      this.drawAirWalls(map);
    }
    this.drawDecals(scifi);
    this.drawWindStreaks(match.state.wind, scifi);
    this.drawObstacles(match);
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

  // ------------------------------------------------------------- 天空 / 背景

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

  /** 几何空间：近黑底 + 底部冷色辉光。 */
  private drawVoidSky(): void {
    const ctx = this.ctx;
    const w = this.canvas.width;
    const h = this.canvas.height;
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, SCIFI.skyTop);
    g.addColorStop(0.55, SCIFI.skyMid);
    g.addColorStop(1, SCIFI.skyLow);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    const haze = ctx.createRadialGradient(w * 0.5, h * 0.94, 0, w * 0.5, h * 0.94, h * 0.92);
    haze.addColorStop(0, SCIFI.haze);
    haze.addColorStop(0.55, 'rgba(28, 88, 148, 0.06)');
    haze.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = haze;
    ctx.fillRect(0, 0, w, h);
  }

  private drawStars(): void {
    const ctx = this.ctx;
    const { width, height } = this.cfg.world;
    ctx.save();
    for (let i = 0; i < 90; i++) {
      const x = noise(i * 1.7 + 0.3) * (width + 400) - 200;
      const y = noise(i * 3.3 + 5.7) * (height * 0.72);
      const twinkle = 0.45 + 0.55 * Math.abs(Math.sin(this.time / 1400 + i * 0.9));
      const size = 0.8 + noise(i * 5.1) * 1.7;
      ctx.globalAlpha = twinkle * (0.35 + noise(i * 2.2) * 0.65);
      ctx.fillStyle = SCIFI.star;
      ctx.beginPath();
      ctx.arc(x, y, size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private drawSilhouettes(): void {
    const ctx = this.ctx;
    const width = this.cfg.world.width;
    const layers: Array<{ base: number; amp: number; freq: number; phase: number; fill: string }> = [
      { base: 470, amp: 120, freq: 0.0021, phase: 1.2, fill: SCIFI.silhouetteFar },
      { base: 545, amp: 74, freq: 0.0038, phase: 4.1, fill: SCIFI.silhouetteNear },
    ];
    ctx.save();
    for (const l of layers) {
      const pts: Vec2[] = [];
      for (let x = -600; x <= width + 600; x += 96) {
        const ridge =
          Math.abs(Math.sin(x * l.freq + l.phase)) * l.amp + Math.sin(x * l.freq * 2.7) * l.amp * 0.18;
        pts.push({ x, y: l.base - ridge });
      }
      ctx.beginPath();
      ctx.moveTo(pts[0].x, 1300);
      for (const p of pts) ctx.lineTo(p.x, p.y);
      ctx.lineTo(pts[pts.length - 1].x, 1300);
      ctx.closePath();
      ctx.fillStyle = l.fill;
      ctx.fill();

      // 棱线发光：只描顶边，让远山看起来像发光电路板
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (const p of pts) ctx.lineTo(p.x, p.y);
      ctx.strokeStyle = SCIFI.silhouetteEdge;
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
    ctx.restore();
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

  // ------------------------------------------------------------- 地形

  private buildTerrainPaths(model: TerrainModel): TerrainPaths[] {
    const { heights, spacing, sampleCount, width } = model;
    return solidRuns(model).map(({ from, to }) => {
      const x0 = from === 0 ? -600 : from * spacing;
      const x1 = to === sampleCount - 1 ? width + 600 : to * spacing;

      const soil = new Path2D();
      soil.moveTo(x0, heights[from]);
      for (let i = from; i <= to; i++) soil.lineTo(i * spacing, heights[i]);
      soil.lineTo(x1, heights[to]);
      soil.lineTo(x1, 1500);
      soil.lineTo(x0, 1500);
      soil.closePath();

      const cap = new Path2D();
      cap.moveTo(x0, heights[from]);
      for (let i = from; i <= to; i++) cap.lineTo(i * spacing, heights[i]);
      cap.lineTo(x1, heights[to]);
      cap.lineTo(x1, heights[to] + 26);
      for (let i = to; i >= from; i--) cap.lineTo(i * spacing, heights[i] + 26);
      cap.lineTo(x0, heights[from] + 26);
      cap.closePath();

      return { from, to, soil, cap };
    });
  }

  private ensureTerrainPaths(model: TerrainModel): TerrainPaths[] {
    if (!this.terrainCache || this.terrainCache.model !== model || this.terrainCache.version !== model.version) {
      this.terrainCache = { model, version: model.version, runs: this.buildTerrainPaths(model) };
    }
    return this.terrainCache.runs;
  }

  private drawTerrain(model: TerrainModel, scifi: boolean): void {
    const ctx = this.ctx;
    const runs = this.ensureTerrainPaths(model);

    if (scifi) {
      // 平台：近黑金属板 + 冷色边缘发光
      const g = ctx.createLinearGradient(0, 520, 0, 940);
      g.addColorStop(0, SCIFI.plateTop);
      g.addColorStop(0.22, SCIFI.plateMid);
      g.addColorStop(1, SCIFI.plateBottom);
      for (const run of runs) {
        ctx.fillStyle = g;
        ctx.fill(run.soil);
      }

      // 台面亮带：让平台看起来是块实心板，而不是一条浮线
      for (const run of runs) {
        ctx.save();
        ctx.clip(run.cap);
        ctx.fillStyle = 'rgba(104, 198, 255, 0.2)';
        ctx.fillRect(-600, 0, this.cfg.world.width + 1200, 1500);
        ctx.restore();
      }
      ctx.save();
      ctx.strokeStyle = 'rgba(126, 232, 255, 0.22)';
      ctx.lineWidth = 1.5;
      for (const run of runs) {
        ctx.beginPath();
        for (let i = run.from; i <= run.to; i++) {
          const x = i * model.spacing;
          const y = model.heights[i] + 26;
          if (i === run.from) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
      ctx.restore();

      // 板面刻线
      ctx.save();
      for (const run of runs) {
        ctx.save();
        ctx.clip(run.soil);
        ctx.strokeStyle = SCIFI.plateLine;
        ctx.lineWidth = 1;
        for (let y = 700; y < 1240; y += 26) {
          ctx.beginPath();
          ctx.moveTo(-600, y);
          ctx.lineTo(this.cfg.world.width + 600, y);
          ctx.stroke();
        }
        for (let x = -600; x < this.cfg.world.width + 600; x += 64) {
          ctx.beginPath();
          ctx.moveTo(x, 620);
          ctx.lineTo(x, 1240);
          ctx.stroke();
        }
        ctx.restore();
      }
      ctx.restore();

      // 顶面霓虹边
      this.strokeSurface(model, SCIFI.rimSoft, 7, 14);
      this.strokeSurface(model, SCIFI.rim, 2.4, 0);
      this.drawPlateTicks(model);
      return;
    }

    const g = ctx.createLinearGradient(0, 520, 0, 1100);
    g.addColorStop(0, GROUND.soilTop);
    g.addColorStop(0.35, GROUND.soilMid);
    g.addColorStop(1, GROUND.soilBottom);
    for (const run of runs) {
      ctx.fillStyle = g;
      ctx.fill(run.soil);
    }

    // 草皮：只覆盖地表以下 24px 的带状区域
    ctx.save();
    const rg = ctx.createLinearGradient(0, 480, 0, 860);
    rg.addColorStop(0, GROUND.grassTop);
    rg.addColorStop(1, GROUND.grassBottom);
    ctx.fillStyle = rg;
    for (const run of runs) {
      ctx.save();
      ctx.clip(run.cap);
      ctx.fillRect(-600, 400, this.cfg.world.width + 1200, 560);
      ctx.restore();
    }
    ctx.restore();

    // 地表高光线
    this.strokeSurface(model, 'rgba(255,255,255,0.22)', 2, 0);

    // 土层石子
    for (let i = 0; i < 120; i++) {
      const x = noise(i * 3.1 + 7) * this.cfg.world.width;
      if (isVoidX(model, x)) continue;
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
      if (isVoidX(model, x)) continue;
      const y = heightAt(model, x);
      const h = 6 + noise(i * 4.3) * 8;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo(x + 2, y - h * 0.6, x + 4, y - h);
      ctx.stroke();
    }
  }

  /** 沿地表线描一条（可带发光的）线，虚空段自然断开。 */
  private strokeSurface(model: TerrainModel, color: string, width: number, glow: number): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.lineJoin = 'round';
    if (glow > 0) {
      ctx.shadowColor = SCIFI.rim;
      ctx.shadowBlur = glow;
    }
    for (const run of solidRuns(model)) {
      ctx.beginPath();
      for (let i = run.from; i <= run.to; i++) {
        const x = i * model.spacing;
        const y = model.heights[i];
        if (i === run.from) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  /** 几何空间的板面：贴地的细刻线与发光节点。 */
  private drawPlateTicks(model: TerrainModel): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.strokeStyle = SCIFI.rimSoft;
    ctx.lineWidth = 1.6;
    for (let i = 0; i < 70; i++) {
      const x = noise(i * 2.4 + 9) * this.cfg.world.width;
      if (isVoidX(model, x)) continue;
      const y = heightAt(model, x);
      const h = 5 + noise(i * 3.7) * 9;
      ctx.globalAlpha = 0.35 + noise(i * 1.3) * 0.4;
      ctx.beginPath();
      ctx.moveTo(x, y - 1);
      ctx.lineTo(x, y - h);
      ctx.stroke();
    }
    ctx.restore();
  }

  // ------------------------------------------------------------- 虚空 / 空气墙

  private drawVoid(map: MapDef): void {
    const center = map.center;
    if (!center) return;
    const ctx = this.ctx;
    const { left, right } = center;
    const top = 520;

    const g = ctx.createLinearGradient(0, top, 0, 1360);
    g.addColorStop(0, SCIFI.voidTop);
    g.addColorStop(0.28, SCIFI.voidMid);
    g.addColorStop(1, SCIFI.voidBottom);
    ctx.fillStyle = g;
    ctx.fillRect(left - 2, top, right - left + 4, 1360 - top);

    // 深渊网格：越往下越稀，制造纵深
    ctx.save();
    ctx.beginPath();
    ctx.rect(left, top, right - left, 1360 - top);
    ctx.clip();
    ctx.strokeStyle = SCIFI.grid;
    ctx.lineWidth = 1;
    for (let i = 0; i < 9; i++) {
      const y = 700 + i * i * 7;
      if (y > 1360) break;
      ctx.globalAlpha = 1 - i / 10;
      ctx.beginPath();
      ctx.moveTo(left, y);
      ctx.lineTo(right, y);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    for (let x = left; x <= right; x += 54) {
      ctx.beginPath();
      ctx.moveTo(x, top);
      ctx.lineTo(x, 1360);
      ctx.stroke();
    }
    ctx.restore();

    // 两侧断崖的冷光渗漏
    for (const x of [left, right]) {
      const flare = ctx.createLinearGradient(x - 60, 0, x + 60, 0);
      flare.addColorStop(0, 'rgba(60, 170, 255, 0)');
      flare.addColorStop(0.5, 'rgba(70, 190, 255, 0.14)');
      flare.addColorStop(1, 'rgba(60, 170, 255, 0)');
      ctx.fillStyle = flare;
      ctx.fillRect(x - 60, 620, 120, 420);
    }
  }

  private drawAirWalls(map: MapDef): void {
    const center = map.center;
    if (!center) return;
    const ctx = this.ctx;
    const flash = this.wallFlash;
    ctx.save();
    for (const x of [center.left, center.right]) {
      const g = ctx.createLinearGradient(x - 26, 0, x + 26, 0);
      g.addColorStop(0, 'rgba(48, 140, 220, 0)');
      g.addColorStop(0.5, flash > 0 ? `rgba(126, 240, 255, ${0.1 + flash * 0.22})` : SCIFI.wallFill);
      g.addColorStop(1, 'rgba(48, 140, 220, 0)');
      ctx.fillStyle = g;
      ctx.fillRect(x - 26, -200, 52, 1400);

      // 向上的能量流
      ctx.save();
      ctx.strokeStyle = flash > 0 ? 'rgba(200, 250, 255, 0.9)' : SCIFI.wall;
      ctx.lineWidth = 2 + flash * 2;
      ctx.setLineDash([16, 26]);
      ctx.lineDashOffset = (this.time / 22) % 42;
      ctx.beginPath();
      ctx.moveTo(x, -200);
      ctx.lineTo(x, 1200);
      ctx.stroke();
      ctx.restore();

      // 顶端提示：两条短横线，像门的封条
      ctx.strokeStyle = SCIFI.rim;
      ctx.lineWidth = 2;
      ctx.globalAlpha = 0.5;
      for (const y of [300, 322]) {
        ctx.beginPath();
        ctx.moveTo(x - 12, y);
        ctx.lineTo(x + 12, y);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }
    ctx.restore();
  }

  // ------------------------------------------------------------- 障碍物

  private drawObstacles(match: Match): void {
    const field = match.world.obstacles;
    if (!field || field.list.length === 0) return;
    const ctx = this.ctx;

    for (const o of field.list) {
      this.traceObstacle(o, 0);
      ctx.save();
      ctx.globalAlpha = o.opacity;

      // 外发光
      ctx.strokeStyle = SCIFI.obstacle;
      ctx.lineJoin = 'round';
      ctx.shadowColor = 'rgba(126, 240, 255, 0.85)';
      ctx.shadowBlur = 18;
      ctx.lineWidth = o.thickness + 7;
      ctx.globalAlpha = o.opacity * 0.22;
      ctx.stroke();

      // 描边（厚度与碰撞带一致）
      ctx.globalAlpha = o.opacity * 0.9;
      ctx.shadowBlur = 10;
      ctx.lineWidth = o.thickness;
      ctx.stroke();

      // 内侧高光
      ctx.shadowBlur = 0;
      ctx.globalAlpha = o.opacity;
      ctx.strokeStyle = SCIFI.obstacleHot;
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.restore();

      // 出现时的冲击环
      if (o.ageMs < o.growMs) {
        const t = o.ageMs / o.growMs;
        ctx.save();
        ctx.globalAlpha = (1 - t) * 0.32;
        ctx.strokeStyle = SCIFI.obstacle;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(o.cx, o.cy, ringRadius(o) + 18 * (1 - t) + 4, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    }
  }

  private traceObstacle(o: Obstacle, inset: number): void {
    const ctx = this.ctx;
    const pts = outline(o);
    ctx.beginPath();
    if (pts.length === 0) {
      ctx.arc(o.cx, o.cy, Math.max(0.5, ringRadius(o) + inset), 0, Math.PI * 2);
      return;
    }
    pts.forEach((p, i) => {
      if (i === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    });
    ctx.closePath();
  }

  // ------------------------------------------------------------- 地面装饰

  private drawDecals(scifi: boolean): void {
    const ctx = this.ctx;
    for (const d of this.decals) {
      const g = ctx.createRadialGradient(d.x, d.y, 0, d.x, d.y, d.r);
      if (scifi) {
        g.addColorStop(0, 'rgba(12, 26, 44, 0.7)');
        g.addColorStop(1, 'rgba(12, 26, 44, 0)');
      } else {
        g.addColorStop(0, 'rgba(40, 24, 12, 0.55)');
        g.addColorStop(1, 'rgba(40, 24, 12, 0)');
      }
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(d.x, d.y, d.r * 1.4, d.r * 0.6, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private drawWindStreaks(wind: number, scifi: boolean): void {
    if (Math.abs(wind) < 25) return;
    const ctx = this.ctx;
    const dir = Math.sign(wind);
    const strength = Math.min(Math.abs(wind) / 130, 1);
    ctx.save();
    ctx.strokeStyle = scifi
      ? SCIFI.streak
      : `rgba(255,255,255,${0.22 + strength * 0.28})`;
    if (!scifi) ctx.globalAlpha = 1;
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
