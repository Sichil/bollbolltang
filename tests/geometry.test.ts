import { describe, expect, it } from 'vitest';
import { CONFIG } from '../src/game/config';
import { fighterBounds, getMap, AIR_WALL_GAP } from '../src/game/maps';
import { Match } from '../src/game/match';
import { ObstacleField, outline, ringRadius, type Obstacle } from '../src/physics/obstacles';
import { VOID_Y, generateTerrain, heightAt, isVoidX, solidRuns, slopeAt } from '../src/physics/terrain';

const STEP = CONFIG.physics.stepMs;
const GEO = getMap('geometry');

function stepFor(match: Match, ms: number): void {
  const n = Math.ceil(ms / STEP);
  for (let i = 0; i < n; i++) match.update(STEP);
}

describe('几何空间地形', () => {
  it('中间是虚空，两侧各一块可站立的平台', () => {
    for (const seed of [1, 42, 777, 20240608]) {
      const t = generateTerrain(seed, { map: GEO });
      expect(t.voidRange).not.toBeNull();
      const range = t.voidRange!;

      // 虚空里没有地面
      const midX = (GEO.center!.left + GEO.center!.right) / 2;
      expect(heightAt(t, midX)).toBe(VOID_Y);
      expect(isVoidX(t, midX)).toBe(true);

      // 两侧都是正常高度、可以站人
      for (const x of CONFIG.fighter.spawnX) {
        expect(isVoidX(t, x)).toBe(false);
        const y = heightAt(t, x);
        expect(y).toBeGreaterThanOrEqual(CONFIG.terrain.minY - 0.5);
        expect(y).toBeLessThanOrEqual(CONFIG.terrain.maxY + 0.5);
        expect(Math.abs(slopeAt(t, x))).toBeLessThan(0.18);
      }

      // 连续地面正好两段，中间被虚空切开
      const runs = solidRuns(t);
      expect(runs).toHaveLength(2);
      expect(runs[0].to).toBe(range.from - 1);
      expect(runs[1].from).toBe(range.to + 1);
    }
  });

  it('草原图没有虚空', () => {
    const t = generateTerrain(9);
    expect(t.voidRange).toBeNull();
    expect(solidRuns(t)).toHaveLength(1);
  });

  it('空气墙把角色活动范围压到墙内侧', () => {
    const b = fighterBounds(GEO);
    expect(b.player.max).toBeLessThan(GEO.center!.left);
    expect(b.ai.min).toBeGreaterThan(GEO.center!.right);
    expect(b.player.max).toBeCloseTo(GEO.center!.left - AIR_WALL_GAP, 5);
    expect(b.ai.min).toBeCloseTo(GEO.center!.right + AIR_WALL_GAP, 5);

    // 没有空气墙的地图保持原始范围
    const flat = fighterBounds(getMap('meadow'));
    expect(flat.player.max).toBe(CONFIG.fighter.maxX);
    expect(flat.ai.min).toBe(CONFIG.fighter.minX);
  });
});

