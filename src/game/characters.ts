/**
 * 角色表。两类角色可以混用：
 *  - 手绘 chibi：靠配色 + 特征开关由 Canvas 现场画出来（无素材依赖）
 *  - 原画立绘：sprite 指向 Vite 处理过的图片地址（带内容哈希，改图即换 URL，不会被浏览器缓存拖住）
 * 只影响外观，不影响数值平衡。
 */
import { CONFIG } from './config';
import fishSprite from '../assets/characters/fish.webp';
import gptSprite from '../assets/characters/gpt.webp';
import seedSprite from '../assets/characters/seed.webp';

export interface CharacterDef {
  id: string;
  name: string;
  tagline: string;
  skin: string;
  skinShade: string;
  hair: {
    base: string;
    shade: string;
    light: string;
    /** long = 长发披肩，ponytail = 马尾 */
    length: 'long' | 'ponytail';
  };
  dress: {
    main: string;
    shade: string;
    trim: string;
    /** 围裙 / 前襟亮色块 */
    apron?: string;
  };
  eye: string;
  accent: string;
  bow: string;
  /** 尾巴类型 */
  tail?: 'whale' | 'dragon';
  wings?: boolean;
  horns?: boolean;
  /** 女仆发箍 */
  frill?: boolean;
  /** 耳机 / 科技挂件 */
  headset?: boolean;
  /** 围裙 / 胸前的徽记 */
  mark?: 'whale' | 'star' | 'bolt';
  /** 炮弹主色与拖尾色 */
  shell: string;
  trail: string;
  /** 立绘地址（由 `import xxx from '...webp'` 得到，构建后自带内容哈希） */
  sprite?: string;
  /** 立绘相对手绘身高（128 单位）的缩放，默认 1.15 */
  spriteScale?: number;
  /**
   * 碰撞盒尺寸（世界像素）。不填就用 CONFIG.fighter 的默认值 38×50。
   * 立绘角色按各自的身材比例单独给，保证"看起来打到哪就打到哪"，同时面积接近。
   */
  hitbox?: { width: number; height: number };
}

/** 角色碰撞盒（世界像素）。 */
export function hitboxOf(def: CharacterDef): { width: number; height: number } {
  return def.hitbox ?? { width: CONFIG.fighter.width, height: CONFIG.fighter.height };
}

/** 手绘 Q 版三只 */
const CHIBI: CharacterDef[] = [
  {
    id: 'fish',
    name: '小肥鱼',
    tagline: '手绘 Q 版 · 蓝鲸尾',
    skin: '#ffe7d9',
    skinShade: '#f2c6b3',
    hair: { base: '#365fbf', shade: '#1f3a80', light: '#9dc0ff', length: 'long' },
    dress: { main: '#2b4a8f', shade: '#1b2f5c', trim: '#e6eeff', apron: '#fbfbff' },
    eye: '#3f7fe0',
    accent: '#4aa3ff',
    bow: '#4aa3ff',
    tail: 'whale',
    frill: true,
    mark: 'whale',
    shell: '#8fd8ff',
    trail: 'rgba(126, 200, 255, 0.8)',
  },
  {
    id: 'gpt',
    name: '白龙',
    tagline: '手绘 Q 版 · 角与翼',
    skin: '#fff1ea',
    skinShade: '#f4d4c8',
    hair: { base: '#efeaf9', shade: '#cfc5e4', light: '#ffffff', length: 'long' },
    dress: { main: '#f8f5ff', shade: '#ded6ef', trim: '#b7a8d8', apron: '#ffffff' },
    eye: '#b79ce8',
    accent: '#d8cff2',
    bow: '#cbb9ee',
    tail: 'dragon',
    wings: true,
    horns: true,
    mark: 'star',
    shell: '#e8ddff',
    trail: 'rgba(222, 212, 255, 0.85)',
  },
  {
    id: 'seed',
    name: '星芽',
    tagline: '手绘 Q 版 · 电光马尾',
    skin: '#ffe4d2',
    skinShade: '#f6c6ad',
    hair: { base: '#8b5cf6', shade: '#6335c9', light: '#38d6f5', length: 'ponytail' },
    dress: { main: '#f7f5ff', shade: '#d9d2f4', trim: '#22d3ee', apron: '#ffffff' },
    eye: '#7c5cff',
    accent: '#22d3ee',
    bow: '#22d3ee',
    headset: true,
    mark: 'bolt',
    shell: '#66e0ff',
    trail: 'rgba(110, 232, 255, 0.85)',
  },
];

/** 原画立绘三只（配色沿用同名手绘版，图片加载失败时能看到接近的替身） */
const SPRITES: CharacterDef[] = [
  {
    ...CHIBI[0],
    id: 'fish-art',
    name: '大肥鱼',
    tagline: '原画立绘 · 蓝鲸女仆',
    sprite: fishSprite,
    spriteScale: 1.1,
    hitbox: { width: 36, height: 58 },
  },
  {
    ...CHIBI[1],
    id: 'gpt-art',
    name: 'gpt',
    tagline: '原画立绘 · 银鳞龙姬',
    sprite: gptSprite,
    spriteScale: 1.2,
    hitbox: { width: 28, height: 64 },
  },
  {
    ...CHIBI[2],
    id: 'seed-art',
    name: 'seed',
    tagline: '原画立绘 · 电光少女',
    sprite: seedSprite,
    spriteScale: 1.2,
    hitbox: { width: 28, height: 64 },
  },
];

export const CHARACTERS: CharacterDef[] = [...CHIBI, ...SPRITES];

export const DEFAULT_CHARACTER_ID = 'fish-art';

const BY_ID = new Map(CHARACTERS.map((c) => [c.id, c]));

export function getCharacter(id: string | undefined | null): CharacterDef {
  if (id && BY_ID.has(id)) return BY_ID.get(id) as CharacterDef;
  return BY_ID.get(DEFAULT_CHARACTER_ID) as CharacterDef;
}

export function isCharacterId(id: string | undefined | null): boolean {
  return !!id && BY_ID.has(id);
}

/** AI 选一个和自己不一样的角色（用传入的 rng，保证同种子可复现）。 */
export function pickOpponentId(ownId: string, rand: () => number): string {
  const pool = CHARACTERS.filter((c) => c.id !== ownId);
  if (pool.length === 0) return ownId;
  return pool[Math.floor(rand() * pool.length) % pool.length].id;
}
