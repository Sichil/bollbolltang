import './styles.css';
import { CHARACTERS, DEFAULT_CHARACTER_ID, isCharacterId } from './game/characters';
import { CONFIG } from './game/config';
import { DEFAULT_MAP_ID, getMap, isMapId, type MapId } from './game/maps';
import { Match } from './game/match';
import { randomSeed } from './game/rng';
import { Camera } from './render/camera';
import { Renderer } from './render/renderer';
import { preloadSprite } from './render/sprites';
import { Hud } from './ui/hud';
import { Screens, type StartOptions } from './ui/screens';
import { Sfx } from './audio/sfx';
import { Controls } from './input/controls';

const canvas = document.getElementById('game') as HTMLCanvasElement | null;
const hudRoot = document.getElementById('hud');
const screensRoot = document.getElementById('screens');
const debugRoot = document.getElementById('debug');

if (!canvas || !hudRoot || !screensRoot || !debugRoot) {
  throw new Error('页面结构缺失');
}

const params = new URLSearchParams(location.search);
const debugMode = params.get('debug') === '1';
const seedParam = params.get('seed');
const seed =
  seedParam !== null && seedParam.trim() !== '' && Number.isFinite(Number(seedParam))
    ? Number(seedParam) >>> 0
    : randomSeed();

/** 根据设备能力挑一档画质：低端机少粒子、关阴影、降物理迭代。 */
type Tier = 'low' | 'mid' | 'high';

function detectTier(): Tier {
  const mobile = window.matchMedia('(pointer: coarse)').matches;
  const cores = navigator.hardwareConcurrency ?? 6;
  if (mobile && cores <= 4) return 'low';
  if (mobile) return 'mid';
  return 'high';
}

function applyTier(tier: Tier): void {
  if (tier === 'low') {
    CONFIG.effects.maxParticles = 60;
    CONFIG.effects.shadow = false;
    CONFIG.physics.positionIterations = 6;
    CONFIG.physics.velocityIterations = 4;
  } else if (tier === 'mid') {
    CONFIG.effects.maxParticles = 110;
    CONFIG.physics.positionIterations = 8;
    CONFIG.physics.velocityIterations = 6;
  } else {
    CONFIG.effects.maxParticles = 180;
    CONFIG.physics.positionIterations = 8;
    CONFIG.physics.velocityIterations = 6;
  }
}

const tier = detectTier();
applyTier(tier);

if (window.matchMedia('(pointer: coarse)').matches) {
  document.documentElement.dataset.input = 'touch';
} else {
  document.documentElement.dataset.input = 'key';
}

const match = new Match({ seed });
const camera = new Camera(CONFIG);
const renderer = new Renderer(canvas, CONFIG, camera);
renderer.setDprCap(tier === 'low' ? 1.5 : 2);
const hud = new Hud(hudRoot);
const screens = new Screens(screensRoot);
const sfx = new Sfx(true);

const SOUND_KEY = 'boll-duel.sound';
const CHAR_KEY = 'boll-duel.char';
const MAP_KEY = 'boll-duel.map';
try {
  const saved = localStorage.getItem(SOUND_KEY);
  if (saved === '0') sfx.setEnabled(false);
} catch {
  // 隐私模式忽略
}
hud.setSoundOn(sfx.isEnabled);

let selectedChar = DEFAULT_CHARACTER_ID;
try {
  const savedChar = localStorage.getItem(CHAR_KEY);
  if (isCharacterId(savedChar)) selectedChar = savedChar as string;
} catch {
  // 忽略
}

// 地图：URL 参数优先（方便分享/测试），其次存档，最后默认新图
const mapParam = params.get('map');
let selectedMap: MapId = DEFAULT_MAP_ID;
if (isMapId(mapParam)) {
  selectedMap = mapParam;
} else {
  try {
    const savedMap = localStorage.getItem(MAP_KEY);
    if (isMapId(savedMap)) selectedMap = savedMap;
  } catch {
    // 忽略
  }
}

let autoPaused = false;

// ------------------------------------------------------------------ 流程

function startGame(opts: StartOptions): void {
  screens.hide();
  sfx.unlock();
  selectedChar = opts.characterId;
  selectedMap = opts.mapId;
  try {
    localStorage.setItem(CHAR_KEY, selectedChar);
    localStorage.setItem(MAP_KEY, selectedMap);
  } catch {
    // 忽略
  }
  match.start(opts.difficulty, opts.seed, opts.characterId, opts.mapId);
  camera.snap();
  renderer.reset();
  renderer.resize();
}

function restart(): void {
  screens.hide();
  sfx.play('click');
  match.restart();
  camera.snap();
  renderer.reset();
}

function toMenu(): void {
  screens.hide();
  sfx.play('click');
  match.toMenu();
  camera.snap();
  renderer.reset();
  screens.showStart(startGame, seed, selectedChar, selectedMap);
}

