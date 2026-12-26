import type { SoundEvent } from './soundEngineTypes';

class SoundEngine {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private enabled = true;
  private volume = 0.75;

  setConfig(enabled: boolean, volume: number) {
    this.enabled = enabled;
    this.volume = Math.max(0, Math.min(1, volume));
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const Ctor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (!Ctor) return null;
      this.ctx = new Ctor();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    if (!this.noiseBuffer && this.ctx) {
      const sampleRate = this.ctx.sampleRate;
      const len = Math.floor(sampleRate * 0.08);
      const buf = this.ctx.createBuffer(1, len, sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (sampleRate * 0.014));
      }
      this.noiseBuffer = buf;
    }
    return this.ctx;
  }

  private playWoodTap(
    ctx: AudioContext,
    delay: number,
    freq: number,
    endFreq: number,
    duration: number,
    gainScale: number,
    bandpassFreq: number
  ) {
    const start = ctx.currentTime + delay;
    const vol = this.volume * gainScale;

    // Resonant wood body
    const osc = ctx.createOscillator();
    const oscGain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, start);
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), start + duration);

    oscGain.gain.setValueAtTime(0.0001, start);
    oscGain.gain.linearRampToValueAtTime(vol * 0.55, start + 0.003);
    oscGain.gain.exponentialRampToValueAtTime(0.0001, start + duration);

    osc.connect(oscGain);
    oscGain.connect(ctx.destination);
    osc.start(start);
    osc.stop(start + duration + 0.01);

    // Filtered percussive transient
    if (this.noiseBuffer) {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;

      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(bandpassFreq, start);
      filter.Q.setValueAtTime(1.8, start);

      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(vol * 0.45, start);
      nGain.gain.exponentialRampToValueAtTime(0.0001, start + 0.035);

      src.connect(filter);
      filter.connect(nGain);
      nGain.connect(ctx.destination);
      src.start(start);
    }
  }

  play(event: SoundEvent) {
    if (!this.enabled || this.volume <= 0.01) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    switch (event) {
      case 'move':
        this.playWoodTap(ctx, 0, 260, 115, 0.055, 0.72, 1150);
        break;
      case 'capture':
        this.playWoodTap(ctx, 0, 360, 120, 0.065, 0.9, 1750);
        this.playWoodTap(ctx, 0.018, 220, 95, 0.05, 0.5, 900);
        break;
      case 'castle':
        this.playWoodTap(ctx, 0, 250, 115, 0.05, 0.68, 1100);
        this.playWoodTap(ctx, 0.07, 290, 125, 0.055, 0.72, 1300);
        break;
      case 'check': {
        this.playWoodTap(ctx, 0, 310, 130, 0.07, 0.85, 1600);
        const start = ctx.currentTime;
        const ping = ctx.createOscillator();
        const pGain = ctx.createGain();
        ping.type = 'sine';
        ping.frequency.setValueAtTime(660, start);
        ping.frequency.exponentialRampToValueAtTime(520, start + 0.14);
        pGain.gain.setValueAtTime(this.volume * 0.16, start);
        pGain.gain.exponentialRampToValueAtTime(0.0001, start + 0.15);
        ping.connect(pGain);
        pGain.connect(ctx.destination);
        ping.start(start);
        ping.stop(start + 0.16);
        break;
      }
      case 'promote': {
        this.playWoodTap(ctx, 0, 290, 140, 0.06, 0.7, 1350);
        const start = ctx.currentTime + 0.025;
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(523.25, start);
        osc.frequency.setValueAtTime(659.25, start + 0.065);
        g.gain.setValueAtTime(this.volume * 0.22, start);
        g.gain.exponentialRampToValueAtTime(0.0001, start + 0.22);
        osc.connect(g);
        g.connect(ctx.destination);
        osc.start(start);
        osc.stop(start + 0.24);
        break;
      }
      case 'gameEnd': {
        const start = ctx.currentTime;
        [392, 493.88, 587.33].forEach((freq, i) => {
          const osc = ctx.createOscillator();
          const g = ctx.createGain();
          osc.type = 'triangle';
          osc.frequency.setValueAtTime(freq, start + i * 0.045);
          g.gain.setValueAtTime(0.0001, start + i * 0.045);
          g.gain.linearRampToValueAtTime(this.volume * 0.14, start + i * 0.045 + 0.015);
          g.gain.exponentialRampToValueAtTime(0.0001, start + i * 0.045 + 0.35);
          osc.connect(g);
          g.connect(ctx.destination);
          osc.start(start + i * 0.045);
          osc.stop(start + i * 0.045 + 0.38);
        });
        break;
      }
      case 'illegal':
        this.playWoodTap(ctx, 0, 140, 75, 0.05, 0.45, 420);
        break;
    }
  }
}

export const soundEngine = new SoundEngine();
