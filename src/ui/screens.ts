import { CHARACTERS, DEFAULT_CHARACTER_ID, getCharacter } from '../game/characters';
import { DEFAULT_MAP_ID, MAPS, getMap, isMapId, type MapId } from '../game/maps';
import { drawCharacter } from '../render/chibi';
import { drawMapPreview } from '../render/mapPreview';
import type { Difficulty, Side } from '../game/types';

export interface StartOptions {
  difficulty: Difficulty;
  seed?: number;
  characterId: string;
  mapId: MapId;
}

const DIFFICULTY_LABEL: Record<Difficulty, string> = {
  simple: '简单',
  normal: '普通',
  hard: '困难',
};

const DIFFICULTY_HINT: Record<Difficulty, string> = {
  simple: '对手瞄得很随意',
  normal: '对手会算风，但会失手',
  hard: '对手误差很小，别站桩',
};

export class Screens {
  private root: HTMLElement;
  private difficulty: Difficulty = 'normal';
  private characterId: string = DEFAULT_CHARACTER_ID;
  private mapId: MapId = DEFAULT_MAP_ID;

  constructor(root: HTMLElement) {
    this.root = root;
  }

  get isOpen(): boolean {
    return this.root.classList.contains('is-open');
  }

  hide(): void {
    this.root.classList.remove('is-open');
    this.root.innerHTML = '';
    this.root.dataset.screen = '';
  }

  private open(name: string, html: string): void {
    this.root.dataset.screen = name;
    this.root.innerHTML = html;
    this.root.classList.add('is-open');
  }

  private bind(selector: string, fn: () => void): void {
    const el = this.root.querySelector(selector);
    if (el) el.addEventListener('click', fn);
  }

  showStart(
    onStart: (opts: StartOptions) => void,
    seed?: number,
    selectedId?: string,
    selectedMapId?: string,
  ): void {
    if (selectedId && CHARACTERS.some((c) => c.id === selectedId)) this.characterId = selectedId;
    if (isMapId(selectedMapId)) this.mapId = selectedMapId;

    const buttons = (['simple', 'normal', 'hard'] as Difficulty[])
      .map(
        (d) => `
        <button class="btn difficulty ${d === this.difficulty ? 'is-selected' : ''}" data-diff="${d}">
          <b>${DIFFICULTY_LABEL[d]}</b>
          <small>${DIFFICULTY_HINT[d]}</small>
        </button>`,
      )
      .join('');

    const cards = CHARACTERS.map(
      (c) => `
      <button class="char-card ${c.id === this.characterId ? 'is-selected' : ''}" data-char="${c.id}" title="${c.tagline}">
        <canvas class="char-canvas" data-canvas="${c.id}" aria-hidden="true"></canvas>
        <b>${c.name}</b>
      </button>`,
    ).join('');

    const mapCards = MAPS.map(
      (m) => `
      <button class="map-card ${m.id === this.mapId ? 'is-selected' : ''}" data-map="${m.id}" title="${m.tagline}">
        <canvas class="map-canvas" data-mapcanvas="${m.id}" aria-hidden="true"></canvas>
        <b>${m.name}</b>
        <small>${m.hint}</small>
      </button>`,
    ).join('');

    this.open(
      'start',
      `
      <div class="panel panel-start">
        <p class="eyebrow">单人 · 回合制 · 弹射对战</p>
        <h1 class="game-title">弹射对决</h1>
        <p class="subtitle">调角度、控力度、看风向 —— 把炮弹送到对手脚下。</p>

        <p class="section-label">选择角色</p>
        <div class="char-row" role="group" aria-label="选择角色">${cards}</div>
        ${CHARACTERS.length > 4 ? '<p class="char-hint">← 左右滑动查看更多角色 →</p>' : ''}

        <p class="section-label">地图</p>
        <div class="map-row" role="group" aria-label="选择地图">${mapCards}</div>

        <p class="section-label">难度</p>
        <div class="difficulty-row" role="group" aria-label="难度">${buttons}</div>

        <div class="hints hints-key">
          <div class="hint"><span class="key">A / D</span><span>左右移动</span></div>
          <div class="hint"><span class="key">↑ / ↓</span><span>调整角度（也可直接拖拽画面）</span></div>
          <div class="hint"><span class="key">空格</span><span>按住蓄力，松手发射</span></div>
          <div class="hint"><span class="key">P / R</span><span>暂停 / 重开</span></div>
        </div>
        <div class="hints hints-touch">
          <div class="hint"><span class="key">拖拽</span><span>在画面上拖动即可瞄准</span></div>
          <div class="hint"><span class="key">◀ ▶</span><span>左右移动（有距离限制）</span></div>
          <div class="hint"><span class="key">蓄力</span><span>按住按钮蓄力，松手发射</span></div>
          <div class="hint"><span class="key">⟳</span><span>右上角随时重开</span></div>
        </div>

        <p class="tip">顺风打远、逆风抬角；炮弹落地会爆炸，擦边也能磨血。</p>

        <button class="btn btn-primary btn-big" id="start-btn">开始对战</button>

        <p class="footnote">学习用途 · 非官方同人作品 · 不商用 · 与《弹弹堂》及第七大道无关</p>
      </div>
      `,
    );

    this.paintCharacterCards();
    this.paintMapCards();
    this.scrollSelectedIntoView();

    this.root.querySelectorAll<HTMLElement>('[data-diff]').forEach((el) => {
      el.addEventListener('click', () => {
        this.difficulty = (el.dataset.diff as Difficulty) ?? 'normal';
        this.root.querySelectorAll('[data-diff]').forEach((b) => b.classList.remove('is-selected'));
        el.classList.add('is-selected');
      });
    });

    this.root.querySelectorAll<HTMLElement>('[data-char]').forEach((el) => {
      el.addEventListener('click', () => {
        const id = el.dataset.char;
        if (!id) return;
        this.characterId = id;
        this.root.querySelectorAll('[data-char]').forEach((b) => b.classList.remove('is-selected'));
        el.classList.add('is-selected');
      });
    });

    this.root.querySelectorAll<HTMLElement>('[data-map]').forEach((el) => {
      el.addEventListener('click', () => {
        const id = el.dataset.map;
        if (!isMapId(id)) return;
        this.mapId = getMap(id).id;
        this.root.querySelectorAll('[data-map]').forEach((b) => b.classList.remove('is-selected'));
        el.classList.add('is-selected');
      });
    });

    this.bind('#start-btn', () =>
      onStart({
        difficulty: this.difficulty,
        seed,
        characterId: this.characterId,
        mapId: this.mapId,
      }),
    );
  }

