import { AUDIO_BASE64 } from '../generated/audioData';

type SoundKey = keyof typeof AUDIO_BASE64;

export type MusicMood =
  | 'MENU'
  | 'OVERWORLD'
  | 'URGENT'
  | 'MAGMA_SANCTUARY'
  | 'SUN_TEMPLE'
  | 'CRYSTAL_CAVERN';

interface MoodPattern {
  stepSec: number;
  melody: number[];
  bass: number[];
  leadWave: OscillatorType;
  leadGain: number;
  bassGain: number;
}

const MOOD_PATTERNS: Record<MusicMood, MoodPattern> = {
  MENU: {
    stepSec: 0.29,
    melody: [523.25, 0, 659.25, 783.99, 880, 0, 783.99, 659.25, 587.33, 0, 659.25, 783.99, 659.25, 587.33, 523.25, 0],
    bass: [130.81, 0, 196.0, 0, 146.83, 0, 196.0, 0, 110.0, 0, 164.81, 0, 174.61, 0, 196.0, 0],
    leadWave: 'triangle',
    leadGain: 0.14,
    bassGain: 0.13,
  },
  OVERWORLD: {
    stepSec: 0.23,
    melody: [659.25, 783.99, 880.0, 783.99, 659.25, 587.33, 523.25, 587.33, 659.25, 783.99, 1046.5, 880.0, 783.99, 659.25, 587.33, 392.0],
    bass: [130.81, 130.81, 196.0, 196.0, 110.0, 110.0, 164.81, 164.81, 174.61, 174.61, 130.81, 130.81, 196.0, 196.0, 146.83, 196.0],
    leadWave: 'triangle',
    leadGain: 0.14,
    bassGain: 0.14,
  },
  URGENT: {
    stepSec: 0.165,
    melody: [440.0, 523.25, 659.25, 880.0, 783.99, 659.25, 698.46, 659.25, 587.33, 698.46, 880.0, 783.99, 659.25, 587.33, 523.25, 493.88],
    bass: [110.0, 220.0, 110.0, 220.0, 98.0, 196.0, 98.0, 196.0, 87.31, 174.61, 87.31, 174.61, 82.41, 164.81, 196.0, 164.81],
    leadWave: 'sawtooth',
    leadGain: 0.065,
    bassGain: 0.16,
  },
  MAGMA_SANCTUARY: {
    stepSec: 0.27,
    melody: [293.66, 0, 440.0, 349.23, 293.66, 0, 466.16, 440.0, 329.63, 0, 440.0, 392.0, 349.23, 329.63, 293.66, 0],
    bass: [73.42, 0, 110.0, 73.42, 73.42, 0, 116.54, 110.0, 82.41, 0, 110.0, 98.0, 87.31, 0, 73.42, 0],
    leadWave: 'sawtooth',
    leadGain: 0.055,
    bassGain: 0.18,
  },
  SUN_TEMPLE: {
    stepSec: 0.26,
    melody: [587.33, 739.99, 880.0, 1174.66, 880.0, 739.99, 783.99, 659.25, 587.33, 659.25, 880.0, 1046.5, 987.77, 880.0, 739.99, 659.25],
    bass: [146.83, 0, 220.0, 0, 123.47, 0, 196.0, 0, 146.83, 0, 220.0, 0, 164.81, 0, 220.0, 0],
    leadWave: 'sine',
    leadGain: 0.16,
    bassGain: 0.12,
  },
  CRYSTAL_CAVERN: {
    stepSec: 0.31,
    melody: [659.25, 0, 987.77, 783.99, 1174.66, 0, 987.77, 739.99, 659.25, 0, 1046.5, 880.0, 987.77, 0, 783.99, 659.25],
    bass: [164.81, 0, 0, 246.94, 146.83, 0, 0, 220.0, 130.81, 0, 0, 196.0, 146.83, 0, 220.0, 0],
    leadWave: 'sine',
    leadGain: 0.15,
    bassGain: 0.1,
  },
};

function base64ToArrayBuffer(b64: string): ArrayBuffer {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes.buffer;
}

class HybridAudioSystem {
  private ctx: AudioContext | null = null;
  private sfxGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private muted = false;
  private sfxVolume = 0.85;
  private musicVolume = 0.34;
  private musicMood: MusicMood = 'MENU';
  private musicPaused = false;
  private musicStep = 0;
  private musicNextNoteTime = 0;
  private musicTimerId: number | null = null;
  private readonly buffers = new Map<SoundKey, AudioBuffer>();
  private preloadStarted = false;

