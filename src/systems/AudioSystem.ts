import { AUDIO_BASE64 } from '../generated/audioData';

type SoundKey = keyof typeof AUDIO_BASE64;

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
  private muted = false;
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
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    if (this.ctx && !this.preloadStarted) {
      this.preloadStarted = true;
      void this.decodeEmbeddedAll(this.ctx);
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

  isMuted(): boolean {
    return this.muted;
  }

  toggleMute(): boolean {
    this.muted = !this.muted;
    return this.muted;
  }

  setMuted(value: boolean): void {
    this.muted = value;
  }

  private playBufferOrFallback(
    key: SoundKey,
    fallback: (ctx: AudioContext) => void,
    playbackRate = 1.0,
  ): void {
    if (this.muted) return;
    this.unlock();
    const ctx = this.ctx;
    if (!ctx) return;

    const buf = this.buffers.get(key);
    if (buf) {
      const src = ctx.createBufferSource();
      const gain = ctx.createGain();
      gain.gain.value = 0.42;
      src.buffer = buf;
      src.playbackRate.value = playbackRate;
      src.connect(gain);
      gain.connect(ctx.destination);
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
    gain.connect(ctx.destination);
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
        gain.connect(c.destination);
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
