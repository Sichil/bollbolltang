import { CONFIG, type GameConfig } from './config';

export type MapId = 'meadow' | 'geometry';

/** 视觉风格：草原（白天） / 科幻黑（虚空霓虹）。 */
export type MapTheme = 'meadow' | 'scifi';

export interface MapDef {
  id: MapId;
  name: string;
  tagline: string;
  /** 选图卡上的一行机制提示。 */
  hint: string;
  theme: MapTheme;
  /** 地形生成方式。 */
  terrain: 'rolling' | 'twin-platform';
  /**
   * 中间空白区（虚空）的世界 x 范围；两侧各立一道空气墙，角色无法进入或贴近。
   * null 表示整张地图连续地面。
   */
  center: { left: number; right: number } | null;
  /** 两侧平台的基准高度（只在 twin-platform 生效）。 */
  platformY: [number, number];
  /** 中部是否随机出现几何障碍物。 */
  obstacles: boolean;
}

/**
 * 空气墙与角色活动范围之间的余量：
 * 角色中心最多走到「虚空边界 - 48」，人物身体还留一条缝，看得出是被墙挡住，而不是卡住。
 */
export const AIR_WALL_GAP = 48;

export const MAPS: MapDef[] = [
  {
    id: 'meadow',
    name: '晴空草原',
    tagline: '起伏的草坡，最经典的一对一',
    hint: '起伏地形 · 无遮挡',
    theme: 'meadow',
    terrain: 'rolling',
    center: null,
    platformY: [700, 700],
    obstacles: false,
  },
  {
    id: 'geometry',
    name: '几何空间',
    tagline: '两侧平台对峙，中央是虚空与空气墙',
    hint: '虚空中部 · 随机几何障碍',
    theme: 'scifi',
    terrain: 'twin-platform',
    center: { left: 470, right: 1130 },
    platformY: [688, 700],
    obstacles: true,
  },
];

/** 新地图默认选中，回到标题时也是它。 */
export const DEFAULT_MAP_ID: MapId = 'geometry';

export function isMapId(id: unknown): id is MapId {
  return typeof id === 'string' && MAPS.some((m) => m.id === id);
}

export function getMap(id: string | undefined): MapDef {
  return MAPS.find((m) => m.id === id) ?? MAPS[0];
}

export interface FighterBounds {
  min: number;
  max: number;
}

/** 每侧角色的可活动范围：有空气墙的地图会被压缩到墙内侧。 */
export function fighterBounds(
  map: MapDef,
  cfg: GameConfig = CONFIG,
): { player: FighterBounds; ai: FighterBounds } {
  const { minX, maxX } = cfg.fighter;
  if (!map.center) {
    return { player: { min: minX, max: maxX }, ai: { min: minX, max: maxX } };
  }
  return {
    player: { min: minX, max: Math.min(maxX, map.center.left - AIR_WALL_GAP) },
    ai: { min: Math.max(minX, map.center.right + AIR_WALL_GAP), max: maxX },
  };
}
