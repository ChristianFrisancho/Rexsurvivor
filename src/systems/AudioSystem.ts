import { GAME_CONFIG } from '../config/gameConfig';
import {
  canPlayDinoVocalization,
  computeDinoVocalizationPitch,
  createVocalCooldownTracker,
  recordDinoVocalization,
  type DinoVocalSpecies,
} from '../domain/atmosphereAndAudioLogic';
import { MUSIC_GROOVES, type MusicGroove } from '../domain/musicGrooves';
import type { ConcertAudioSegment } from '../domain/musicSongs';
import {
  midiToFrequency,
  type InstrumentId,
} from '../domain/musicStudioLogic';
import { AUDIO_BASE64 } from '../generated/audioData';

type SoundKey = keyof typeof AUDIO_BASE64;

export type MusicMood =
  | 'MENU'
  | 'OVERWORLD'
  | 'URGENT'
  | 'DANGER'
  | 'EXTINCTION'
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
  staccato?: number;
  marimba?: boolean;
  echoScreech?: boolean;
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
    stepSec: 0.26, // ~115 BPM upbeat prehistoric marimba + percussive bass
    melody: [659.25, 783.99, 880.0, 783.99, 659.25, 587.33, 523.25, 587.33, 659.25, 783.99, 1046.5, 880.0, 783.99, 659.25, 587.33, 392.0],
    bass: [130.81, 0, 196.0, 130.81, 110.0, 0, 164.81, 110.0, 174.61, 0, 130.81, 174.61, 196.0, 146.83, 196.0, 0],
    leadWave: 'triangle',
    leadGain: 0.15,
    bassGain: 0.15,
    marimba: true,
  },
  URGENT: {
    stepSec: 0.165,
    melody: [440.0, 523.25, 659.25, 880.0, 783.99, 659.25, 698.46, 659.25, 587.33, 698.46, 880.0, 783.99, 659.25, 587.33, 523.25, 493.88],
    bass: [110.0, 220.0, 110.0, 220.0, 98.0, 196.0, 98.0, 196.0, 87.31, 174.61, 87.31, 174.61, 82.41, 164.81, 196.0, 164.81],
    leadWave: 'sawtooth',
    leadGain: 0.065,
    bassGain: 0.16,
  },
  DANGER: {
    stepSec: GAME_CONFIG.atmosphere.pterodactylDanger.musicStepSec, // ~155 BPM tense minor staccato ostinato
    melody: [440.0, 523.25, 622.25, 523.25, 440.0, 659.25, 622.25, 523.25, 415.3, 523.25, 622.25, 698.46, 659.25, 587.33, 523.25, 415.3],
    bass: [110.0, 220.0, 110.0, 220.0, 116.54, 233.08, 110.0, 220.0, 103.83, 207.65, 103.83, 207.65, 98.0, 196.0, 110.0, 164.81],
    leadWave: 'sawtooth',
    leadGain: 0.075,
    bassGain: 0.17,
    staccato: 0.48,
    echoScreech: true,
  },
  EXTINCTION: {
    stepSec: GAME_CONFIG.extinction.musicStepSec,
    melody: [587.33, 880.0, 622.25, 932.33, 587.33, 880.0, 698.46, 1046.5, 587.33, 880.0, 622.25, 932.33, 880.0, 783.99, 698.46, 622.25],
    bass: [73.42, 146.83, 73.42, 146.83, 77.78, 155.56, 73.42, 146.83, 65.41, 130.81, 73.42, 146.83, 87.31, 174.61, 82.41, 164.81],
    leadWave: 'sawtooth',
    leadGain: 0.08,
    bassGain: 0.19,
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
  private baseMusic: HTMLAudioElement | null = null;
  private dangerMusic: HTMLAudioElement | null = null;
  private concertAudio: HTMLAudioElement | null = null;
  private concertPool = new Map<string, HTMLAudioElement>();
  private concertSegments: readonly ConcertAudioSegment[] = [];
  private concertSegmentOffsets: number[] = [];
  private concertSegmentIndex = 0;
  private concertRunId = 0;
  private concertEnded = false;
  private concertPerformanceGain = 1.0;
  private concertPlaying = false;
  private concertPaused = false;
  private readonly buffers = new Map<SoundKey, AudioBuffer>();
  private preloadStarted = false;
  private vocalCooldowns = createVocalCooldownTracker();
  private noiseBuffer: AudioBuffer | null = null;
  private lastRhythmGaspAt = -Infinity;
  private extinctionAlarmTimerId: number | null = null;
  private extinctionActiveNodes: { stop: (when?: number) => void }[] = [];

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
          this.muted || this.musicPaused || this.musicMood !== 'DANGER'
            ? 0
            : this.musicVolume;
        this.musicGain.connect(this.ctx.destination);
      }
    }
    this.ensureFileMusic();
    this.syncBusGains();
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

  private ensureFileMusic(): void {
    if (typeof Audio === 'undefined' || this.baseMusic || this.dangerMusic) return;

    this.baseMusic = new Audio('/audio/Base_Music.wav');
    this.baseMusic.loop = true;
    this.baseMusic.preload = 'auto';

    this.dangerMusic = new Audio('/audio/Frentic_Music.wav');
    this.dangerMusic.loop = true;
    this.dangerMusic.preload = 'auto';
  }

  private getOrCreateConcertAudio(url: string): HTMLAudioElement | null {
    if (typeof Audio === 'undefined') return null;
    let audio = this.concertPool.get(url);
    if (!audio) {
      audio = new Audio(url);
      audio.loop = false;
      audio.preload = 'auto';
      this.concertPool.set(url, audio);
    }
    return audio;
  }

  prepareConcertTrack(url: string): void {
    this.prepareConcertPlaylist([{ url, durationSec: 0 }]);
  }

  prepareConcertPlaylist(segments: readonly ConcertAudioSegment[]): void {
    this.unlock();
    this.stopConcertTrack();
    if (segments.length === 0) return;

    this.concertSegments = segments;
    this.concertSegmentOffsets = [];
    let offset = 0;
    for (const seg of segments) {
      this.concertSegmentOffsets.push(offset);
      offset += seg.durationSec;
    }
    this.concertSegmentIndex = 0;
    this.concertEnded = false;

    const targetVol = this.muted
      ? 0
      : Math.min(1, Math.max(0.18, this.musicVolume * 1.65));
    const seenUrls = new Set<string>();
    for (const seg of segments) {
      if (seenUrls.has(seg.url)) continue;
      seenUrls.add(seg.url);
      const audio = this.getOrCreateConcertAudio(seg.url);
      if (!audio) continue;
      audio.onended = null;
      audio.pause();
      audio.currentTime = 0;
      audio.volume = 0;
      void audio
        .play()
        .then(() => {
          if (!this.concertPlaying && this.concertPool.get(seg.url) === audio) {
            audio.pause();
            audio.currentTime = 0;
          }
          audio.volume = this.muted ? 0 : targetVol;
        })
        .catch(() => {
          audio.volume = this.muted ? 0 : targetVol;
        });
    }
  }

  startConcertTrack(url: string): void {
    this.startConcertPlaylist([{ url, durationSec: 0 }]);
  }

  startConcertPlaylist(segments: readonly ConcertAudioSegment[]): void {
    if (segments.length === 0) return;
    this.unlock();
    this.stopConcertTrack();
    const runId = ++this.concertRunId;
    this.concertSegments = segments;
    this.concertSegmentOffsets = [];
    let offset = 0;
    for (const seg of segments) {
      this.concertSegmentOffsets.push(offset);
      offset += seg.durationSec;
    }
    this.concertSegmentIndex = 0;
    this.concertPerformanceGain = 1.0;
    this.concertPlaying = true;
    this.concertPaused = false;
    this.concertEnded = false;
    this.playConcertSegment(0, runId);
  }

  private playConcertSegment(index: number, runId: number): void {
    if (
      this.concertRunId !== runId ||
      !this.concertPlaying ||
      index >= this.concertSegments.length
    ) {
      return;
    }
    for (const audio of this.concertPool.values()) {
      audio.onended = null;
      audio.pause();
    }
    this.concertSegmentIndex = index;
    const seg = this.concertSegments[index];
    const audio = this.getOrCreateConcertAudio(seg.url);
    if (!audio) return;
    this.concertAudio = audio;
    audio.currentTime = 0;
    audio.onended = () => {
      if (this.concertRunId !== runId || !this.concertPlaying) return;
      if (index + 1 < this.concertSegments.length) {
        this.playConcertSegment(index + 1, runId);
      } else {
        this.concertEnded = true;
      }
    };
    this.syncBusGains();
  }

  pauseConcertTrack(): void {
    this.concertPaused = true;
    if (this.concertAudio && !this.concertAudio.paused) {
      this.concertAudio.pause();
    }
  }

  resumeConcertTrack(): void {
    this.concertPaused = false;
    if (
      this.concertPlaying &&
      !this.concertEnded &&
      this.concertAudio &&
      this.concertAudio.paused &&
      !this.concertAudio.ended
    ) {
      this.playConcertAudio(this.concertAudio);
    }
  }

  private playConcertAudio(audio: HTMLAudioElement): void {
    const run = this.concertRunId;
    void audio.play().catch(() => {
      if (this.concertRunId === run && this.concertAudio === audio && !this.concertPaused) {
        // An unavailable recording must not freeze the chart at time zero.
        this.concertEnded = true;
      }
    });
  }

  stopConcertTrack(): void {
    this.concertRunId++;
    this.concertPlaying = false;
    this.concertPaused = false;
    this.concertEnded = false;
    this.concertPerformanceGain = 1.0;
    this.concertAudio = null;
    this.concertSegments = [];
    this.concertSegmentOffsets = [];
    this.concertSegmentIndex = 0;
    for (const audio of this.concertPool.values()) {
      audio.onended = null;
      audio.pause();
      audio.currentTime = 0;
    }
    this.syncBusGains();
  }

  setConcertPerformanceGain(scale: number): void {
    const clamped = Math.max(0, Math.min(1, Number.isFinite(scale) ? scale : 1));
    this.concertPerformanceGain = clamped;
    if (this.concertAudio) {
      this.concertAudio.volume = this.muted
        ? 0
        : Math.min(1, Math.max(0, this.musicVolume * 1.65 * this.concertPerformanceGain));
    }
  }

  isConcertPlaying(): boolean {
    return this.concertPlaying && !this.concertEnded;
  }

  isConcertPaused(): boolean {
    return this.concertPaused;
  }

  getConcertTrackTime(): number | null {
    if (
      !this.concertPlaying ||
      this.concertPaused ||
      this.concertEnded ||
      !this.concertAudio ||
      this.concertAudio.paused ||
      this.concertAudio.ended
    ) {
      return null;
    }
    return (this.concertSegmentOffsets[this.concertSegmentIndex] ?? 0) + this.concertAudio.currentTime;
  }

  private syncMusicPlayback(): void {
    const useConcert = this.concertPlaying;
    // Keep the procedural danger cue only as a fallback when file audio is unavailable.
    const dangerActive =
      this.musicMood === 'DANGER' || this.musicMood === 'EXTINCTION';
    const activeMusic = useConcert
      ? null
      : dangerActive
        ? this.dangerMusic
        : this.baseMusic;
    const shouldPlay = !this.musicPaused && !this.muted;

    const tracks = [this.baseMusic, this.dangerMusic];
    for (const track of tracks) {
      if (!track) continue;
      track.volume = this.musicVolume;
      if (track !== activeMusic || !shouldPlay) {
        track.pause();
      }
    }
    if (activeMusic && shouldPlay && activeMusic.paused) {
      void activeMusic.play().catch((error: unknown) => {
        if (error instanceof Error && error.name === 'NotAllowedError') return;
        console.error('Unable to play game music:', error);
      });
    }

    if (this.concertAudio) {
      this.concertAudio.volume = this.muted
        ? 0
        : Math.min(1, Math.max(0, this.musicVolume * 1.65 * this.concertPerformanceGain));
      if (!useConcert || this.concertPaused) {
        this.concertAudio.pause();
      } else if (
        this.concertAudio.paused &&
        !this.concertAudio.ended &&
        !this.concertEnded
      ) {
        this.playConcertAudio(this.concertAudio);
      }
    }
  }

  private tickMusicScheduler(): void {
    const ctx = this.ctx;
    const bus = this.musicGain;
    const isSynthMood =
      !this.concertPlaying &&
      this.musicMood === 'DANGER' &&
      !this.dangerMusic;
    if (
      !ctx ||
      !bus ||
      !isSynthMood ||
      ctx.state !== 'running' ||
      this.muted ||
      this.musicPaused ||
      this.musicVolume <= 0.005
    ) {
      return;
    }

    const pattern = MOOD_PATTERNS[this.musicMood];
    const isPteroAttack = this.musicMood === 'DANGER';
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
        const noteDur =
          pattern.stepSec * (pattern.staccato ?? (pattern.marimba ? 0.58 : 0.85));
        osc.type = pattern.leadWave;
        osc.frequency.setValueAtTime(melFreq, noteTime);
        g.gain.setValueAtTime(0.001, noteTime);
        g.gain.linearRampToValueAtTime(pattern.leadGain, noteTime + 0.012);
        g.gain.exponentialRampToValueAtTime(0.001, noteTime + noteDur);

        if (isPteroAttack) {
          const filter = ctx.createBiquadFilter();
          filter.type = 'lowpass';
          filter.frequency.setValueAtTime(2800, noteTime);
          filter.frequency.exponentialRampToValueAtTime(920, noteTime + noteDur);
          osc.connect(filter);
          filter.connect(g);
        } else {
          osc.connect(g);
        }
        g.connect(bus);
        osc.start(noteTime);
        osc.stop(noteTime + noteDur + 0.02);

        if (isPteroAttack && idx % 2 === 0) {
          const harm = ctx.createOscillator();
          const hg = ctx.createGain();
          harm.type = 'triangle';
          harm.frequency.setValueAtTime(melFreq * 1.498, noteTime);
          hg.gain.setValueAtTime(0.001, noteTime);
          hg.gain.linearRampToValueAtTime(pattern.leadGain * 0.45, noteTime + 0.01);
          hg.gain.exponentialRampToValueAtTime(0.001, noteTime + noteDur);
          harm.connect(hg);
          hg.connect(bus);
          harm.start(noteTime);
          harm.stop(noteTime + noteDur + 0.02);
        } else if (pattern.marimba) {
          const over = ctx.createOscillator();
          const og = ctx.createGain();
          over.type = 'sine';
          over.frequency.setValueAtTime(melFreq * 2, noteTime);
          og.gain.setValueAtTime(0.001, noteTime);
          og.gain.linearRampToValueAtTime(pattern.leadGain * 0.28, noteTime + 0.006);
          og.gain.exponentialRampToValueAtTime(0.001, noteTime + noteDur * 0.45);
          over.connect(og);
          og.connect(bus);
          over.start(noteTime);
          over.stop(noteTime + noteDur * 0.5);
        }
      }

      if (bassFreq > 0) {
        const bOsc = ctx.createOscillator();
        const bg = ctx.createGain();
        const bassDur = pattern.stepSec * (pattern.staccato ? 0.52 : 0.78);
        bOsc.type = isPteroAttack ? 'sawtooth' : 'sine';
        bOsc.frequency.setValueAtTime(bassFreq * 1.18, noteTime);
        bOsc.frequency.exponentialRampToValueAtTime(bassFreq, noteTime + 0.028);
        bg.gain.setValueAtTime(0.001, noteTime);
        bg.gain.linearRampToValueAtTime(
          isPteroAttack ? pattern.bassGain * 0.65 : pattern.bassGain,
          noteTime + 0.012,
        );
        bg.gain.exponentialRampToValueAtTime(0.001, noteTime + bassDur);
        if (isPteroAttack) {
          const bf = ctx.createBiquadFilter();
          bf.type = 'lowpass';
          bf.frequency.setValueAtTime(520, noteTime);
          bOsc.connect(bf);
          bf.connect(bg);
        } else {
          bOsc.connect(bg);
        }
        bg.connect(bus);
        bOsc.start(noteTime);
        bOsc.stop(noteTime + bassDur + 0.02);
      }

      if (isPteroAttack) {
        // Urgent percussion groove exclusive to Pterodactyl raid combat
        if (idx % 4 === 0) {
          const kick = ctx.createOscillator();
          const kg = ctx.createGain();
          kick.type = 'sine';
          kick.frequency.setValueAtTime(138, noteTime);
          kick.frequency.exponentialRampToValueAtTime(42, noteTime + 0.11);
          kg.gain.setValueAtTime(0.001, noteTime);
          kg.gain.linearRampToValueAtTime(0.24, noteTime + 0.008);
          kg.gain.exponentialRampToValueAtTime(0.001, noteTime + 0.14);
          kick.connect(kg);
          kg.connect(bus);
          kick.start(noteTime);
          kick.stop(noteTime + 0.15);
        }
        if (idx % 4 === 2) {
          const snare = ctx.createBufferSource();
          snare.buffer = this.getOrCreateNoiseBuffer(ctx);
          const bp = ctx.createBiquadFilter();
          bp.type = 'bandpass';
          bp.frequency.setValueAtTime(2200, noteTime);
          const sg = ctx.createGain();
          sg.gain.setValueAtTime(0.11, noteTime);
          sg.gain.exponentialRampToValueAtTime(0.001, noteTime + 0.085);
          snare.connect(bp);
          bp.connect(sg);
          sg.connect(bus);
          snare.start(noteTime);
          snare.stop(noteTime + 0.09);
        }
      }

      if (pattern.echoScreech && (idx === 7 || idx === 15)) {
        const echoOsc = ctx.createOscillator();
        const echoFilter = ctx.createBiquadFilter();
        const echoGain = ctx.createGain();
        echoOsc.type = 'sawtooth';
        echoOsc.frequency.setValueAtTime(idx === 15 ? 1620 : 1380, noteTime);
        echoOsc.frequency.exponentialRampToValueAtTime(840, noteTime + 0.22);
        echoFilter.type = 'bandpass';
        echoFilter.frequency.setValueAtTime(1400, noteTime);
        echoFilter.Q.setValueAtTime(2.4, noteTime);
        echoGain.gain.setValueAtTime(0.001, noteTime);
        echoGain.gain.linearRampToValueAtTime(0.048, noteTime + 0.025);
        echoGain.gain.exponentialRampToValueAtTime(0.001, noteTime + 0.24);
        echoOsc.connect(echoFilter);
        echoFilter.connect(echoGain);
        echoGain.connect(bus);
        echoOsc.start(noteTime);
        echoOsc.stop(noteTime + 0.26);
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
      const usesSynthScheduler =
        !this.concertPlaying &&
        this.musicMood === 'DANGER' &&
        !this.dangerMusic;
      this.musicGain.gain.value =
        this.muted || this.musicPaused || !usesSynthScheduler
          ? 0
          : this.musicVolume;
    }
    this.syncMusicPlayback();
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
    const wasDangerActive =
      this.musicMood === 'DANGER' || this.musicMood === 'EXTINCTION';
    const isDangerActive = mood === 'DANGER' || mood === 'EXTINCTION';
    const enteringExtinction =
      mood === 'EXTINCTION' && this.musicMood !== 'EXTINCTION';
    this.musicMood = mood;
    this.musicStep = this.musicStep % 16;
    if (
      this.dangerMusic &&
      ((!wasDangerActive && isDangerActive) || enteringExtinction)
    ) {
      this.dangerMusic.currentTime = 0;
    } else if (wasDangerActive && !isDangerActive && this.dangerMusic) {
      this.dangerMusic.pause();
      this.dangerMusic.currentTime = 0;
    }
    this.syncBusGains();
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

  playConcertAccent(delay: number): void {
    if (this.muted || this.sfxVolume <= 0.005) return;
    this.unlock();
    const ctx = this.ctx;
    if (!ctx) return;
    // A short, unpitched attack leaves the actual vocal/instrument line audible.
    const start = ctx.currentTime + delay;
    const noise = ctx.createBufferSource();
    noise.buffer = this.getOrCreateNoiseBuffer(ctx);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.035, start);
    gain.gain.exponentialRampToValueAtTime(0.001, start + 0.035);
    noise.connect(gain);
    gain.connect(this.sfxGain ?? ctx.destination);
    noise.start(start);
    noise.stop(start + 0.04);
  }

  playWrongNoteClunk(): void {
    if (this.muted || this.sfxVolume <= 0.005) return;
    this.unlock();
    const ctx = this.ctx;
    if (!ctx) return;
    const now = ctx.currentTime;
    const bus = this.sfxGain ?? ctx.destination;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(420, now);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.09, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);

    const oscA = ctx.createOscillator();
    const oscB = ctx.createOscillator();
    oscA.type = 'triangle';
    oscB.type = 'triangle';
    oscA.frequency.setValueAtTime(195, now);
    oscB.frequency.setValueAtTime(207, now);

    oscA.connect(filter);
    oscB.connect(filter);
    filter.connect(gain);
    gain.connect(bus);
    oscA.start(now);
    oscB.start(now);
    oscA.stop(now + 0.12);
    oscB.stop(now + 0.12);
  }

  playShieldDeflect(graze: boolean): void {
    if (this.muted || this.sfxVolume <= 0.005) return;
    this.unlock();
    const ctx = this.ctx;
    if (!ctx) return;
    const now = ctx.currentTime;
    const bus = this.sfxGain ?? ctx.destination;

    // Crystalline shield ripple
    const shimmer = ctx.createOscillator();
    const sg = ctx.createGain();
    shimmer.type = 'sine';
    shimmer.frequency.setValueAtTime(graze ? 680 : 540, now);
    shimmer.frequency.exponentialRampToValueAtTime(graze ? 1140 : 960, now + 0.11);
    shimmer.frequency.exponentialRampToValueAtTime(graze ? 520 : 320, now + 0.24);
    sg.gain.setValueAtTime(0.001, now);
    sg.gain.linearRampToValueAtTime(graze ? 0.11 : 0.16, now + 0.014);
    sg.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
    shimmer.connect(sg);
    sg.connect(bus);
    shimmer.start(now);
    shimmer.stop(now + 0.28);

    // Rock fracture crack on full meteor impact against shield
    if (!graze) {
      const noise = ctx.createBufferSource();
      noise.buffer = this.getOrCreateNoiseBuffer(ctx);
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1450, now);
      bp.Q.setValueAtTime(1.8, now);
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.001, now);
      ng.gain.linearRampToValueAtTime(0.18, now + 0.008);
      ng.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
      noise.connect(bp);
      bp.connect(ng);
      ng.connect(bus);
      noise.start(now);
      noise.stop(now + 0.2);
    }
  }

  playShieldBreak(): void {
    if (this.muted || this.sfxVolume <= 0.005) return;
    this.unlock();
    const ctx = this.ctx;
    if (!ctx) return;
    const now = ctx.currentTime;
    const bus = this.sfxGain ?? ctx.destination;

    // Dual detuned descending crystalline power-down sweep
    const pairs: [number, number, number][] = [
      [880, 140, 0.19],
      [1320, 210, 0.14],
    ];
    for (const [f0, f1, peak] of pairs) {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(f0, now);
      osc.frequency.exponentialRampToValueAtTime(f1, now + 0.44);
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(peak, now + 0.015);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.46);
      osc.connect(g);
      g.connect(bus);
      osc.start(now);
      osc.stop(now + 0.48);
    }

    // Crisp crystalline shatter noise crackle
    const noise = ctx.createBufferSource();
    noise.buffer = this.getOrCreateNoiseBuffer(ctx);
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(1650, now);
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.001, now);
    ng.gain.linearRampToValueAtTime(0.24, now + 0.01);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
    noise.connect(hp);
    hp.connect(ng);
    ng.connect(bus);
    noise.start(now);
    noise.stop(now + 0.36);
  }

  playMeteorCrash(hpRemaining: number): void {
    if (this.muted || this.sfxVolume <= 0.005) return;
    this.unlock();
    const ctx = this.ctx;
    if (!ctx) return;

    const now = ctx.currentTime;
    const bus = this.sfxGain ?? ctx.destination;

    // Deep sub-bass impact boom
    const sub = ctx.createOscillator();
    const subGain = ctx.createGain();
    sub.type = 'triangle';
    sub.frequency.setValueAtTime(hpRemaining <= 0 ? 140 : 120, now);
    sub.frequency.exponentialRampToValueAtTime(28, now + (hpRemaining <= 0 ? 0.65 : 0.36));
    subGain.gain.setValueAtTime(0.001, now);
    subGain.gain.linearRampToValueAtTime(hpRemaining <= 0 ? 0.45 : 0.32, now + 0.015);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + (hpRemaining <= 0 ? 0.72 : 0.4));
    sub.connect(subGain);
    subGain.connect(bus);
    sub.start(now);
    sub.stop(now + 0.75);

    // Filtered explosion crunch
    const noise = ctx.createBufferSource();
    noise.buffer = this.getOrCreateNoiseBuffer(ctx);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1100, now);
    filter.frequency.exponentialRampToValueAtTime(220, now + 0.32);
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.001, now);
    ng.gain.linearRampToValueAtTime(0.24, now + 0.012);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.36);
    noise.connect(filter);
    filter.connect(ng);
    ng.connect(bus);
    noise.start(now);
    noise.stop(now + 0.38);

    // Urgent damage alert chirp when shields drop low
    if (hpRemaining <= 3 && hpRemaining > 0) {
      const warn = ctx.createOscillator();
      const wg = ctx.createGain();
      warn.type = 'square';
      warn.frequency.setValueAtTime(740, now + 0.08);
      warn.frequency.exponentialRampToValueAtTime(520, now + 0.24);
      wg.gain.setValueAtTime(0.001, now + 0.08);
      wg.gain.linearRampToValueAtTime(0.075, now + 0.1);
      wg.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
      warn.connect(wg);
      wg.connect(bus);
      warn.start(now + 0.08);
      warn.stop(now + 0.28);
    }
  }

  playLaserChargeUp(): void {
    if (this.muted) return;
    this.unlock();
    const ctx = this.ctx;
    if (!ctx) return;

    const now = ctx.currentTime;
    const dur = 1.12;
    const oscSaw = ctx.createOscillator();
    const oscSine = ctx.createOscillator();
    const gain = ctx.createGain();
    oscSaw.type = 'sawtooth';
    oscSaw.frequency.setValueAtTime(140, now);
    oscSaw.frequency.exponentialRampToValueAtTime(780, now + dur);

    oscSine.type = 'sine';
    oscSine.frequency.setValueAtTime(280, now);
    oscSine.frequency.exponentialRampToValueAtTime(1560, now + dur);

    gain.gain.setValueAtTime(0.02, now);
    gain.gain.exponentialRampToValueAtTime(0.18, now + dur * 0.9);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur + 0.04);

    oscSaw.connect(gain);
    oscSine.connect(gain);
    gain.connect(this.sfxGain ?? ctx.destination);
    oscSaw.start(now);
    oscSine.start(now);
    oscSaw.stop(now + dur + 0.05);
    oscSine.stop(now + dur + 0.05);
  }

  playVictoryFanfare(): void {
    if (this.muted) return;
    this.unlock();
    const ctx = this.ctx;
    if (!ctx) return;

    const notes = [523.25, 659.25, 783.99, 987.77, 1046.5, 1318.5];
    notes.forEach((freq, idx) => {
      const start = ctx.currentTime + idx * 0.085;
      const noteDur = idx === notes.length - 1 ? 0.55 : 0.22;
      const oscA = ctx.createOscillator();
      const oscB = ctx.createOscillator();
      const gain = ctx.createGain();

      oscA.type = 'triangle';
      oscA.frequency.setValueAtTime(freq, start);
      oscB.type = 'sine';
      oscB.frequency.setValueAtTime(freq * 1.5, start);

      gain.gain.setValueAtTime(0.14, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + noteDur);

      oscA.connect(gain);
      oscB.connect(gain);
      gain.connect(this.sfxGain ?? ctx.destination);
      oscA.start(start);
      oscB.start(start);
      oscA.stop(start + noteDur + 0.03);
      oscB.stop(start + noteDur + 0.03);
    });
  }

  playMusicalNote(
    midi: number,
    instrument: InstrumentId = 'PIANO',
    velocity = 0.85,
    delay = 0,
  ): void {
    if (this.muted) return;
    this.unlock();
    const ctx = this.ctx;
    if (!ctx) return;

    if (ctx.state === 'suspended') {
      void ctx
        .resume()
        .then(() => {
          this.synthMusicalNoteNow(ctx, midi, instrument, velocity, delay);
        })
        .catch(() => {});
      return;
    }

    this.synthMusicalNoteNow(ctx, midi, instrument, velocity, delay);
  }

  private synthMusicalNoteNow(
    ctx: AudioContext,
    midi: number,
    instrument: InstrumentId,
    velocity: number,
    delay: number,
  ): void {
    const freq = midiToFrequency(midi);
    const now = ctx.currentTime + delay;
    const bus = this.sfxGain ?? ctx.destination;
    const vel = Math.max(0.2, Math.min(1, velocity));

    if (instrument === 'MARIMBA') {
      const fund = ctx.createOscillator();
      const over = ctx.createOscillator();
      const gFund = ctx.createGain();
      const gOver = ctx.createGain();

      fund.type = 'sine';
      fund.frequency.setValueAtTime(freq, now);
      over.type = 'sine';
      over.frequency.setValueAtTime(freq * 4, now);

      gFund.gain.setValueAtTime(0.001, now);
      gFund.gain.linearRampToValueAtTime(0.55 * vel, now + 0.006);
      gFund.gain.exponentialRampToValueAtTime(0.001, now + 0.65);

      gOver.gain.setValueAtTime(0.001, now);
      gOver.gain.linearRampToValueAtTime(0.24 * vel, now + 0.003);
      gOver.gain.exponentialRampToValueAtTime(0.001, now + 0.14);

      fund.connect(gFund);
      over.connect(gOver);
      gFund.connect(bus);
      gOver.connect(bus);
      fund.start(now);
      over.start(now);
      fund.stop(now + 0.68);
      over.stop(now + 0.16);
      return;
    }

    if (instrument === 'GUITAR') {
      const osc = ctx.createOscillator();
      const sub = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();

      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, now);
      sub.type = 'triangle';
      sub.frequency.setValueAtTime(freq, now);

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(Math.min(7200, freq * 7.5), now);
      filter.frequency.exponentialRampToValueAtTime(Math.max(360, freq * 1.6), now + 0.48);
      filter.Q.setValueAtTime(1.4, now);

      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.48 * vel, now + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 1.15);

      osc.connect(filter);
      sub.connect(filter);
      filter.connect(gain);
      gain.connect(bus);
      osc.start(now);
      sub.start(now);
      osc.stop(now + 1.18);
      sub.stop(now + 1.18);
      return;
    }

    if (instrument === 'SYNTH') {
      const oscA = ctx.createOscillator();
      const oscB = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();

      oscA.type = 'sawtooth';
      oscA.frequency.setValueAtTime(freq, now);
      oscA.detune.setValueAtTime(-6, now);

      oscB.type = 'triangle';
      oscB.frequency.setValueAtTime(freq, now);
      oscB.detune.setValueAtTime(6, now);

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(Math.min(5800, freq * 5.6), now);
      filter.frequency.exponentialRampToValueAtTime(Math.max(460, freq * 2.0), now + 0.65);

      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.42 * vel, now + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.95);

      oscA.connect(filter);
      oscB.connect(filter);
      filter.connect(gain);
      gain.connect(bus);
      oscA.start(now);
      oscB.start(now);
      oscA.stop(now + 0.98);
      oscB.stop(now + 0.98);
      return;
    }

    // Default: Warm polyphonic Grand Piano (fundamental + 2nd/3rd harmonics + hammer brightness decay)
    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const osc3 = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    osc1.type = 'triangle';
    osc1.frequency.setValueAtTime(freq, now);
    osc2.type = 'sine';
    osc2.frequency.setValueAtTime(freq * 2, now);
    osc3.type = 'sine';
    osc3.frequency.setValueAtTime(freq * 3, now);

    const g1 = ctx.createGain();
    const g2 = ctx.createGain();
    const g3 = ctx.createGain();
    g1.gain.value = 0.74;
    g2.gain.value = 0.28;
    g3.gain.value = 0.12;

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(Math.min(9000, freq * 7.5), now);
    filter.frequency.exponentialRampToValueAtTime(Math.max(520, freq * 2.4), now + 0.55);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.56 * vel, now + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.18 * vel, now + 0.26);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 1.35);

    osc1.connect(g1);
    osc2.connect(g2);
    osc3.connect(g3);
    g1.connect(filter);
    g2.connect(filter);
    g3.connect(filter);
    filter.connect(gain);
    gain.connect(bus);

    osc1.start(now);
    osc2.start(now);
    osc3.start(now);
    osc1.stop(now + 1.38);
    osc2.stop(now + 1.38);
    osc3.stop(now + 1.38);
  }

  playGrooveStep(step: number, groove: MusicGroove = MUSIC_GROOVES[0], delay = 0, bassMidi?: number): void {
    if (this.muted) return;
    this.unlock();
    const ctx = this.ctx;
    if (!ctx) return;

    const now = ctx.currentTime + delay;
    const bus = this.sfxGain ?? ctx.destination;
    if (bassMidi !== undefined) {
      const bass = ctx.createOscillator();
      const envelope = ctx.createGain();
      bass.frequency.setValueAtTime(midiToFrequency(bassMidi - 24), now);
      envelope.gain.setValueAtTime(0.001, now);
      envelope.gain.linearRampToValueAtTime(0.12, now + 0.012);
      envelope.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
      bass.connect(envelope);
      envelope.connect(bus);
      bass.start(now);
      bass.stop(now + 0.39);
    }
    const s = ((step % 8) + 8) % 8;

    const accent = groove.accents.includes(s);
    if (groove.kicks.includes(s)) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(118, now);
      osc.frequency.exponentialRampToValueAtTime(44, now + 0.14);
      gain.gain.setValueAtTime(accent ? 0.24 : 0.14, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
      osc.connect(gain);
      gain.connect(bus);
      osc.start(now);
      osc.stop(now + 0.2);
    }

    if (groove.snares.includes(s)) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(240, now);
      osc.frequency.exponentialRampToValueAtTime(135, now + 0.07);
      gain.gain.setValueAtTime(0.11, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
      osc.connect(gain);
      gain.connect(bus);
      osc.start(now);
      osc.stop(now + 0.1);
    }

    // Crisp hi-hat tick on every step
    const hatBuf = this.getOrCreateNoiseBuffer(ctx);
    const hatSrc = ctx.createBufferSource();
    hatSrc.buffer = hatBuf;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(6200, now);
    const hg = ctx.createGain();
    hg.gain.setValueAtTime(accent ? 0.055 : s % 2 === 0 ? 0.04 : 0.028, now);
    hg.gain.exponentialRampToValueAtTime(0.001, now + 0.045);
    hatSrc.connect(hp);
    hp.connect(hg);
    hg.connect(bus);
    hatSrc.start(now);
    hatSrc.stop(now + 0.05);
  }

  playDash(): void {
    this.playBufferOrFallback('dash', (c) => this.synthSweep(c, 420, 920, 0.14, 0.12));
  }

  playRhythmCrowd(cheering: boolean): void {
    if (this.muted || this.sfxVolume <= 0.005) return;
    this.unlock();
    const ctx = this.ctx;
    if (!ctx) return;
    const bus = this.sfxGain ?? ctx.destination;
    const now = ctx.currentTime;
    if (!cheering && now - this.lastRhythmGaspAt < 0.24) return;
    if (!cheering) this.lastRhythmGaspAt = now;
    const duration = cheering ? 0.74 : 0.28;
    const noise = ctx.createBufferSource();
    noise.buffer = this.getOrCreateNoiseBuffer(ctx);
    noise.loop = true;
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.setValueAtTime(cheering ? 1350 : 2300, now);
    band.frequency.exponentialRampToValueAtTime(cheering ? 2500 : 870, now + duration);
    const breath = ctx.createGain();
    breath.gain.setValueAtTime(0.001, now);
    breath.gain.exponentialRampToValueAtTime(cheering ? 0.20 : 0.28, now + (cheering ? 0.15 : 0.045));
    breath.gain.exponentialRampToValueAtTime(0.001, now + duration);
    noise.connect(band);
    band.connect(breath);
    breath.connect(bus);
    noise.start(now);
    noise.stop(now + duration);
    if (!cheering) return;

    for (const [delay, pitch] of [[0.03, 310], [0.115, 420], [0.19, 510]]) {
      const start = now + delay;
      const voice = ctx.createOscillator();
      const gain = ctx.createGain();
      voice.type = 'triangle';
      voice.frequency.setValueAtTime(pitch, start);
      voice.frequency.exponentialRampToValueAtTime(pitch * 1.55, start + 0.13);
      voice.frequency.exponentialRampToValueAtTime(pitch * 0.92, start + 0.32);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.exponentialRampToValueAtTime(0.038, start + 0.11);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.32);
      voice.connect(gain);
      gain.connect(bus);
      voice.start(start);
      voice.stop(start + 0.32);
    }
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

  resetVocalizationCooldowns(): void {
    this.vocalCooldowns = createVocalCooldownTracker();
  }

  /**
   * Synthesizes a procedural species-distinct dinosaur vocalization using Web Audio API.
   */
  playDinoVocalization(
    species: DinoVocalSpecies,
    dinoKey: string = species,
    bypassCooldown = false,
  ): boolean {
    if (this.muted || this.sfxVolume <= 0.005 || typeof window === 'undefined') {
      return false;
    }
    const nowMs = performance.now();
    if (!canPlayDinoVocalization(this.vocalCooldowns, dinoKey, nowMs, bypassCooldown)) {
      return false;
    }

    this.unlock();
    const ctx = this.ctx;
    if (!ctx) return false;

    recordDinoVocalization(this.vocalCooldowns, dinoKey, nowMs);
    const pitch = computeDinoVocalizationPitch(species, Math.random());
    const outBus = this.sfxGain ?? ctx.destination;

    switch (species) {
      case 'VELOCIRAPTOR':
        this.synthVelociraptorCall(ctx, outBus, pitch);
        break;
      case 'TRICERATOPS':
        this.synthTriceratopsBellow(ctx, outBus, pitch);
        break;
      case 'PYRORAPTOR':
        this.synthPyroraptorGrowl(ctx, outBus, pitch);
        break;
      case 'PTERODACTYL':
        this.synthPterodactylScreech(ctx, outBus, pitch);
        break;
      case 'MINI_DINO':
        this.synthMiniDinoChirp(ctx, outBus, pitch);
        break;
    }
    return true;
  }

  /**
   * Starts the synchronized 1Hz apocalyptic planetary siren + sub-bass countdown hit.
   */
  startExtinctionAlarm(): void {
    if (typeof window === 'undefined' || this.extinctionAlarmTimerId !== null) {
      return;
    }
    this.playExtinctionAlarm();
    const intervalMs = Math.round(GAME_CONFIG.extinction.alarmIntervalSeconds * 1000);
    this.extinctionAlarmTimerId = window.setInterval(() => {
      this.playExtinctionAlarm();
    }, intervalMs);
  }

  /**
   * Immediately halts the extinction alarm interval and active siren oscillators.
   */
  stopExtinctionAlarm(): void {
    if (typeof window !== 'undefined' && this.extinctionAlarmTimerId !== null) {
      window.clearInterval(this.extinctionAlarmTimerId);
      this.extinctionAlarmTimerId = null;
    }
    for (const node of this.extinctionActiveNodes) {
      try {
        node.stop();
      } catch {
        // Already stopped
      }
    }
    this.extinctionActiveNodes = [];
  }

  /**
   * Synthesizes a cyclic detuned dual-sawtooth siren sweep + sub-bass impact pulse.
   */
  playExtinctionAlarm(): void {
    if (
      this.muted ||
      this.musicPaused ||
      this.sfxVolume <= 0.005 ||
      typeof window === 'undefined'
    ) {
      return;
    }
    this.unlock();
    const ctx = this.ctx;
    if (!ctx) return;

    const bus = this.sfxGain ?? ctx.destination;
    const now = ctx.currentTime;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1750, now);
    filter.Q.setValueAtTime(2.5, now);
    filter.connect(bus);

    // Detuned dual sawtooth planetary klaxon sweep (high -> low -> high)
    const detunes = [-14, 14];
    const dur = 0.86;
    const sirenGain = ctx.createGain();
    sirenGain.gain.setValueAtTime(0.001, now);
    sirenGain.gain.linearRampToValueAtTime(0.09, now + 0.04);
    sirenGain.gain.linearRampToValueAtTime(0.075, now + 0.45);
    sirenGain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    sirenGain.connect(filter);

    const activeBatch: { stop: (when?: number) => void }[] = [];
    for (const detuneCents of detunes) {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.detune.setValueAtTime(detuneCents, now);
      osc.frequency.setValueAtTime(880, now);
      osc.frequency.exponentialRampToValueAtTime(440, now + 0.44);
      osc.frequency.exponentialRampToValueAtTime(840, now + dur);
      osc.connect(sirenGain);
      osc.start(now);
      osc.stop(now + dur + 0.02);
      activeBatch.push(osc);
    }

    // Deep sub-bass impact hit synced to each second of the countdown
    const subOsc = ctx.createOscillator();
    const subGain = ctx.createGain();
    subOsc.type = 'triangle';
    subOsc.frequency.setValueAtTime(76, now);
    subOsc.frequency.exponentialRampToValueAtTime(30, now + 0.34);
    subGain.gain.setValueAtTime(0.001, now);
    subGain.gain.linearRampToValueAtTime(0.24, now + 0.015);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.36);
    subOsc.connect(subGain);
    subGain.connect(bus);
    subOsc.start(now);
    subOsc.stop(now + 0.38);
    activeBatch.push(subOsc);

    this.extinctionActiveNodes = activeBatch;
  }

  private getOrCreateNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (this.noiseBuffer && this.noiseBuffer.sampleRate === ctx.sampleRate) {
      return this.noiseBuffer;
    }
    const len = Math.floor(ctx.sampleRate * 0.45);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buf;
    return buf;
  }

  private synthVelociraptorCall(ctx: AudioContext, bus: AudioNode, pitch: number): void {
    const now = ctx.currentTime;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1350 * pitch, now);
    filter.Q.setValueAtTime(2.6, now);
    filter.connect(bus);

    const chirps: [number, number, number, number][] = [
      [0, 560 * pitch, 980 * pitch, 0.085],
      [0.1, 680 * pitch, 420 * pitch, 0.11],
    ];
    for (const [offset, f0, f1, dur] of chirps) {
      const t = now + offset;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(f0, t);
      osc.frequency.exponentialRampToValueAtTime(Math.max(80, f1), t + dur);
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.13, t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.001, t + dur);
      osc.connect(g);
      g.connect(filter);
      osc.start(t);
      osc.stop(t + dur + 0.02);
    }
  }

  private synthTriceratopsBellow(ctx: AudioContext, bus: AudioNode, pitch: number): void {
    const now = ctx.currentTime;
    const dur = 0.38;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(480 * pitch, now);
    filter.frequency.exponentialRampToValueAtTime(180 * pitch, now + dur);
    filter.Q.setValueAtTime(3.2, now);
    filter.connect(bus);

    const oscA = ctx.createOscillator();
    const oscB = ctx.createOscillator();
    const g = ctx.createGain();

    oscA.type = 'sawtooth';
    oscA.frequency.setValueAtTime(155 * pitch, now);
    oscA.frequency.exponentialRampToValueAtTime(92 * pitch, now + dur);

    oscB.type = 'triangle';
    oscB.frequency.setValueAtTime(78 * pitch, now);
    oscB.frequency.exponentialRampToValueAtTime(52 * pitch, now + dur);

    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.18, now + 0.045);
    g.gain.exponentialRampToValueAtTime(0.001, now + dur);

    oscA.connect(g);
    oscB.connect(g);
    g.connect(filter);
    oscA.start(now);
    oscB.start(now);
    oscA.stop(now + dur + 0.02);
    oscB.stop(now + dur + 0.02);
  }

  private synthPyroraptorGrowl(ctx: AudioContext, bus: AudioNode, pitch: number): void {
    const now = ctx.currentTime;
    const dur = 0.3;

    // Low snarl oscillator
    const osc = ctx.createOscillator();
    const oscFilter = ctx.createBiquadFilter();
    const oscGain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(220 * pitch, now);
    osc.frequency.exponentialRampToValueAtTime(125 * pitch, now + dur);
    oscFilter.type = 'lowpass';
    oscFilter.frequency.setValueAtTime(640 * pitch, now);
    oscGain.gain.setValueAtTime(0.001, now);
    oscGain.gain.linearRampToValueAtTime(0.13, now + 0.025);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    osc.connect(oscFilter);
    oscFilter.connect(oscGain);
    oscGain.connect(bus);
    osc.start(now);
    osc.stop(now + dur + 0.02);

    // Fiery filtered hiss burst
    const noise = ctx.createBufferSource();
    noise.buffer = this.getOrCreateNoiseBuffer(ctx);
    const noiseFilter = ctx.createBiquadFilter();
    noiseFilter.type = 'bandpass';
    noiseFilter.frequency.setValueAtTime(1850 * pitch, now);
    noiseFilter.Q.setValueAtTime(1.8, now);
    const noiseGain = ctx.createGain();
    noiseGain.gain.setValueAtTime(0.001, now);
    noiseGain.gain.linearRampToValueAtTime(0.09, now + 0.03);
    noiseGain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    noise.connect(noiseFilter);
    noiseFilter.connect(noiseGain);
    noiseGain.connect(bus);
    noise.start(now);
    noise.stop(now + dur);
  }

  private synthPterodactylScreech(ctx: AudioContext, bus: AudioNode, pitch: number): void {
    const now = ctx.currentTime;
    const dur = 0.34;
    const osc = ctx.createOscillator();
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(1180 * pitch, now);
    osc.frequency.exponentialRampToValueAtTime(620 * pitch, now + dur);

    lfo.type = 'sine';
    lfo.frequency.setValueAtTime(28, now);
    lfoGain.gain.setValueAtTime(55 * pitch, now);
    lfo.connect(lfoGain);
    lfoGain.connect(osc.frequency);

    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1600 * pitch, now);
    filter.Q.setValueAtTime(2.0, now);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.14, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(bus);
    osc.start(now);
    lfo.start(now);
    osc.stop(now + dur + 0.02);
    lfo.stop(now + dur + 0.02);
  }

  private synthMiniDinoChirp(ctx: AudioContext, bus: AudioNode, pitch: number): void {
    const now = ctx.currentTime;
    const notes: [number, number, number][] = [
      [0, 680 * pitch, 980 * pitch],
      [0.085, 760 * pitch, 1140 * pitch],
    ];
    for (const [offset, f0, f1] of notes) {
      const t = now + offset;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f0, t);
      osc.frequency.exponentialRampToValueAtTime(f1, t + 0.075);
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.14, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.08);
      osc.connect(g);
      g.connect(bus);
      osc.start(t);
      osc.stop(t + 0.095);
    }
  }
}

export const audioSystem = new HybridAudioSystem();
