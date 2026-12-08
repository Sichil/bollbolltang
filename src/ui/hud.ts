import type { Match } from '../game/match';
import type { Side } from '../game/types';

export type HudAction =
  | 'left'
  | 'right'
  | 'moveEnd'
  | 'angleUp'
  | 'angleDown'
  | 'fire'
  | 'fireStart'
  | 'fireEnd'
  | 'restart'
  | 'pause'
  | 'sound';

const TEMPLATE = `
  <div class="hud-tools">
    <button class="hud-icon" data-act="sound" aria-label="音效开关" title="音效开关">♪</button>
    <button class="hud-icon" data-act="pause" aria-label="暂停" title="暂停 / 继续 (P)">⏸</button>
    <button class="hud-icon" data-act="restart" aria-label="重开" title="重开 (R)">⟳</button>
  </div>
  <header class="hud-top">
    <div class="fighter-card" data-side="player">
      <div class="fighter-line"><span class="fighter-name">你</span><span class="fighter-hp">100</span></div>
      <div class="hp-track"><i class="hp-fill"></i></div>
    </div>
    <div class="hud-center">
      <div class="wind-badge" title="风向与风力">
        <span class="wind-arrow">→</span>
        <span class="wind-value">0</span>
        <small>风</small>
      </div>
      <div class="round-info">
        <span class="round">回合 1</span>
        <span class="dot">·</span>
        <span class="timer">35s</span>
      </div>
    </div>
    <div class="fighter-card" data-side="ai">
      <div class="fighter-line"><span class="fighter-name">对手</span><span class="fighter-hp">100</span></div>
      <div class="hp-track"><i class="hp-fill"></i></div>
    </div>
  </header>

  <div class="turn-banner" aria-hidden="true"></div>

  <footer class="hud-bottom">
    <div class="control-group aim-group">
      <button class="btn-round" data-act="angleDown" aria-label="角度减小">◀</button>
      <div class="readout">
        <b class="angle">45°</b>
        <small>角度</small>
      </div>
      <button class="btn-round" data-act="angleUp" aria-label="角度增大">▶</button>
    </div>

    <div class="meter-group">
      <div class="meter power-meter" title="力度">
        <i class="power-fill"></i>
        <span class="meter-label power-label">力度 0</span>
      </div>
      <div class="meter move-meter" title="移动距离">
        <i class="move-fill"></i>
        <span class="meter-label move-label">移动</span>
      </div>
    </div>

    <div class="control-group move-group">
      <button class="btn-move" data-act="left" aria-label="向左移动">◀</button>
      <button class="btn-move" data-act="right" aria-label="向右移动">▶</button>
    </div>

    <button class="btn-fire" data-act="fire">按住蓄力</button>
  </footer>
`;

export class Hud {
  private root: HTMLElement;
  private els: {
    playerCard: HTMLElement;
    aiCard: HTMLElement;
    playerHp: HTMLElement;
    aiHp: HTMLElement;
    playerFill: HTMLElement;
    aiFill: HTMLElement;
    windArrow: HTMLElement;
    windValue: HTMLElement;
    round: HTMLElement;
    timer: HTMLElement;
    angle: HTMLElement;
    powerFill: HTMLElement;
    powerLabel: HTMLElement;
    moveFill: HTMLElement;
    fire: HTMLButtonElement;
    banner: HTMLElement;
    sound: HTMLButtonElement;
  };
  private handler: (a: HudAction) => void = () => {};
  private holdMove: 'left' | 'right' | null = null;
  private cache = new Map<string, string>();
  private bannerTimer = 0;

  constructor(root: HTMLElement) {
    this.root = root;
    root.innerHTML = TEMPLATE;
    const q = <T extends HTMLElement>(sel: string): T => {
      const el = root.querySelector(sel);
      if (!el) throw new Error(`HUD 缺少元素: ${sel}`);
      return el as T;
    };
    this.els = {
      playerCard: q('[data-side="player"]'),
      aiCard: q('[data-side="ai"]'),
      playerHp: q('[data-side="player"] .fighter-hp'),
      aiHp: q('[data-side="ai"] .fighter-hp'),
      playerFill: q('[data-side="player"] .hp-fill'),
      aiFill: q('[data-side="ai"] .hp-fill'),
      windArrow: q('.wind-arrow'),
      windValue: q('.wind-value'),
      round: q('.round'),
      timer: q('.timer'),
      angle: q('.angle'),
      powerFill: q('.power-fill'),
      powerLabel: q('.power-label'),
      moveFill: q('.move-fill'),
      fire: q('.btn-fire'),
      banner: q('.turn-banner'),
      sound: q('[data-act="sound"]'),
    };

    root.addEventListener('pointerdown', (ev) => {
      const target = (ev.target as HTMLElement).closest('[data-act]') as HTMLElement | null;
      if (!target) return;
      const act = target.dataset.act as HudAction | undefined;
      if (!act) return;
      ev.preventDefault();
      if (act === 'fire') {
        target.classList.add('is-holding');
        this.handler('fireStart');
        return;
      }
      if (act === 'left' || act === 'right') this.holdMove = act;
      this.handler(act);
    });

    const endHold = (): void => {
      if (this.els.fire.classList.contains('is-holding')) {
        this.els.fire.classList.remove('is-holding');
        this.handler('fireEnd');
      }
      if (this.holdMove) {
        this.holdMove = null;
        this.handler('moveEnd');
      }
    };
    root.addEventListener('pointerup', endHold);
    root.addEventListener('pointercancel', endHold);
    root.addEventListener('pointerleave', endHold);
    window.addEventListener('blur', endHold);

    // 按下的按钮给一点视觉反馈
    root.addEventListener('pointerdown', (ev) => {
      const target = (ev.target as HTMLElement).closest('button');
      if (target) target.classList.add('is-active');
    });
    window.addEventListener('pointerup', () => {
      root.querySelectorAll('button.is-active').forEach((b) => b.classList.remove('is-active'));
    });
  }

