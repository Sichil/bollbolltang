export interface TeamPalette {
  main: string;
  dark: string;
  light: string;
  ink: string;
  glow: string;
}

export const TEAM: Record<'player' | 'ai', TeamPalette> = {
  player: {
    main: '#4a9dff',
    dark: '#2a63b8',
    light: '#b7dbff',
    ink: '#12325e',
    glow: 'rgba(74, 157, 255, 0.55)',
  },
  ai: {
    main: '#ff6b5a',
    dark: '#bf3a2b',
    light: '#ffc2b9',
    ink: '#5c1c14',
    glow: 'rgba(255, 107, 90, 0.55)',
  },
};

export const SKY = {
  top: '#5fb3ec',
  mid: '#8fd0f4',
  low: '#c9e9fb',
  horizon: '#f0f9ff',
  sun: 'rgba(255, 232, 174, 0.75)',
};

export const GROUND = {
  grassTop: '#93e06d',
  grassBottom: '#46a84b',
  soilTop: '#b07a45',
  soilMid: '#83562a',
  soilBottom: '#4f301a',
  pebble: 'rgba(255, 245, 220, 0.2)',
};

export const HILL_FAR = 'rgba(126, 176, 200, 0.55)';
export const HILL_NEAR = 'rgba(101, 152, 176, 0.6)';
export const CLOUD = 'rgba(255, 255, 255, 0.6)';

/** 「几何空间」科幻黑配色：近黑底 + 冷色霓虹。 */
export const SCIFI = {
  skyTop: '#02040a',
  skyMid: '#050a14',
  skyLow: '#08111f',
  haze: 'rgba(42, 132, 214, 0.16)',
  star: 'rgba(168, 220, 255, 0.9)',
  silhouetteFar: 'rgba(18, 34, 56, 0.9)',
  silhouetteNear: 'rgba(9, 18, 32, 0.96)',
  silhouetteEdge: 'rgba(80, 190, 255, 0.18)',
  voidTop: 'rgba(8, 18, 34, 0)',
  voidMid: 'rgba(5, 11, 21, 0.88)',
  voidBottom: '#010307',
  grid: 'rgba(64, 186, 255, 0.11)',
  plateTop: '#22303f',
  plateMid: '#0d1522',
  plateBottom: '#03060c',
  plateLine: 'rgba(96, 200, 255, 0.11)',
  rim: '#67e8ff',
  rimSoft: 'rgba(103, 232, 255, 0.28)',
  streak: 'rgba(126, 232, 255, 0.55)',
  wall: 'rgba(96, 208, 255, 0.42)',
  wallFill: 'rgba(64, 168, 255, 0.1)',
  obstacle: '#7ef0ff',
  obstacleHot: '#eaffff',
};

export const FONT_STACK =
  '"PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", system-ui, -apple-system, "Segoe UI", sans-serif';
