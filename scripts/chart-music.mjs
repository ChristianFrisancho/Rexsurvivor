// Offline transcription of the bundled mono 44.1 kHz, 16-bit PCM masters.
// Run with node scripts/chart-music.mjs after replacing either recording.
import { readFileSync, writeFileSync } from 'node:fs';

const size = 1024;
const rate = 44100;
const hop = 441; // 10 ms
const window = Float64Array.from({ length: size }, (_, i) => 0.5 - 0.5 * Math.cos(2 * Math.PI * i / size));
const cos = window.map((_, i) => Math.cos(2 * Math.PI * i / size));
const sin = window.map((_, i) => Math.sin(2 * Math.PI * i / size));
const reversed = window.map((_, i) => parseInt(i.toString(2).padStart(10, '0').split('').reverse().join(''), 2));

function analyse(file) {
  const wav = readFileSync('public/audio/' + file);
  const data = wav.indexOf('data') + 8;
  if (wav.readUInt32LE(24) !== rate || wav.readUInt16LE(22) !== 1 || wav.readUInt16LE(34) !== 16) {
    throw new Error('Expected mono 44.1 kHz PCM16');
  }
  const pcm = new Int16Array(wav.buffer, wav.byteOffset + data, wav.readUInt32LE(data - 4) / 2);
  const real = new Float64Array(size);
  const imag = new Float64Array(size);
  const previous = new Float64Array(size / 2);
  const frames = [];
  for (let center = 0; center < pcm.length; center += hop) {
    // Hann-windowed FFT at quarter rate, with four-sample averaging.
    imag.fill(0);
    for (let i = 0; i < size; i++) {
      const j = center + 4 * (i - size / 2);
      real[reversed[i]] = window[i] * ((pcm[j] + pcm[j+1] + pcm[j+2] + pcm[j+3]) || 0) / 131072;
    }
    for (let half = 1; half < size; half *= 2) {
      for (let start = 0; start < size; start += 2 * half) {
        for (let i = start, k = 0; i < start + half; i++, k += size / (2 * half)) {
          const j = i + half;
          const x = real[j] * cos[k] - imag[j] * sin[k];
          const y = real[j] * sin[k] + imag[j] * cos[k];
          real[j] = real[i] - x;
          imag[j] = imag[i] - y;
          real[i] += x;
          imag[i] += y;
        }
      }
    }
    let flux = 0;
    let peak = 0;
    let pitch = 0;
    let bass = 0;
    for (let i = 4; i < previous.length; i++) {
      const power = real[i] ** 2 + imag[i] ** 2;
      const magnitude = Math.log1p(power);
      // Weight new energy in the melodic register over cymbals and bass.
      flux += Math.max(0, magnitude - previous[i]) * (i < 20 || i > 148 ? 0.25 : 1);
      previous[i] = magnitude;
      if (i < 12) bass += power;
      if (i >= 20 && i <= 96 && power > peak) {
        peak = power;
        pitch = i;
      }
    }
    const midi = Math.round(69 + 12 * Math.log2(pitch * rate / (4 * size * 440)));
    frames.push({ flux, midi, peak, bass });
  }
  return { frames, duration: pcm.length / rate };
}

// Follow attacks within 30 ms of the sixteenth grid. Keep syncopation on both tracks.
function transcribe(file, bpm, offset) {
  const { frames, duration } = analyse(file);
  const beat = 6000 / bpm;
  const peaks = [];
  for (let i = 0; offset + i * beat / 4 < frames.length - 35; i++) {
    const grid = Math.round(offset + i * beat / 4);
    let t = grid;
    for (let j = grid - 3; j <= grid + 3; j++) {
      if (frames[j].flux > frames[t].flux) t = j;
    }
    // Read the ringing pitch after the transient, ignoring unpitched clicks.
    const voiced = frames.slice(t + 3, t + 10).sort((a,b) => b.peak - a.peak);
    const midi = voiced[0].midi;
    peaks.push({ t, midi, strength: frames[t].flux, sustained: frames.slice(t+12, t+34)
      .filter(f => f.midi === midi && f.peak > voiced[0].peak * 0.05).length >= 6 });
  }
  const notes = [];
  for (let i = 0; i < peaks.length; i++) {
    const peak = peaks[i];
    const bar = peaks.slice(i - i % 16, i - i % 16 + 16);
    const average = bar.reduce((sum, p) => sum + p.strength, 0) / bar.length;
    if (peak.t < 30 || peak.strength < 2 || !Number.isFinite(peak.midi)) continue;
    const threshold = i % 2 ? 1.52 : i % 4 ? 0.80 : 0.52;
    if (peak.strength < average * threshold) continue;
    const last = notes.at(-1);
    if (last && peak.t - last.t < 13) {
      if (last.strength < peak.strength) notes[notes.length - 1] = peak;
    } else notes.push(peak);
  }
  // Quantile lanes keep bass on the left and treble on the right. Alternate
  // fingers for repeated ostinatos without changing the transcribed pitch.
  const pitches = notes.map(n => n.midi).sort((a,b) => a-b);
  const rows = notes.map(({ t, midi, sustained }, i) => {
    const rank = (pitches.indexOf(midi) + pitches.lastIndexOf(midi) + 1) / 2;
    let lane = Math.floor(5 * rank / pitches.length);
    if (i && notes[i-1].lane === lane &&
      (t - notes[i-1].t < 26 || (i >= 2 && notes[i-2].lane === lane))) {
      lane += lane >= 3 ? -1 : 1;
    }
    notes[i].lane = lane;
    const gap = (notes[i+1]?.t ?? Math.floor(duration * 100)) - t;
    const hold = sustained && gap >= Math.min(52, beat - 2) ? Math.round(Math.min(gap - 10, beat * 1.5)) : 0;
    return [t, midi < 60 ? midi + 12 : midi, lane, hold];
  });
  console.log(file, rows.length, rows.filter(r=>r[3]).length, rows.at(-1),
    [0,1,2,3,4].map(lane=>rows.filter(r=>r[2]===lane).length));
  return { bpm, offset: offset / 100, duration, rows };
}

const base = transcribe('Base_Music.wav', 105, 7);
const alert = transcribe('Frentic_Music.wav', 136, 9);
const format = track => JSON.stringify(track).replaceAll('],[', '],\n    [')
  .replace('[[', '[\n    [').replace(']]}', ']\n  ]\n}');
writeFileSync('src/generated/concertCharts.ts',
  '// Generated by scripts/chart-music.mjs. Rows are onset (cs), MIDI, lane, hold (cs).\n' +
  'export const baseChart = ' + format(base) + ';\nexport const alertChart = ' + format(alert) + ';\n');
