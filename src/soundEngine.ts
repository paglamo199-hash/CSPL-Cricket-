import type {DeliveryKind} from './types.ts';

/**
 * 100% procedural Web Audio API sound synthesizer for live cricket scoring feedback.
 */
export class CricketSoundEngine {
  private ctx: AudioContext | null = null;
  private _muted = false;

  get muted(): boolean {
    return this._muted;
  }

  set muted(value: boolean) {
    this._muted = value;
  }

  private ensureContext(): AudioContext | null {
    if (this._muted) return null;
    if (!this.ctx && typeof window !== 'undefined') {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as {webkitAudioContext?: typeof AudioContext})
          .webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => undefined);
    }
    return this.ctx;
  }

  playTap(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(340, now + 0.045);
    gain.gain.setValueAtTime(0.06, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.055);
  }

  playDelivery(kind: DeliveryKind): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    switch (kind) {
      case 'dot':
        this.playBatCrack(ctx, 0.55);
        break;
      case 'run':
        this.playBatCrack(ctx, 0.78);
        this.playChime(ctx, [523.25, 659.25], 0.06, 0.14);
        break;
      case 'four':
        this.playBatCrack(ctx, 1.0);
        this.playChime(ctx, [523.25, 659.25, 783.99, 1046.5], 0.05, 0.28);
        this.playCrowdSwell(ctx, 0.65, 0.14);
        break;
      case 'six':
        this.playBatCrack(ctx, 1.15);
        this.playChime(
          ctx,
          [523.25, 659.25, 783.99, 1046.5, 1318.5],
          0.06,
          0.36
        );
        this.playCrowdSwell(ctx, 1.15, 0.22);
        break;
      case 'wide':
      case 'noball':
        this.playChime(ctx, [440, 392], 0.09, 0.16);
        break;
      case 'wicket':
        this.playStumpRattle(ctx);
        this.playChime(ctx, [392, 311.13, 261.63], 0.09, 0.26);
        this.playCrowdSwell(ctx, 0.85, 0.18);
        break;
    }
  }

  playMatchWin(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.playChime(
      ctx,
      [523.25, 659.25, 783.99, 1046.5, 1318.5, 1567.98],
      0.08,
      0.45
    );
    this.playCrowdSwell(ctx, 1.5, 0.24);
  }

  private playBatCrack(ctx: AudioContext, intensity: number): void {
    const now = ctx.currentTime;
    const duration = 0.07;
    const sampleCount = Math.floor(ctx.sampleRate * duration);
    const buffer = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < sampleCount; i++) {
      const env = Math.exp((-i / sampleCount) * 14);
      data[i] = (Math.random() * 2 - 1) * env;
    }

    const noise = ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1400, now);
    filter.Q.setValueAtTime(2.4, now);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.24 * intensity, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    noise.start(now);
  }

  private playStumpRattle(ctx: AudioContext): void {
    const now = ctx.currentTime;
    const offsets = [0, 0.045, 0.095];
    const freqs = [920, 740, 1180];
    offsets.forEach((offset, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freqs[idx], now + offset);
      osc.frequency.exponentialRampToValueAtTime(
        freqs[idx] * 0.55,
        now + offset + 0.06
      );
      gain.gain.setValueAtTime(0.22, now + offset);
      gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.075);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + offset);
      osc.stop(now + offset + 0.08);
    });
  }

  private playChime(
    ctx: AudioContext,
    notes: number[],
    spacing: number,
    noteDuration: number
  ): void {
    const start = ctx.currentTime + 0.03;
    notes.forEach((freq, i) => {
      const t = start + i * spacing;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.11, t + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, t + noteDuration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + noteDuration + 0.02);
    });
  }

  private playCrowdSwell(
    ctx: AudioContext,
    duration: number,
    peakGain: number
  ): void {
    const now = ctx.currentTime + 0.05;
    const sampleCount = Math.floor(ctx.sampleRate * duration);
    const buffer = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < sampleCount; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    const noise = ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(950, now);
    filter.Q.setValueAtTime(0.9, now);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(peakGain, now + duration * 0.25);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    noise.start(now);
  }

  dispose(): void {
    if (this.ctx) {
      void this.ctx.close().catch(() => undefined);
      this.ctx = null;
    }
  }
}