  unlock(): void {
    if (typeof window === 'undefined') {
      return;
    }
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
        this.sfxGain = this.ctx.createGain();
        this.sfxGain.gain.value = this.muted ? 0 : this.sfxVolume;
        this.sfxGain.connect(this.ctx.destination);

        this.musicGain = this.ctx.createGain();
        this.musicGain.gain.value =
          this.muted || this.musicPaused ? 0 : this.musicVolume;
        this.musicGain.connect(this.ctx.destination);
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    if (this.ctx && !this.preloadStarted) {
      this.preloadStarted = true;
      void this.decodeEmbeddedAll(this.ctx);
    }
    this.ensureMusicLoop();
  }

  private ensureMusicLoop(): void {
    if (typeof window === 'undefined' || this.musicTimerId !== null) return;
    this.musicTimerId = window.setInterval(() => {
      this.tickMusicScheduler();
    }, 110);
  }

  private tickMusicScheduler(): void {
    const ctx = this.ctx;
    const bus = this.musicGain;
    if (
      !ctx ||
      !bus ||
      ctx.state !== 'running' ||
      this.muted ||
      this.musicPaused ||
      this.musicVolume <= 0.005
    ) {
      return;
    }

    const pattern = MOOD_PATTERNS[this.musicMood];
    if (this.musicNextNoteTime < ctx.currentTime) {
      this.musicNextNoteTime = ctx.currentTime + 0.04;
    }

    while (this.musicNextNoteTime < ctx.currentTime + 0.22) {
      const idx = this.musicStep % pattern.melody.length;
      const melFreq = pattern.melody[idx];
      const bassFreq = pattern.bass[idx];
      const noteTime = this.musicNextNoteTime;

      if (melFreq > 0) {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = pattern.leadWave;
        osc.frequency.setValueAtTime(melFreq, noteTime);
        g.gain.setValueAtTime(0.001, noteTime);
        g.gain.linearRampToValueAtTime(pattern.leadGain, noteTime + 0.018);
        g.gain.exponentialRampToValueAtTime(
          0.001,
          noteTime + pattern.stepSec * 0.85,
        );
        osc.connect(g);
        g.connect(bus);
        osc.start(noteTime);
        osc.stop(noteTime + pattern.stepSec * 0.9);
      }

      if (bassFreq > 0) {
        const bOsc = ctx.createOscillator();
        const bg = ctx.createGain();
        bOsc.type = 'sine';
        bOsc.frequency.setValueAtTime(bassFreq, noteTime);
        bg.gain.setValueAtTime(0.001, noteTime);
        bg.gain.linearRampToValueAtTime(pattern.bassGain, noteTime + 0.015);
        bg.gain.exponentialRampToValueAtTime(
          0.001,
          noteTime + pattern.stepSec * 0.9,
        );
        bOsc.connect(bg);
        bg.connect(bus);
        bOsc.start(noteTime);
        bOsc.stop(noteTime + pattern.stepSec * 0.95);
      }

      this.musicNextNoteTime += pattern.stepSec;
      this.musicStep += 1;
    }
  }

  private async decodeEmbeddedAll(ctx: AudioContext): Promise<void> {
    const entries = Object.entries(AUDIO_BASE64) as [SoundKey, string][];
    await Promise.all(
      entries.map(async ([key, b64]) => {
        try {
          const decoded = await ctx.decodeAudioData(base64ToArrayBuffer(b64));
          this.buffers.set(key, decoded);
        } catch {
          // Keep procedural oscillator fallback silently
        }
      }),
    );
  }

  private syncBusGains(): void {
    if (this.sfxGain) {
      this.sfxGain.gain.value = this.muted ? 0 : this.sfxVolume;
    }
    if (this.musicGain) {
      this.musicGain.gain.value =
        this.muted || this.musicPaused ? 0 : this.musicVolume;
    }
  }

  isMuted(): boolean {
    return this.muted;
  }

  toggleMute(): boolean {
    this.muted = !this.muted;
    this.syncBusGains();
    return this.muted;
  }

  setMuted(value: boolean): void {
    this.muted = value;
    this.syncBusGains();
  }

  getSfxVolume(): number {
    return this.sfxVolume;
  }

  setSfxVolume(vol: number): void {
    this.sfxVolume = Math.max(0, Math.min(1, vol));
    this.syncBusGains();
  }

  getMusicVolume(): number {
    return this.musicVolume;
  }

  setMusicVolume(vol: number): void {
    this.musicVolume = Math.max(0, Math.min(1, vol));
    this.syncBusGains();
  }

  setMusicContext(mood: MusicMood): void {
    if (this.musicMood === mood) return;
    this.musicMood = mood;
    this.musicStep = 0;
  }

  setMusicPaused(paused: boolean): void {
    this.musicPaused = paused;
    this.syncBusGains();
  }

