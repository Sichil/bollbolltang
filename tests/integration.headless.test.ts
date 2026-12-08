import { describe, expect, it } from 'vitest';
import { CONFIG } from '../src/game/config';
import { Match } from '../src/game/match';
import { solveShot } from '../src/game/ballistics';

const STEP = CONFIG.physics.stepMs;

/**
 * 无头整局：玩家侧用求解器代打，AI 走自己的启发式。
 * 覆盖"能完整打完一局、会掉血、会结束"这条验收线，不依赖浏览器。
 */
describe('无头整局对战', () => {
  it('自动对局能分出胜负', () => {
    const m = new Match({ seed: 20240608 });
    m.start('hard', 20240608);

    let steps = 0;
    let playerShots = 0;
    const maxSteps = 40000;

    while (m.state.phase !== 'gameOver' && steps < maxSteps) {
      m.update(STEP);
      steps += 1;

      if (m.state.phase === 'aiming' && m.state.turn === 'player') {
        const plan = solveShot({
          self: m.world.fighterPos('player'),
          target: m.world.fighterPos('ai'),
          facing: 1,
          wind: m.state.wind,
          terrain: m.terrain,
          grid: 2,
        });
        if (m.fire('player', plan.angleDeg, plan.power)) playerShots += 1;
      }
    }

    expect(m.state.phase).toBe('gameOver');
    expect(m.state.winner).not.toBeNull();
    expect(playerShots).toBeGreaterThan(0);
    expect(m.state.shots).toBeGreaterThan(playerShots);
    expect(
      m.state.player.hp < CONFIG.damage.maxHp || m.state.ai.hp < CONFIG.damage.maxHp,
    ).toBe(true);
    expect(m.state.player.hp).toBeGreaterThanOrEqual(0);
    expect(m.state.ai.hp).toBeGreaterThanOrEqual(0);
  });

  it('长时间挂机不会抛异常，回合不会卡死', () => {
    const m = new Match({ seed: 4242 });
    m.start('simple', 4242);
    for (let i = 0; i < 6000; i++) m.update(STEP);
    expect(['aiming', 'aiThinking', 'aiAiming', 'aiCharging', 'flying', 'resolving', 'gameOver']).toContain(
      m.state.phase,
    );
  });
});
