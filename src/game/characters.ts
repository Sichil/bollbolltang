/**
 * 角色表：只影响外观（配色 + 剪影特征），不影响数值平衡。
 * 想加新角色？在 CHARACTERS 里补一条即可；渲染器按 tail/wings/horns/frill 等特征自动画。
 */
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
}

export const CHARACTERS: CharacterDef[] = [
  {
    id: 'fish',
    name: '大肥鱼',
    tagline: '深海女仆 · 蓝鲸尾',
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
    tagline: '银鳞龙姬 · 角与翼',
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
    tagline: '电光马尾 · 战术外套',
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

export const DEFAULT_CHARACTER_ID = CHARACTERS[0].id;

const BY_ID = new Map(CHARACTERS.map((c) => [c.id, c]));

export function getCharacter(id: string | undefined | null): CharacterDef {
  if (id && BY_ID.has(id)) return BY_ID.get(id) as CharacterDef;
  return CHARACTERS[0];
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