describe('中部几何障碍物', () => {
  const cfg = CONFIG.obstacles;

  function freshField(seed = 4321): ObstacleField {
    return new ObstacleField(cfg, { left: GEO.center!.left, right: GEO.center!.right }, seed);
  }

  function circleAt(field: ObstacleField, cx: number, cy: number, radius: number): Obstacle {
    const o: Obstacle = {
      id: 999,
      kind: 'circle',
      sides: 0,
      cx,
      cy,
      radius,
      thickness: cfg.thickness,
      rotation: 0,
      spin: 0,
      ageMs: cfg.growMs,
      lifeMs: cfg.growMs + cfg.holdMs + cfg.shrinkMs,
      scale: 1,
      opacity: 1,
      growMs: cfg.growMs,
      holdMs: cfg.holdMs,
      shrinkMs: cfg.shrinkMs,
    };
    field.list.push(o);
    return o;
  }

  it('战斗开始后会在中部生成，且落在虚空范围内', () => {
    const field = freshField();
    expect(field.list).toHaveLength(0);
    field.update(cfg.firstDelayMs + 20);
    expect(field.list.length).toBeGreaterThan(0);

    for (const o of field.list) {
      expect(o.cx).toBeGreaterThanOrEqual(GEO.center!.left + cfg.edgePadX - 0.001);
      expect(o.cx).toBeLessThanOrEqual(GEO.center!.right - cfg.edgePadX + 0.001);
      expect(o.cy).toBeGreaterThanOrEqual(cfg.spawnTop - 0.001);
      expect(o.cy).toBeLessThanOrEqual(cfg.spawnBottom + 0.001);
      expect(o.radius).toBeGreaterThanOrEqual(cfg.minRadius);
      expect(o.radius).toBeLessThanOrEqual(cfg.maxRadius);
      expect(o.sides === 0 || o.sides >= 3).toBe(true);
    }
  });

  it('先放大、再缩小、最后消失', () => {
    const field = freshField(88);
    field.update(cfg.firstDelayMs + 20);
    const o = field.list[0];
    expect(o).toBeDefined();
    const id = o.id;

    // 放大阶段：从 0 长到满尺寸（缓动带轻微过冲，末段会略微回落）
    const samples: number[] = [];
    for (let t = 0; t < cfg.growMs; t += 40) {
      field.update(40);
      samples.push(o.scale);
    }
    expect(samples[0]).toBeLessThan(0.7);
    expect(Math.max(...samples)).toBeGreaterThan(0.95);
    expect(o.scale).toBeGreaterThan(0.95);
    expect(o.scale).toBeLessThanOrEqual(1.13);

    // 停留阶段：保持满尺寸
    const holdEnd = Math.max(0, cfg.growMs + cfg.holdMs - (o.ageMs));
    for (let t = 0; t < holdEnd - 40; t += 40) field.update(40);
    expect(o.scale).toBeCloseTo(1, 1);

    // 收缩阶段：变小并淡出
    field.update(cfg.shrinkMs * 0.6);
    expect(o.scale).toBeLessThan(0.9);

    // 生命结束后移除
    field.update(o.lifeMs);
    expect(field.list.find((x) => x.id === id)).toBeUndefined();
  });

  it('圆环是空心的：中间能穿过，描边才挡', () => {
    const field = freshField(2);
    const o = circleAt(field, 800, 420, 60);

    // 正中心：不碰撞
    expect(field.probe(800, 420, 9)).toBeNull();
    // 环内圈里侧贴近边界但仍不碰
    expect(field.probe(800, 420 + ringRadius(o) - 30, 9)).toBeNull();

    // 描边上：碰撞，法线朝外
    const hit = field.probe(800 + ringRadius(o) + 6, 420, 9);
    expect(hit).not.toBeNull();
    expect(hit!.nx).toBeGreaterThan(0.9);
    expect(Math.abs(hit!.ny)).toBeLessThan(0.2);
    // 被推回到环外侧
    expect(hit!.x).toBeGreaterThan(800 + ringRadius(o) + 6);
  });

  it('多边形环同样空心，法线随形状走', () => {
    const field = freshField(3);
    const o: Obstacle = {
      id: 1000,
      kind: 'square',
      sides: 4,
      cx: 800,
      cy: 420,
      radius: 70,
      thickness: cfg.thickness,
      rotation: 0,
      spin: 0,
      ageMs: cfg.growMs,
      lifeMs: cfg.growMs + cfg.holdMs + cfg.shrinkMs,
      scale: 1,
      opacity: 1,
      growMs: cfg.growMs,
      holdMs: cfg.holdMs,
      shrinkMs: cfg.shrinkMs,
    };
    field.list.push(o);
    expect(outline(o)).toHaveLength(4);
    expect(field.probe(800, 420, 9)).toBeNull(); // 中心

    // 右边那条边的中点：法线朝 +x
    const rightEdge = outline(o).reduce((a, b) => (b.x > a.x ? b : a));
    const hit = field.probe(rightEdge.x + 2, rightEdge.y, 9);
    expect(hit).not.toBeNull();
    expect(hit!.nx).toBeGreaterThan(0.8);
  });

  it('同种子的出现节奏完全一致', () => {
    const a = freshField(555);
    const b = freshField(555);
    for (let i = 0; i < 400; i++) {
      a.update(STEP);
      b.update(STEP);
    }
    const snap = (f: ObstacleField): Array<[number, number, number]> =>
      f.list.map((o) => [Math.round(o.cx), Math.round(o.cy), Math.round(o.radius)]);
    expect(snap(a)).toEqual(snap(b));
  });
});