function togglePause(): void {
  const phase = match.state.phase;
  if (phase === 'menu' || phase === 'gameOver') return;
  if (phase === 'paused') {
    match.resume();
    screens.hide();
    return;
  }
  match.pause();
  screens.showPause(
    () => {
      match.resume();
      screens.hide();
    },
    restart,
    toMenu,
  );
}

function toggleSound(): void {
  const on = !sfx.isEnabled;
  sfx.setEnabled(on);
  hud.setSoundOn(on);
  try {
    localStorage.setItem(SOUND_KEY, on ? '1' : '0');
  } catch {
    // 忽略
  }
  if (on) sfx.play('click');
}

function showResult(): void {
  const st = match.state;
  sfx.play(st.winner === 'player' ? 'win' : 'lose');
  screens.showResult({
    winner: st.winner,
    round: st.round,
    shots: st.shots,
    hits: st.hits,
    difficulty: st.difficulty,
    mapName: getMap(st.mapId).name,
    onRestart: restart,
    onMenu: toMenu,
  });
}

match.on((e) => {
  renderer.onEvent(e);
  switch (e.type) {
    case 'launch':
      sfx.play('fire');
      break;
    case 'hit':
      sfx.play('hit');
      break;
    case 'blast':
      sfx.play('blast');
      break;
    case 'bump':
      sfx.play('bounce');
      break;
    case 'turn':
      hud.showBanner(e.side === 'player' ? '你的回合' : '对手回合');
      break;
    case 'gameover':
      showResult();
      break;
    default:
      break;
  }
});

const controls = new Controls({
  match,
  hud,
  camera,
  canvas,
  onPause: togglePause,
  onRestart: restart,
  onSound: toggleSound,
  onFirstGesture: () => sfx.unlock(),
});

// ------------------------------------------------------------------ 尺寸

function resize(): void {
  renderer.resize();
}

window.addEventListener('resize', resize);
window.addEventListener('orientationchange', () => window.setTimeout(resize, 120));
if ('ResizeObserver' in window) {
  const ro = new ResizeObserver(() => resize());
  ro.observe(canvas);
}

document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    if (!screens.isOpen && match.state.phase !== 'menu' && match.state.phase !== 'gameOver') {
      match.pause();
      autoPaused = true;
    }
  } else if (autoPaused) {
    autoPaused = false;
    match.resume();
  }
});

// ------------------------------------------------------------------ 主循环

const STEP = CONFIG.physics.stepMs;
let acc = 0;
let last = performance.now();
let fpsFrames = 0;
let fpsElapsed = 0;
let fps = 60;
let debugTick = 0;

function frame(now: number): void {
  const dt = Math.min(Math.max(now - last, 0), 100);
  last = now;

  controls.update(dt);

  const active = !screens.isOpen && !document.hidden;
  if (active) {
    acc += dt;
    let guard = 0;
    while (acc >= STEP && guard < 5) {
      match.update(STEP);
      acc -= STEP;
      guard += 1;
    }
    if (guard >= 5) acc = 0;
  } else {
    acc = 0;
  }

  renderer.draw(match, active ? acc / STEP : 1, dt);
  hud.update(match, dt);

  if (debugMode) {
    fpsFrames += 1;
    fpsElapsed += dt;
    if (fpsElapsed >= 500) {
      fps = (fpsFrames * 1000) / fpsElapsed;
      fpsFrames = 0;
      fpsElapsed = 0;
    }
    debugTick += dt;
    if (debugTick > 250) {
      debugTick = 0;
      const st = match.state;
      const el = debugRoot as HTMLElement;
      el.hidden = false;
      el.textContent = [
        `FPS ${fps.toFixed(0)} · ${tier} · dpr ${renderer.dprValue.toFixed(1)}`,
        `${st.phase} / ${st.turn} / R${st.round} · ${getMap(st.mapId).name}`,
        `风 ${st.wind.toFixed(0)} · 射 ${st.shots} · 中 ${st.hits}`,
        `HP ${Math.round(st.player.hp)}/${Math.round(st.ai.hp)} · ${seed}`,
        `${Math.round(st.turn === 'player' ? st.player.angleDeg : st.ai.angleDeg)}° · 力 ${Math.round(st.turn === 'player' ? st.player.power : st.ai.power)}`,
      ].join('\n');
    }
  }

  requestAnimationFrame(frame);
}

renderer.resize();
screens.showStart(startGame, seed, selectedChar, selectedMap);
requestAnimationFrame(frame);

// 立绘提前加载；加载完成时重画选人卡片（期间显示手绘版本兜底）
for (const character of CHARACTERS) {
  void preloadSprite(character).then(() => screens.repaintCharacters());
}

// 便于在控制台里调参/排查
if (import.meta.env.DEV || debugMode) {
  (window as unknown as { __boll: unknown }).__boll = { match, renderer, camera, CONFIG, hud, screens, sfx };
}
