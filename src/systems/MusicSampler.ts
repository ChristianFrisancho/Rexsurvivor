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
type Voice = { source: AudioBufferSourceNode; gain: GainNode; start: number; bank: Bank; token?: string };

export class MusicSampler {
  private readonly buffers = new Map<Bank, AudioBuffer>();
  private readonly loading = new Map<Bank, Promise<AudioBuffer>>();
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
      gain.gain.value = Math.min(1, Math.max(0, velocity));
      source.connect(gain);
      gain.connect(this.output);
      const start = Math.max(when, now);
      const voice = { source, gain, token, start, bank };
      if (this.voices.size >= 32) this.fade(this.voices.values().next().value!, now);
      this.voices.add(voice);
      source.onended = () => {
        this.voices.delete(voice);
        source.disconnect();
        gain.disconnect();
      };
      source.start(start, slotIndex * slot, slot - 0.01);
      if (duration !== undefined) {
        gain.gain.setTargetAtTime(0, start + duration, 0.045);
        source.stop(start + duration + 0.25);
      }
    };
    const buffer = this.buffers.get(bank);
    if (buffer) startVoice(buffer);
    else void this.load(bank).then(startVoice).catch(error => console.warn(error));
  }

  private fade(voice: Voice, now: number): void {
    this.voices.delete(voice);
    if (voice.start > now) {
      voice.source.stop(now);
      return;
    }
    voice.gain.gain.cancelScheduledValues(now);
    voice.gain.gain.setTargetAtTime(0, now, 0.043);
    voice.source.stop(now + 0.24);
  }

  release(token: string): void {
    this.pending.delete(token);
    for (const voice of this.voices) {
      if (voice.token === token) this.fade(voice, this.ctx.currentTime);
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
    this.melody.gain.setTargetAtTime(0.16, at + length, 0.035);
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