  onAction(fn: (a: HudAction) => void): void {
    this.handler = fn;
  }

  setSoundOn(on: boolean): void {
    this.els.sound.textContent = on ? '♪' : '✕';
    this.els.sound.classList.toggle('is-off', !on);
  }

  showBanner(text: string): void {
    const el = this.els.banner;
    el.textContent = text;
    el.classList.remove('is-visible');
    void el.offsetWidth;
    el.classList.add('is-visible');
    window.clearTimeout(this.bannerTimer);
    this.bannerTimer = window.setTimeout(() => el.classList.remove('is-visible'), 1400);
  }

  private set(key: string, value: string, apply: (v: string) => void): void {
    if (this.cache.get(key) === value) return;
    this.cache.set(key, value);
    apply(value);
  }

  update(match: Match, dtMs: number): void {
    const st = match.state;
    const active: Side = st.turn;
    const info = active === 'player' ? st.player : st.ai;

    this.root.dataset.phase = st.phase;
    this.root.dataset.turn = st.turn;

    this.set('php', String(Math.round(st.player.hp)), (v) => {
      this.els.playerHp.textContent = v;
    });
    this.set('ahp', String(Math.round(st.ai.hp)), (v) => {
      this.els.aiHp.textContent = v;
    });
    const php = Math.max(0, st.player.hp / st.player.maxHp) * 100;
    const ahp = Math.max(0, st.ai.hp / st.ai.maxHp) * 100;
    this.set('phpw', php.toFixed(1), (v) => {
      this.els.playerFill.style.width = `${v}%`;
    });
    this.set('ahpw', ahp.toFixed(1), (v) => {
      this.els.aiFill.style.width = `${v}%`;
    });

    const wind = Math.round(st.wind);
    this.set('wind', String(wind), () => {
      this.els.windValue.textContent = String(Math.abs(wind));
      this.els.windArrow.textContent = wind >= 0 ? '→' : '←';
    });
    this.set('round', String(st.round), (v) => {
      this.els.round.textContent = `回合 ${v}`;
    });
    const seconds = Math.ceil(st.turnTimeLeftMs / 1000);
    this.set('timer', String(seconds), (v) => {
      this.els.timer.textContent = `${v}s`;
      this.els.timer.classList.toggle('is-urgent', Number(v) <= 8);
    });

    this.set('angle', String(Math.round(info.angleDeg)), (v) => {
      this.els.angle.textContent = `${v}°`;
    });
    const power = Math.round(info.power);
    this.set('power', String(power), (v) => {
      this.els.powerFill.style.width = `${v}%`;
      this.els.powerLabel.textContent = `力度 ${v}`;
    });
    const moveRatio = Math.max(0, st.moveLeftMs / match.cfg.fighter.moveBudgetMs) * 100;
    this.set('move', moveRatio.toFixed(0), (v) => {
      this.els.moveFill.style.width = `${v}%`;
    });

    this.els.playerCard.classList.toggle('is-active', active === 'player');
    this.els.aiCard.classList.toggle('is-active', active === 'ai');
    this.els.playerCard.classList.toggle('is-dead', st.player.hp <= 0);
    this.els.aiCard.classList.toggle('is-dead', st.ai.hp <= 0);

    const playerCanAct =
      st.turn === 'player' && (st.phase === 'aiming' || st.phase === 'charging');
    const fireLabel =
      st.phase === 'charging' ? '松手发射' : st.turn === 'ai' ? '对手回合' : '按住蓄力';
    this.set('fire', fireLabel, (v) => {
      this.els.fire.textContent = v;
    });
    this.els.fire.disabled = !playerCanAct && st.phase !== 'charging';
    this.root.classList.toggle('is-ai-turn', st.turn === 'ai');

    void dtMs;
  }
}
