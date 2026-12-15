import type { ConcertAudioSegment } from '../domain/musicSongs';
import type { InstrumentId } from '../domain/musicStudioLogic';

const chromatic = (first: number, count: number) =>
  Array.from({ length: count }, (_, index) => first + 3 * index);

// Each slot starts with a recorded attack and ends in silence.
const banks = {
  PIANO: { file: 'piano', slot: 5, roots: chromatic(36, 21) },
  GUITAR: { file: 'guitar', slot: 4, roots: chromatic(42, 14) },
  MARIMBA: { file: 'marimba', slot: 3, roots: [41, 48, 55, 59, 65, 72, 79, 83, 89, 96] },
  SYNTH: { file: 'electric', slot: 2, roots: chromatic(36, 21) },
  DRUMS: { file: 'drums', slot: 1, roots: [0, 1, 2] },
};
// The upper nylon strings in these recordings run slightly flat.
const guitarCents = [-19, 0, 0, 0, 19, 0, -10, -10, -10, -20, -20, -20, -20, -20];

type Bank = InstrumentId | 'DRUMS';
type Voice = { source: AudioBufferSourceNode; gain: GainNode; start: number; bank: Bank | 'GUIDE'; token?: string };

export class MusicSampler {
  private readonly buffers = new Map<Bank, AudioBuffer>();
  private readonly loading = new Map<Bank, Promise<AudioBuffer>>();
  private readonly guideBuffers = new Map<string, AudioBuffer>();
  private readonly guideLoading = new Map<string, Promise<void>>();
  private readonly voices = new Set<Voice>();
  private readonly pending = new Map<string, symbol>();
  private generation = 0;
  private readonly output: GainNode;
  private readonly gate: GainNode;
  private readonly melody: GainNode;

  constructor(private readonly ctx: AudioContext) {
    this.gate = ctx.createGain();
    this.gate.connect(ctx.destination);
    this.melody = ctx.createGain();
    this.melody.connect(this.gate);
    this.output = ctx.createGain();
    this.output.connect(this.gate);
  }

  setVolume(volume: number): void {
    this.output.gain.setTargetAtTime(volume, this.ctx.currentTime, 0.01);
  }

  private load(bank: Bank): Promise<AudioBuffer> {
    const ready = this.buffers.get(bank);
    if (ready) return Promise.resolve(ready);
    let promise = this.loading.get(bank);
    if (!promise) {
      promise = fetch('/audio/keys/' + banks[bank].file + '.ogg')
        .then(response => {
          if (!response.ok) throw new Error('Missing instrument ' + bank);
          return response.arrayBuffer();
        })
        .then(data => this.ctx.decodeAudioData(data))
        .then(buffer => {
          this.buffers.set(bank, buffer);
          return buffer;
        })
        .finally(() => this.loading.delete(bank));
      this.loading.set(bank, promise);
    }
    return promise;
  }

  prepare(): void {
    for (const bank of Object.keys(banks) as Bank[]) {
      void this.load(bank).catch(error => console.warn(error));
    }
  }

  async prepareGuide(segments: readonly ConcertAudioSegment[]): Promise<boolean> {
    if (!segments.length || segments.some(part => !part.guideUrl)) return false;
    try {
      await Promise.all(segments.map(({ guideUrl }) => {
        const url = guideUrl!;
        if (this.guideBuffers.has(url)) return;
        const loading = this.guideLoading.get(url);
        if (loading) return loading;
        const task = fetch(url).then(async response => {
          if (!response.ok) throw new Error('Missing guide ' + url);
          const line = await this.ctx.decodeAudioData(await response.arrayBuffer());
          this.guideBuffers.set(url, line);
        }).finally(() => this.guideLoading.delete(url));
        this.guideLoading.set(url, task);
        return task;
      }));
      return true;
    } catch (error) {
      console.warn(error);
      return false;
    }
  }

  // Preview entire phrases seamlessly, or play only the attack just earned.
  playGuide(segments: readonly ConcertAudioSegment[], at: number, duration: number, token?: string): boolean {
    if (!segments.length || segments.some(part => !this.guideBuffers.has(part.guideUrl!))) return false;
    const now = this.ctx.currentTime;
    for (const voice of this.voices) {
      if (voice.bank === 'GUIDE') this.fade(voice, now, 0.006);
    }
    let offset = 0;
    for (const part of segments) {
      const from = Math.max(at, offset);
      const to = Math.min(at + duration, offset + part.durationSec);
      if (to > from + 0.001) {
        const source = this.ctx.createBufferSource();
        source.buffer = this.guideBuffers.get(part.guideUrl!)!;
        const start = now + from - at;
        const length = to - from;
        const gain = this.ctx.createGain();
        const fade = Math.min(0.012, length / 4);
        gain.gain.setValueAtTime(0, start);
        gain.gain.linearRampToValueAtTime(1, start + Math.min(0.004, fade));
        gain.gain.setValueAtTime(1, start + length - fade);
        gain.gain.linearRampToValueAtTime(0, start + length);
        this.connectVoice({ source, gain, token, start, bank: 'GUIDE' });
        source.start(start, from - offset, length);
      }
      offset += part.durationSec;
    }
    return true;
  }

