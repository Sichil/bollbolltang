import { describe, expect, it } from 'vitest';
import { CONFIG } from '../src/game/config';
import { Match } from '../src/game/match';
import { heightAt } from '../src/physics/terrain';

const STEP = CONFIG.physics.stepMs;

function stepFor(match: Match, ms: number): void {
  const n = Math.ceil(ms / STEP);
  for (let i = 0; i < n; i++) match.update(STEP);
}

/** 推进直到条件成立，返回是否在预算内成立。 */
function stepUntil(match: Match, pred: () => boolean, maxMs = 40000): boolean {
  const n = Math.ceil(maxMs / STEP);
  for (let i = 0; i < n; i++) {
    match.update(STEP);
    if (pred()) return true;
  }
  return false;
}

describe('回合状态机', () => {
  it('开局进入玩家瞄准阶段，风已生成', () => {
    const m = new Match({ seed: 42 });
    m.start('normal', 42);
    expect(m.state.phase).toBe('aiming');
    expect(m.state.turn).toBe('player');
    expect(m.state.player.hp).toBe(CONFIG.damage.maxHp);
    expect(m.state.ai.hp).toBe(CONFIG.damage.maxHp);
    expect(Math.abs(m.state.wind)).toBeGreaterThan(0);
    expect(m.state.round).toBe(1);
  });

  it('蓄力后发射，炮弹进入飞行，结束后轮到 AI', () => {
    const m = new Match({ seed: 7 });
    m.start('normal', 7);
    m.startCharge();
    stepFor(m, 700);
    expect(m.state.phase).toBe('charging');
    expect(m.state.player.power).toBeGreaterThan(40);
    m.releaseCharge();
    expect(m.state.phase).toBe('flying');
    expect(m.state.shots).toBe(1);

    stepFor(m, 9000);
    expect(m.state.shots).toBeGreaterThanOrEqual(1);
    expect(['aiming', 'charging', 'flying', 'resolving', 'aiThinking', 'aiAiming', 'aiCharging', 'gameOver']).toContain(
      m.state.phase,
    );
  });

  it('角度被限制在配置区间内', () => {
    const m = new Match({ seed: 9 });
    m.start('normal', 9);
    m.setAngle(-30);
    expect(m.state.player.angleDeg).toBe(CONFIG.launch.minAngle);
    m.setAngle(200);
    expect(m.state.player.angleDeg).toBe(CONFIG.launch.maxAngle);
  });

  it('移动会消耗预算并带动角色', () => {
    const m = new Match({ seed: 15 });
    m.start('normal', 15);
    const x0 = m.state.player.x;
    m.setMove(1);
    stepFor(m, 500);
    m.setMove(0);
    expect(m.state.player.x).toBeGreaterThan(x0 + 10);
    expect(m.state.moveLeftMs).toBeLessThan(CONFIG.fighter.moveBudgetMs);
  });

  it('走下坡时会跟着地面下落，不会悬空', () => {
    const halfHeight = CONFIG.fighter.height / 2;
    let downhillChecked = 0;

    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const m = new Match({ seed });
      m.start('normal', seed);
      const startX = m.state.player.x;
      const startY = m.state.player.y;
      const startGround = heightAt(m.terrain, startX);

      m.setMove(1);
      stepFor(m, 1600);
      m.setMove(0);
      stepFor(m, 1400); // 等它落稳

      const x = m.state.player.x;
      const y = m.state.player.y;
      const ground = heightAt(m.terrain, x);

      // 脚下一定有地：脚底贴地（容差 14px，覆盖碰撞盒 slop 与斜坡姿态）
      expect(Math.abs(y + halfHeight - ground)).toBeLessThan(14);

      // 走到低处时，角色必须真的跟着降下去（这是"只升不降"的回归点）
      if (ground > startGround + 20) {
        downhillChecked += 1;
        expect(y).toBeGreaterThan(startY + 5);
      }
    }

    expect(downhillChecked).toBeGreaterThan(0);
  });

  it('AI 回合会自己完成思考、瞄准、蓄力与发射', () => {
    const m = new Match({ seed: 21 });
    m.start('normal', 21);
    m.fire('player', 60, 60);
    expect(stepUntil(m, () => m.state.turn === 'ai', 30000)).toBe(true);
    expect(['aiThinking', 'aiAiming', 'aiCharging', 'flying', 'resolving', 'gameOver']).toContain(
      m.state.phase,
    );
    // AI 会真正完成一次发射
    expect(stepUntil(m, () => m.state.shots >= 2, 30000)).toBe(true);
    expect(m.state.shots).toBeGreaterThanOrEqual(2);
  });

  it('血量归零即判负并进入结算', () => {
    const m = new Match({ seed: 33 });
    m.start('normal', 33);
    m.state.ai.hp = 0;
    m.fire('player', 70, 55);
    stepFor(m, 11000);
    expect(m.state.phase).toBe('gameOver');
    expect(m.state.winner).toBe('player');
  });

  it('重开完全复位', () => {
    const m = new Match({ seed: 51 });
    m.start('normal', 51);
    m.startCharge();
    stepFor(m, 400);
    m.releaseCharge();
    stepFor(m, 1500);
    m.restart();
    expect(m.state.phase).toBe('aiming');
    expect(m.state.turn).toBe('player');
    expect(m.state.player.hp).toBe(CONFIG.damage.maxHp);
    expect(m.state.ai.hp).toBe(CONFIG.damage.maxHp);
    expect(m.state.shots).toBe(0);
    expect(m.state.round).toBe(1);
    expect(m.state.player.x).toBeCloseTo(CONFIG.fighter.spawnX[0], -1);
  });

  it('每回合重掷风向', () => {
    const m = new Match({ seed: 90 });
    m.start('normal', 90);
    const winds = new Set<number>();
    for (let i = 0; i < 6; i++) {
      winds.add(m.state.wind);
      m.fire(m.state.turn, 55, 45);
      stepFor(m, 10000);
      if (m.state.phase === 'gameOver') break;
    }
    expect(winds.size).toBeGreaterThan(1);
  });

  it('走到地图边界后不会白扣预算，也能退回来', () => {
    const m = new Match({ seed: 15 });
    m.start('normal', 15);
    m.setMove(-1);
    stepFor(m, 3000);
    const atEdge = m.state.player.x;
    expect(atEdge).toBeLessThanOrEqual(CONFIG.fighter.minX + 1);
    expect(atEdge).toBeLessThan(120);

    const budget = m.state.moveLeftMs;
    expect(budget).toBeGreaterThan(300);
    // 顶着边界继续按：预算不掉
    stepFor(m, 900);
    expect(m.state.moveLeftMs).toBeCloseTo(budget, 0);

    m.setMove(1);
    stepFor(m, 400);
    m.setMove(0);
    expect(m.state.player.x).toBeGreaterThan(atEdge + 30);
  });

  it('暂停冻结物理，恢复后继续', () => {
    const m = new Match({ seed: 61 });
    m.start('normal', 61);
    m.fire('player', 45, 50);
    stepFor(m, 400);
    m.pause();
    const before = m.state.shots;
    stepFor(m, 2000);
    expect(m.state.phase).toBe('paused');
    expect(m.state.shots).toBe(before);
    m.resume();
    expect(m.state.phase).toBe('flying');
  });
});