  /** 立绘加载完成后重画卡片（图片晚到时也能补上）。 */
  repaintCharacters(): void {
    if (this.root.dataset.screen !== 'start') return;
    this.paintCharacterCards();
    this.paintMapCards();
  }

  private scrollSelectedIntoView(): void {
    const el = this.root.querySelector<HTMLElement>('.char-card.is-selected');
    const row = el?.parentElement;
    if (!el || !row) return;
    const left = row.scrollLeft;
    const right = left + row.clientWidth;
    const start = el.offsetLeft;
    const end = start + el.offsetWidth;
    // 已经露出来了就不动，避免一进页面就把第一张卡挤出去
    if (start >= left && end <= right) return;
    const target = start - (row.clientWidth - el.offsetWidth) / 2;
    row.scrollLeft = Math.max(0, Math.min(row.scrollWidth - row.clientWidth, target));
  }

  /** 在开始页把每个角色的立绘画进卡片。 */
  private paintCharacterCards(): void {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.root.querySelectorAll<HTMLCanvasElement>('canvas[data-canvas]').forEach((cv) => {
      const rect = cv.getBoundingClientRect();
      const w = Math.max(88, Math.round(rect.width) || 104);
      const h = Math.max(96, Math.round(rect.height) || 118);
      cv.width = Math.round(w * dpr);
      cv.height = Math.round(h * dpr);
      const ctx = cv.getContext('2d');
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      drawCharacter(ctx, getCharacter(cv.dataset.canvas), w / 2 - 4, h - 4, {
        scale: Math.min((h - 8) / 132, (w - 8) / 120),
        facing: 1,
        angleDeg: 38,
      });
    });
  }

  /** 在开始页把每张地图的缩略图画进卡片。 */
  private paintMapCards(): void {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.root.querySelectorAll<HTMLCanvasElement>('canvas[data-mapcanvas]').forEach((cv) => {
      const rect = cv.getBoundingClientRect();
      const w = Math.max(120, Math.round(rect.width) || 168);
      const h = Math.max(48, Math.round(rect.height) || 62);
      cv.width = Math.round(w * dpr);
      cv.height = Math.round(h * dpr);
      const ctx = cv.getContext('2d');
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      drawMapPreview(ctx, getMap(cv.dataset.mapcanvas), w, h);
    });
  }

  showPause(onResume: () => void, onRestart: () => void, onMenu: () => void): void {
    this.open(
      'pause',
      `
      <div class="panel panel-small">
        <h2>已暂停</h2>
        <p class="subtitle">炮弹和计时都停住了。</p>
        <div class="button-col">
          <button class="btn btn-primary" id="resume-btn">继续对战</button>
          <button class="btn" id="restart-btn">重新开始</button>
          <button class="btn btn-ghost" id="menu-btn">返回标题</button>
        </div>
      </div>
      `,
    );
    this.bind('#resume-btn', onResume);
    this.bind('#restart-btn', onRestart);
    this.bind('#menu-btn', onMenu);
  }

  showResult(opts: {
    winner: Side | null;
    round: number;
    shots: number;
    hits: number;
    difficulty: Difficulty;
    mapName?: string;
    onRestart: () => void;
    onMenu: () => void;
  }): void {
    const win = opts.winner === 'player';
    const title = opts.winner === null ? '同归于尽' : win ? '胜利！' : '惜败…';
    const emoji = opts.winner === null ? '💥' : win ? '🏆' : '💪';
    const meta = opts.mapName
      ? `${opts.mapName} · 难度：${DIFFICULTY_LABEL[opts.difficulty]}`
      : `难度：${DIFFICULTY_LABEL[opts.difficulty]}`;

    this.open(
      'result',
      `
      <div class="panel panel-small">
        <div class="result-emoji">${emoji}</div>
        <h2 class="${win ? 'win' : 'lose'}">${title}</h2>
        <p class="subtitle">${meta}</p>
        <ul class="stats">
          <li><span>回合</span><b>${opts.round}</b></li>
          <li><span>发射</span><b>${opts.shots}</b></li>
          <li><span>命中</span><b>${opts.hits}</b></li>
        </ul>
        <div class="button-col">
          <button class="btn btn-primary" id="again-btn">再来一局</button>
          <button class="btn btn-ghost" id="menu-btn">换难度 / 返回标题</button>
        </div>
      </div>
      `,
    );
    this.bind('#again-btn', opts.onRestart);
    this.bind('#menu-btn', opts.onMenu);
  }
}
