import type { Match } from '../game/match';
import type { Camera } from '../render/camera';
import type { Hud, HudAction } from '../ui/hud';

export interface ControlsOptions {
  match: Match;
  hud: Hud;
  camera: Camera;
  canvas: HTMLCanvasElement;
  onPause: () => void;
  onRestart: () => void;
  onSound: () => void;
  onFirstGesture: () => void;
}

const AIM_RATE = 34; // 度/秒（按住方向键时）

/** 键盘 + 指针/触屏输入，统一转成 Match 的动作。 */
export class Controls {
  private aim = 0;
  private moveDir: -1 | 0 | 1 = 0;
  private charging = false;
  private dragging = false;
  private off: Array<() => void> = [];

  constructor(private opts: ControlsOptions) {
    this.bindKeyboard();
    this.bindPointer();
    this.bindHud();
  }

  private on<K extends keyof WindowEventMap>(
    target: Window | HTMLElement,
    type: K,
    fn: (ev: WindowEventMap[K]) => void,
    options?: AddEventListenerOptions,
  ): void {
    target.addEventListener(type, fn as EventListener, options);
    this.off.push(() => target.removeEventListener(type, fn as EventListener, options));
  }

  private bindKeyboard(): void {
    const { match } = this.opts;

    this.on(window, 'keydown', (ev) => {
      if (ev.target instanceof HTMLInputElement || ev.target instanceof HTMLTextAreaElement) return;
      switch (ev.key) {
        case 'ArrowUp':
        case 'w':
        case 'W':
          ev.preventDefault();
          this.aim = 1;
          break;
        case 'ArrowDown':
        case 's':
        case 'S':
          ev.preventDefault();
          this.aim = -1;
          break;
        case 'ArrowLeft':
        case 'a':
        case 'A':
          this.setMove(-1);
          break;
        case 'ArrowRight':
        case 'd':
        case 'D':
          this.setMove(1);
          break;
        case ' ':
        case 'Spacebar':
          ev.preventDefault();
          if (!this.charging) {
            this.charging = true;
            match.startCharge();
          }
          break;
        case 'p':
        case 'P':
        case 'Escape':
          this.opts.onPause();
          break;
        case 'r':
        case 'R':
          this.opts.onRestart();
          break;
        case 'm':
        case 'M':
          this.opts.onSound();
          break;
        default:
          break;
      }
      this.opts.onFirstGesture();
    });

    this.on(window, 'keyup', (ev) => {
      switch (ev.key) {
        case 'ArrowUp':
        case 'w':
        case 'W':
          if (this.aim > 0) this.aim = 0;
          break;
        case 'ArrowDown':
        case 's':
        case 'S':
          if (this.aim < 0) this.aim = 0;
          break;
        case 'ArrowLeft':
        case 'a':
        case 'A':
          if (this.moveDir < 0) this.setMove(0);
          break;
        case 'ArrowRight':
        case 'd':
        case 'D':
          if (this.moveDir > 0) this.setMove(0);
          break;
        case ' ':
        case 'Spacebar':
          if (this.charging) {
            this.charging = false;
            this.opts.match.releaseCharge();
          }
          break;
        default:
          break;
      }
    });

    this.on(window, 'blur', () => {
      this.aim = 0;
      this.setMove(0);
      if (this.charging) {
        this.charging = false;
        this.opts.match.releaseCharge();
      }
    });
  }

  private setMove(dir: -1 | 0 | 1): void {
    this.moveDir = dir;
    this.opts.match.setMove(dir);
  }

  private bindPointer(): void {
    const { canvas, camera, match } = this.opts;

    const applyAngle = (ev: PointerEvent): void => {
      if (!match.state.turn || match.state.turn !== 'player') return;
      const rect = canvas.getBoundingClientRect();
      const p = camera.toWorld(ev.clientX, ev.clientY, rect);
      const f = match.state.player;
      const dx = Math.abs(p.x - f.x);
      const dy = f.y - 12 - p.y;
      const deg = (Math.atan2(dy, Math.max(dx, 4)) * 180) / Math.PI;
      match.setAngle(deg);
    };

    this.on(canvas, 'pointerdown', (ev) => {
      this.opts.onFirstGesture();
      if (ev.pointerType === 'mouse' && ev.button !== 0) return;
      this.dragging = true;
      try {
        canvas.setPointerCapture(ev.pointerId);
      } catch {
        // 某些浏览器不支持，忽略
      }
      applyAngle(ev);
    });

    this.on(canvas, 'pointermove', (ev) => {
      if (!this.dragging) return;
      applyAngle(ev);
    });

    const endDrag = (): void => {
      this.dragging = false;
    };
    this.on(canvas, 'pointerup', endDrag);
    this.on(canvas, 'pointercancel', endDrag);

    this.on(canvas, 'contextmenu', (ev) => ev.preventDefault());
  }

  private bindHud(): void {
    const { match } = this.opts;
    this.opts.hud.onAction((a: HudAction) => {
      this.opts.onFirstGesture();
      switch (a) {
        case 'left':
          this.setMove(-1);
          break;
        case 'right':
          this.setMove(1);
          break;
        case 'moveEnd':
          this.setMove(0);
          break;
        case 'angleUp':
          match.adjustAngle(3);
          break;
        case 'angleDown':
          match.adjustAngle(-3);
          break;
        case 'fireStart':
          match.startCharge();
          break;
        case 'fireEnd':
          match.releaseCharge();
          break;
        case 'restart':
          this.opts.onRestart();
          break;
        case 'pause':
          this.opts.onPause();
          break;
        case 'sound':
          this.opts.onSound();
          break;
        default:
          break;
      }
    });
  }

  update(dtMs: number): void {
    if (this.aim === 0) return;
    this.opts.match.adjustAngle((this.aim * AIM_RATE * dtMs) / 1000);
  }

  dispose(): void {
    for (const fn of this.off) fn();
    this.off = [];
  }
}
