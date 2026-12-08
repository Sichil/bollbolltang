import type { Difficulty, Side } from '../game/types';

export interface StartOptions {
  difficulty: Difficulty;
  seed?: number;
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

  showStart(onStart: (opts: StartOptions) => void, seed?: number): void {
    const buttons = (['simple', 'normal', 'hard'] as Difficulty[])
      .map(
        (d) => `
        <button class="btn difficulty ${d === this.difficulty ? 'is-selected' : ''}" data-diff="${d}">
          <b>${DIFFICULTY_LABEL[d]}</b>
          <small>${DIFFICULTY_HINT[d]}</small>
        </button>`,
      )
      .join('');

    this.open(
      'start',
      `
      <div class="panel panel-start">
        <p class="eyebrow">单人 · 回合制 · 弹射对战</p>
        <h1 class="game-title">弹射对决</h1>
        <p class="subtitle">调角度、控力度、看风向 —— 把炮弹送到对手脚下。</p>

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

    this.root.querySelectorAll<HTMLElement>('[data-diff]').forEach((el) => {
      el.addEventListener('click', () => {
        this.difficulty = (el.dataset.diff as Difficulty) ?? 'normal';
        this.root.querySelectorAll('[data-diff]').forEach((b) => b.classList.remove('is-selected'));
        el.classList.add('is-selected');
      });
    });
    this.bind('#start-btn', () => onStart({ difficulty: this.difficulty, seed }));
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
    onRestart: () => void;
    onMenu: () => void;
  }): void {
    const win = opts.winner === 'player';
    const title = opts.winner === null ? '同归于尽' : win ? '胜利！' : '惜败…';
    const emoji = opts.winner === null ? '💥' : win ? '🏆' : '💪';

    this.open(
      'result',
      `
      <div class="panel panel-small">
        <div class="result-emoji">${emoji}</div>
        <h2 class="${win ? 'win' : 'lose'}">${title}</h2>
        <p class="subtitle">难度：${DIFFICULTY_LABEL[opts.difficulty]}</p>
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
