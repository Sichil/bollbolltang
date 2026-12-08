export type SfxName = 'fire' | 'bounce' | 'hit' | 'blast' | 'win' | 'lose' | 'click';

/**
 * 程序化音效（WebAudio 合成），不依赖任何音频文件；
 * 若 public/audio/ 下放了同名 CC0 音频，可在这里映射后自动优先播放文件。
 */
const SOUND_FILES: Partial<Record<SfxName, string>> = {};

export class Sfx {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private buffers = new Map<SfxName, AudioBuffer>();
  private enabled: boolean;
  private started = false;

  constructor(enabled = true) {
    this.enabled = enabled;
  }

  get isEnabled(): boolean {
    return this.enabled;
  }

  setEnabled(on: boolean): void {
    this.enabled = on;
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(on ? 0.55 : 0, this.ctx.currentTime, 0.02);
    }
  }

  /** 需要用户手势后才能创建/恢复 AudioContext。 */
  unlock(): void {
    if (!this.enabled) return;
    if (!this.ctx) {
      const Ctor =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return;
      try {
        this.ctx = new Ctor();
        this.master = this.ctx.createGain();
        this.master.gain.value = 0.55;
        this.master.connect(this.ctx.destination);
        void this.loadFiles();
      } catch {
        // 浏览器禁止/不支持音频时静默降级为无声
        this.ctx = null;
        this.master = null;
        return;
      }
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
    this.started = true;
  }

  private async loadFiles(): Promise<void> {
    const ctx = this.ctx;
    if (!ctx) return;
    const base = import.meta.env.BASE_URL ?? '/';
    for (const [name, file] of Object.entries(SOUND_FILES) as Array<[SfxName, string]>) {
      try {
        const res = await fetch(`${base}${file}`);
        if (!res.ok) continue;
        const buf = await res.arrayBuffer();
        this.buffers.set(name, await ctx.decodeAudioData(buf));
      } catch {
        // 文件缺失就用合成音，静默回退
      }
    }
  }

  private playBuffer(name: SfxName): boolean {
    const buf = this.buffers.get(name);
    if (!buf || !this.ctx || !this.master) return false;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.connect(this.master);
    src.start();
    return true;
  }

  play(name: SfxName): void {
    if (!this.enabled || !this.started) return;
    if (this.playBuffer(name)) return;
    const ctx = this.ctx;
    const master = this.master;
    if (!ctx || !master) return;
    const now = ctx.currentTime;

    const tone = (
      type: OscillatorType,
      from: number,
      to: number,
      duration: number,
      gain: number,
      delay = 0,
    ): void => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(from, now + delay);
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, to), now + delay + duration);
      g.gain.setValueAtTime(0.0001, now + delay);
      g.gain.exponentialRampToValueAtTime(gain, now + delay + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, now + delay + duration);
      osc.connect(g);
      g.connect(master);
      osc.start(now + delay);
      osc.stop(now + delay + duration + 0.02);
    };

    const noise = (duration: number, gain: number, lowpass: number): void => {
      const length = Math.floor(ctx.sampleRate * duration);
      const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i++) {
        data[i] = (Math.random() * 2 - 1) * (1 - i / length);
      }
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = lowpass;
      const g = ctx.createGain();
      g.gain.value = gain;
      src.connect(filter);
      filter.connect(g);
      g.connect(master);
      src.start(now);
    };

    switch (name) {
      case 'fire':
        tone('sawtooth', 220, 60, 0.22, 0.22);
        noise(0.18, 0.16, 1200);
        break;
      case 'bounce':
        tone('triangle', 180, 90, 0.12, 0.14);
        break;
      case 'hit':
        tone('square', 320, 120, 0.18, 0.2);
        noise(0.12, 0.14, 2400);
        break;
      case 'blast':
        tone('sawtooth', 120, 40, 0.42, 0.26);
        noise(0.4, 0.3, 900);
        break;
      case 'win':
        tone('sine', 523, 784, 0.18, 0.2);
        tone('sine', 659, 988, 0.2, 0.2, 0.16);
        tone('sine', 784, 1175, 0.26, 0.2, 0.32);
        break;
      case 'lose':
        tone('sine', 440, 330, 0.22, 0.2);
        tone('sine', 330, 220, 0.3, 0.2, 0.2);
        break;
      case 'click':
        tone('square', 660, 660, 0.05, 0.08);
        break;
      default:
        break;
    }
  }
}