  private playBufferOrFallback(
    key: SoundKey,
    fallback: (ctx: AudioContext) => void,
    playbackRate = 1.0,
  ): void {
    if (this.muted || this.sfxVolume <= 0.005) return;
    this.unlock();
    const ctx = this.ctx;
    if (!ctx) return;

    const buf = this.buffers.get(key);
    if (buf) {
      const src = ctx.createBufferSource();
      const gain = ctx.createGain();
      gain.gain.value = 0.48;
      src.buffer = buf;
      src.playbackRate.value = playbackRate;
      src.connect(gain);
      gain.connect(this.sfxGain ?? ctx.destination);
      src.start();
      return;
    }

    fallback(ctx);
  }

  private synthSweep(ctx: AudioContext, f0: number, f1: number, dur: number, vol = 0.16): void {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(f0, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, f1), now + dur);
    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    osc.connect(gain);
    gain.connect(this.sfxGain ?? ctx.destination);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }

  playHatThrow(): void {
    this.playBufferOrFallback('hat_throw', (c) => this.synthSweep(c, 280, 840, 0.24));
  }

  playHatKick(): void {
    this.playBufferOrFallback('hat_kick', (c) => this.synthSweep(c, 420, 1180, 0.14, 0.18));
  }

  playPortalWarp(): void {
    this.playBufferOrFallback('portal_warp', (c) => this.synthSweep(c, 290, 990, 0.48, 0.18));
  }

  playRelicPickup(): void {
    this.playBufferOrFallback('relic_pickup', (c) => this.synthSweep(c, 523, 1046, 0.36, 0.18));
  }

  playBoulderSmash(): void {
    this.playBufferOrFallback('boulder_smash', (c) => this.synthSweep(c, 160, 42, 0.28, 0.22));
  }

  playCrystalChime(pitchRate = 1.0): void {
    this.playBufferOrFallback(
      'crystal_chime',
      (c) => this.synthSweep(c, 740 * pitchRate, 1120 * pitchRate, 0.32, 0.16),
      pitchRate,
    );
  }

  playGeyserBoost(): void {
    this.playBufferOrFallback('geyser_boost', (c) => this.synthSweep(c, 240, 1120, 0.3, 0.16));
  }

  playChop(): void {
    this.playBufferOrFallback('chop', (c) => this.synthSweep(c, 240, 85, 0.07, 0.2));
  }

  playSizzle(): void {
    this.playBufferOrFallback('sizzle', (c) => this.synthSweep(c, 1200, 700, 0.15, 0.08));
  }

  playTacoDeliver(): void {
    this.playBufferOrFallback('taco_deliver', (c) => {
      [523.25, 659.25, 783.99].forEach((f, idx) => {
        const start = c.currentTime + idx * 0.07;
        const osc = c.createOscillator();
        const gain = c.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(f, start);
        gain.gain.setValueAtTime(0.15, start);
        gain.gain.exponentialRampToValueAtTime(0.001, start + 0.2);
        osc.connect(gain);
        gain.connect(this.sfxGain ?? c.destination);
        osc.start(start);
        osc.stop(start + 0.22);
      });
    });
  }

  playPterodactylAlert(): void {
    this.playBufferOrFallback('pterodactyl_alert', (c) => this.synthSweep(c, 1320, 560, 0.38));
  }

  playLaserBlast(): void {
    this.playBufferOrFallback('laser_blast', (c) => this.synthSweep(c, 180, 1400, 0.65, 0.22));
  }

  playDash(): void {
    this.playBufferOrFallback('dash', (c) => this.synthSweep(c, 420, 920, 0.14, 0.12));
  }

  playCharge(): void {
    this.playBufferOrFallback('charge', (c) => this.synthSweep(c, 150, 70, 0.22, 0.15));
  }

  playFlame(): void {
    this.playBufferOrFallback('flame', (c) => this.synthSweep(c, 320, 140, 0.24, 0.12));
  }

  playExtinguish(): void {
    this.playBufferOrFallback('extinguish', (c) => this.synthSweep(c, 520, 880, 0.16, 0.12));
  }

  playMutate(): void {
    this.playBufferOrFallback('mutate', (c) => this.synthSweep(c, 330, 990, 0.3, 0.15));
  }

  playPuzzleUnlock(): void {
    this.playBufferOrFallback('puzzle_unlock', (c) => this.synthSweep(c, 523, 1046, 0.26, 0.15));
  }

  playDefeatExplosion(): void {
    this.playBufferOrFallback('explosion', (c) => this.synthSweep(c, 120, 32, 0.7, 0.25));
  }

  playUiClick(): void {
    this.playBufferOrFallback('ui_click', (c) => this.synthSweep(c, 640, 880, 0.06, 0.1));
  }
}

export const audioSystem = new HybridAudioSystem();
