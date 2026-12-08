import { CONFIG, type GameConfig, speedForPower } from './config';
import { clamp, degToRad } from './math';
import type { Vec2 } from './types';
import { heightAt, slopeAt, type TerrainModel } from '../physics/terrain';

export interface ShotInput {
  /** 炮口起点（世界坐标）。 */
  x: number;
  y: number;
  angleDeg: number;
  power: number;
  facing: 1 | -1;
  wind: number;
}

export interface SimResult {
  path: Vec2[];
  minDist: number;
  endX: number;
  endY: number;
  reason: 'terrain' | 'out' | 'timeout';
}

/** 与 World.launch 完全一致的炮口位置。 */
export function muzzlePoint(
  body: Vec2,
  facing: 1 | -1,
  angleDeg: number,
  cfg: GameConfig = CONFIG,
): Vec2 {
  const rad = degToRad(angleDeg);
  return {
    x: body.x + facing * Math.cos(rad) * cfg.launch.muzzleOffsetX,
    y: body.y - Math.sin(rad) * cfg.launch.muzzleOffsetX + cfg.launch.muzzleOffsetY,
  };
}

/**
 * 确定性试射：与真实物理同构的简化积分（重力 + 风 + 地形 + 反弹近似）。
 * AI 瞄准、界面短程弹道提示、单元测试都用这一份，保证"看起来会落哪"与"实际落哪"接近。
 */
export function simulateShot(
  input: ShotInput,
  terrain: TerrainModel,
  cfg: GameConfig = CONFIG,
  target?: Vec2,
): SimResult {
  const dt = 1 / 60;
  const r = cfg.physics.shellRadius;
  const rest = cfg.physics.shellRestitution;
  const speed = speedForPower(input.power, cfg);
  const rad = degToRad(input.angleDeg);

  let vx = Math.cos(rad) * speed * input.facing;
  let vy = -Math.sin(rad) * speed;
  let x = input.x;
  let y = input.y;
  let bounces = 0;
  let minDist = Infinity;
  const path: Vec2[] = [{ x, y }];

  for (let step = 0; step < 540; step++) {
    vy += cfg.physics.gravity * dt;
    vx += input.wind * dt;
    // 与 Matter 的 frictionAir 同步：每步速度乘一次衰减，预测才和实机一致。
    const drag = 1 - cfg.physics.shellFrictionAir;
    vx *= drag;
    vy *= drag;

    const s = Math.hypot(vx, vy);
    if (s > cfg.physics.maxShellSpeed) {
      vx = (vx / s) * cfg.physics.maxShellSpeed;
      vy = (vy / s) * cfg.physics.maxShellSpeed;
    }

    x += vx * dt;
    y += vy * dt;
    path.push({ x, y });

    if (target) {
      const d = Math.hypot(x - target.x, y - target.y);
      if (d < minDist) minDist = d;
    }

    if (x < -90 || x > cfg.world.width + 90 || y > cfg.world.height + 120) {
      return { path, minDist, endX: x, endY: y, reason: 'out' };
    }

    const ground = heightAt(terrain, x);
    if (y >= ground - r) {
      y = ground - r;
      const slope = slopeAt(terrain, x);
      const nl = Math.hypot(slope, 1);
      const nx = slope / nl;
      const ny = -1 / nl; // 朝上的法线
      const dot = vx * nx + vy * ny;
      if (dot < 0) {
        vx -= 2 * dot * nx * rest;
        vy -= 2 * dot * ny * rest;
        vx *= 0.78;
        vy *= 0.94;
      }
      bounces++;
      path.push({ x, y });
      if (bounces > cfg.physics.maxBounces) {
        return { path, minDist, endX: x, endY: y, reason: 'terrain' };
      }
      if (Math.hypot(vx, vy) < cfg.physics.restSpeed) {
        return { path, minDist, endX: x, endY: y, reason: 'terrain' };
      }
    }
  }

  return { path, minDist, endX: x, endY: y, reason: 'timeout' };
}

export interface SolveInput {
  self: Vec2;
  target: Vec2;
  facing: 1 | -1;
  wind: number;
  terrain: TerrainModel;
  cfg?: GameConfig;
  /** 角度网格步长（度）。 */
  grid?: number;
}

export interface SolveResult {
  angleDeg: number;
  power: number;
  distance: number;
}

/** 粗网格搜索最优（角度, 力度），不追求完美，只求"能打到附近"。 */
export function solveShot(input: SolveInput): SolveResult {
  const cfg = input.cfg ?? CONFIG;
  const grid = input.grid ?? 3;
  const minAngle = Math.max(12, cfg.launch.minAngle);
  const maxAngle = Math.min(82, cfg.launch.maxAngle);

  let best: SolveResult = {
    angleDeg: clamp(45, minAngle, maxAngle),
    power: cfg.launch.defaultPower,
    distance: Infinity,
  };

  for (let angle = minAngle; angle <= maxAngle + 0.001; angle += grid) {
    for (let power = 22; power <= 100; power += 5) {
      const origin = muzzlePoint(input.self, input.facing, angle, cfg);
      const res = simulateShot(
        { x: origin.x, y: origin.y, angleDeg: angle, power, facing: input.facing, wind: input.wind },
        input.terrain,
        cfg,
        input.target,
      );
      if (res.minDist < best.distance) {
        best = { angleDeg: angle, power, distance: res.minDist };
      }
    }
  }
  return best;
}