  play(bank: Bank, midi: number, velocity: number, delay = 0, token?: string, duration?: number): void {
    if (token) this.release(token);
    const request = Symbol();
    if (token) this.pending.set(token, request);
    const generation = this.generation;
    const when = this.ctx.currentTime + delay;
    const startVoice = (buffer: AudioBuffer) => {
      if (generation !== this.generation || (token && this.pending.get(token) !== request)) return;
      if (token) this.pending.delete(token);
      const now = this.ctx.currentTime;
      if (now - when > 0.12) return; // Never replay a backlog after a slow download.
      const { roots, slot } = banks[bank];
      const root = roots.reduce((best, n) => Math.abs(midi - n) < Math.abs(midi - best) ? n : best);
      const slotIndex = roots.indexOf(root);
      const cents = bank === 'GUITAR' ? guitarCents[slotIndex] : 0;
      const source = this.ctx.createBufferSource();
      source.buffer = buffer;
      source.playbackRate.value = 2 ** ((midi - root - cents / 100) / 12);
      const gain = this.ctx.createGain();
      const vel = Math.min(1, Math.max(0, velocity));
      gain.gain.value = vel;
      const start = Math.max(when, now);
      gain.gain.setValueAtTime(vel, start);
      this.connectVoice({ source, gain, token, start, bank });
      source.start(start, slotIndex * slot, slot - 0.01);
      if (duration !== undefined) {
        const releaseDecay = bank === 'PIANO' ? 0.088 : 0.05;
        gain.gain.setTargetAtTime(0, start + duration, releaseDecay);
        source.stop(start + duration + Math.max(0.25, releaseDecay * 4.5));
      }
    };
    const buffer = this.buffers.get(bank);
    if (buffer) startVoice(buffer);
    else void this.load(bank).then(startVoice).catch(error => console.warn(error));
  }

  private connectVoice(voice: Voice): void {
    const { source, gain } = voice;
    source.connect(gain);
    gain.connect(this.output);
    if (this.voices.size >= 72) this.fade(this.voices.values().next().value!, this.ctx.currentTime);
    this.voices.add(voice);
    source.onended = () => {
      this.voices.delete(voice);
      source.disconnect();
      gain.disconnect();
    };
  }

  private fade(voice: Voice, now: number, decay = 0.043): void {
    this.voices.delete(voice);
    if (voice.start > now) {
      voice.source.stop(now);
      return;
    }
    voice.gain.gain.cancelScheduledValues(now);
    voice.gain.gain.setTargetAtTime(0, now, decay);
    voice.source.stop(now + Math.max(0.24, decay * 5));
  }

  release(token: string): void {
    this.pending.delete(token);
    for (const voice of this.voices) {
      if (voice.token !== token) continue;
      const decay = voice.bank === 'PIANO' ? 0.105 : voice.bank === 'GUIDE' ? 0.025 : 0.075;
      this.fade(voice, this.ctx.currentTime, decay);
    }
  }

  connectTrack(audio: HTMLAudioElement, separated = true): void {
    const source = this.ctx.createMediaElementSource(audio);
    if (!separated) {
      source.connect(this.gate);
      return;
    }
    // The two mono outputs sum at the gate. A single transport keeps them in phase.
    const split = this.ctx.createChannelSplitter(2);
    source.connect(split);
    split.connect(this.gate, 0);
    split.connect(this.melody, 1);
  }

  hit(delay: number, length: number): void {
    const at = this.ctx.currentTime + delay;
    // A quick recovery must not lose its attack to the previous miss.
    this.gate.gain.cancelScheduledValues(at);
    this.gate.gain.setTargetAtTime(1, at, 0.004);
    this.melody.gain.cancelScheduledValues(at);
    this.melody.gain.setTargetAtTime(1, at, 0.006);
    this.melody.gain.setTargetAtTime(0.06, at + length, 0.035);
  }

  interrupt(): void {
    const now = this.ctx.currentTime;
    for (const voice of this.voices) {
      if (voice.bank !== 'DRUMS') this.fade(voice, now);
    }
    this.melody.gain.cancelScheduledValues(now);
    this.melody.gain.setTargetAtTime(0.06, now, 0.006);
    this.gate.gain.cancelScheduledValues(now);
    this.gate.gain.setTargetAtTime(0, now, 0.005);
    this.gate.gain.setTargetAtTime(1, now + 0.145, 0.014);
  }

  stop(): void {
    this.generation++;
    this.pending.clear();
    for (const voice of this.voices) this.fade(voice, this.ctx.currentTime);
    for (const bus of [this.gate, this.melody]) {
      bus.gain.cancelScheduledValues(this.ctx.currentTime);
      bus.gain.setValueAtTime(1, this.ctx.currentTime);
    }
  }
}
