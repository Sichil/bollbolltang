import { describe, expect, it } from 'vitest';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import {
  CHARACTERS,
  DEFAULT_CHARACTER_ID,
  getCharacter,
  hitboxOf,
  isCharacterId,
  pickOpponentId,
} from '../src/game/characters';
import { CONFIG } from '../src/game/config';
import { Match } from '../src/game/match';
import { heightAt } from '../src/physics/terrain';

describe('角色表', () => {
  it('id 唯一且必填字段完整', () => {
    const ids = new Set<string>();
    for (const c of CHARACTERS) {
      expect(c.id.length).toBeGreaterThan(0);
      expect(ids.has(c.id)).toBe(false);
      ids.add(c.id);
      expect(c.name.length).toBeGreaterThan(0);
      expect(c.hair.base).toMatch(/^#|rgb/);
      expect(c.dress.main).toMatch(/^#|rgb/);
      expect(c.shell).toMatch(/^#|rgb/);
    }
    expect(CHARACTERS.length).toBeGreaterThanOrEqual(3);
  });

  it('未知 id 回落到默认角色', () => {
    expect(isCharacterId('nope')).toBe(false);
    expect(getCharacter('nope').id).toBe(DEFAULT_CHARACTER_ID);
    expect(getCharacter(undefined).id).toBe(DEFAULT_CHARACTER_ID);
  });

  it('立绘角色的资源地址唯一且文件存在', () => {
    const arts = CHARACTERS.filter((c) => c.sprite);
    expect(arts.length).toBeGreaterThanOrEqual(3);

    const urls = arts.map((c) => c.sprite as string);
    expect(new Set(urls).size).toBe(urls.length);

    for (const url of urls) {
      expect(url).toMatch(/\.webp(\?.*)?$/);
      const file = url.split('/').pop()!.split('?')[0];
      expect(existsSync(join(process.cwd(), 'src', 'assets', 'characters', file))).toBe(true);
    }
  });

  it('每个角色的碰撞盒都在合理范围，面积接近', () => {
    const base = CONFIG.fighter.width * CONFIG.fighter.height;
    for (const c of CHARACTERS) {
      const { width, height } = hitboxOf(c);
      expect(width).toBeGreaterThanOrEqual(24);
      expect(width).toBeLessThanOrEqual(52);
      expect(height).toBeGreaterThanOrEqual(40);
      expect(height).toBeLessThanOrEqual(80);
      const area = width * height;
      expect(area).toBeGreaterThan(base * 0.8);
      expect(area).toBeLessThan(base * 1.2);
    }
  });

  it('开局把角色碰撞盒写进物理世界，且脚底贴地', () => {
    for (const id of ['fish-art', 'gpt-art', 'seed-art', 'fish']) {
      const m = new Match({ seed: 3 });
      m.start('normal', 3, id);
      const size = m.world.fighterSize('player');
      expect(size).toEqual(hitboxOf(getCharacter(id)));

      const p = m.world.fighterPos('player');
      const ground = heightAt(m.terrain, p.x);
      expect(Math.abs(p.y + size.height / 2 - ground)).toBeLessThan(3);
    }
  });

  it('AI 对手永远与自己不同', () => {    let seed = 1;
    const rand = (): number => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed / 2147483648;
    };
    for (const c of CHARACTERS) {
      for (let i = 0; i < 12; i++) {
        expect(pickOpponentId(c.id, rand)).not.toBe(c.id);
      }
    }
  });
});

describe('角色选择进入对局', () => {
  it('开局面板选的角色会带到对局里', () => {
    const m = new Match({ seed: 2024 });
    m.start('normal', 2024, 'seed');
    expect(m.state.playerChar).toBe('seed');
    expect(m.state.aiChar).not.toBe('seed');
    expect(CHARACTERS.some((c) => c.id === m.state.aiChar)).toBe(true);
  });

  it('非法角色 id 不影响开局', () => {
    const m = new Match({ seed: 7 });
    m.start('normal', 7, 'not-a-character');
    expect(m.state.playerChar).toBe(DEFAULT_CHARACTER_ID);
  });

  it('重开保留所选角色', () => {
    const m = new Match({ seed: 9 });
    m.start('normal', 9, 'gpt');
    m.restart();
    expect(m.state.playerChar).toBe('gpt');
    expect(m.state.aiChar).not.toBe('gpt');
  });

  it('同种子同角色 → 对手固定（可复现）', () => {
    const a = new Match({ seed: 77 });
    a.start('normal', 77, 'fish');
    const b = new Match({ seed: 77 });
    b.start('normal', 77, 'fish');
    expect(a.state.aiChar).toBe(b.state.aiChar);
  });
});