describe('几何空间对局', () => {
  it('角色被空气墙拦住，进不了虚空也不会掉下去', () => {
    const m = new Match({ seed: 63, mapId: 'geometry' });
    m.start('normal', 63, undefined, 'geometry');
    expect(m.map.id).toBe('geometry');

    const bounds = fighterBounds(m.map, CONFIG);
    m.setMove(1);
    stepFor(m, 4000);
    m.setMove(0);
    stepFor(m, 500);

    const x = m.state.player.x;
    expect(x).toBeLessThanOrEqual(bounds.player.max + 1);
    expect(x).toBeGreaterThan(bounds.player.max - 70); // 确实一路走到了墙前

    const ground = heightAt(m.terrain, x);
    expect(isVoidX(m.terrain, x)).toBe(false);
    const feet = m.state.player.y + m.world.fighterSize('player').height / 2;
    expect(Math.abs(feet - ground)).toBeLessThan(14);
  });

  it('炮弹能穿过空气墙打到对面', () => {
    const m = new Match({ seed: 2024, mapId: 'geometry' });
    m.start('normal', 2024, undefined, 'geometry');
    m.setAngle(52);
    m.fire('player', 52, 92);
    expect(m.state.phase).toBe('flying');

    let maxX = 0;
    for (let i = 0; i < 600; i++) {
      m.update(STEP);
      const p = m.world.shellPos;
      if (p) maxX = Math.max(maxX, p.x);
      if (m.state.phase !== 'flying') break;
    }
    expect(maxX).toBeGreaterThan(GEO.center!.left + 60);
  });

  it('对局过程中中部会冒出障碍物，草原图没有', () => {
    const geo = new Match({ seed: 11, mapId: 'geometry' });
    geo.start('normal', 11, undefined, 'geometry');
    expect(geo.world.obstacles).not.toBeNull();
    stepFor(geo, 1600);
    expect(geo.world.obstacles!.list.length).toBeGreaterThan(0);

    const meadow = new Match({ seed: 11, mapId: 'meadow' });
    meadow.start('normal', 11, undefined, 'meadow');
    expect(meadow.world.obstacles).toBeNull();
  });

  it('贴着空气墙不会卡死：不白扣移动预算，还能走回来', () => {
    const m = new Match({ seed: 63, mapId: 'geometry' });
    m.start('normal', 63, undefined, 'geometry');
    const bounds = fighterBounds(m.map, CONFIG);

    m.setMove(1);
    stepFor(m, 1200);
    const atWall = m.state.player.x;
    expect(atWall).toBeCloseTo(bounds.player.max, 0);
    const budget = m.state.moveLeftMs;
    expect(budget).toBeGreaterThan(500);

    // 继续顶着墙：位置不动，预算也不能掉（以前会被墙吃光，然后整回合都动不了）
    stepFor(m, 1500);
    expect(m.state.player.x).toBeCloseTo(atWall, 1);
    expect(m.state.moveLeftMs).toBeCloseTo(budget, 0);

    // 回头能走
    m.setMove(-1);
    stepFor(m, 500);
    m.setMove(0);
    expect(m.state.player.x).toBeLessThan(atWall - 80);
  });

  it('不在墙边时正常移动不会误触发撞墙', () => {
    const m = new Match({ seed: 63, mapId: 'geometry' });
    m.start('normal', 63, undefined, 'geometry');
    let blocked = 0;
    m.on((e) => {
      if (e.type === 'blocked') blocked += 1;
    });

    const startX = m.state.player.x;
    const budget0 = m.state.moveLeftMs;

    // 场地中间往左走：不该有任何撞墙反馈，预算要正常扣
    m.setMove(-1);
    stepFor(m, 800);
    m.setMove(0);

    expect(m.state.player.x).toBeLessThan(startX - 60);
    expect(blocked).toBe(0);
    expect(m.state.moveLeftMs).toBeLessThan(budget0 - 700);

    // 往右走同理（此时离右边界还很远）
    const budget1 = m.state.moveLeftMs;
    m.setMove(1);
    stepFor(m, 500);
    m.setMove(0);
    expect(blocked).toBe(0);
    expect(m.state.moveLeftMs).toBeLessThan(budget1 - 400);
  });

  it('重开保持地图不变', () => {
    const m = new Match({ seed: 12, mapId: 'geometry' });
    m.start('normal', 12, undefined, 'geometry');
    m.restart();
    expect(m.state.mapId).toBe('geometry');
    expect(m.state.phase).toBe('aiming');
    expect(m.world.obstacles).not.toBeNull();
  });

  it('炮弹撞到空心环的描边会反弹', () => {
    const m = new Match({ seed: 31, mapId: 'geometry' });
    m.start('normal', 31, undefined, 'geometry');
    let bumps = 0;
    m.on((e) => {
      if (e.type === 'bump' && e.kind === 'obstacle') bumps += 1;
    });
    m.setAngle(45);
    m.fire('player', 45, 72);
    for (let i = 0; i < 24; i++) m.update(STEP);
    const p = m.world.shellPos;
    expect(p).not.toBeNull();

    // 在弹道正前方摆一个环：炮弹从环外进入描边
    const cfgObs = CONFIG.obstacles;
    m.world.obstacles!.list.push({
      id: 7001,
      kind: 'circle',
      sides: 0,
      cx: p!.x + 140,
      cy: p!.y,
      radius: 120,
      thickness: cfgObs.thickness,
      rotation: 0,
      spin: 0,
      ageMs: cfgObs.growMs,
      lifeMs: cfgObs.growMs + cfgObs.holdMs + cfgObs.shrinkMs,
      scale: 1,
      opacity: 1,
      growMs: cfgObs.growMs,
      holdMs: cfgObs.holdMs,
      shrinkMs: cfgObs.shrinkMs,
    });

    let hit = false;
    for (let i = 0; i < 40 && !hit; i++) {
      m.update(STEP);
      hit = bumps > 0;
    }
    expect(hit).toBe(true);
  });
});
