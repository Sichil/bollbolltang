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

export const FONT_STACK =
  '"PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", system-ui, -apple-system, "Segoe UI", sans-serif';
