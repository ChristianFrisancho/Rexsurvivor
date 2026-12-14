// Offline transcription of the bundled mono 44.1 kHz, 16-bit PCM masters.
// Run with node scripts/chart-music.mjs after replacing either recording.
import { readFileSync, writeFileSync } from 'node:fs';

const rate = 44100;
const sr2 = rate / 2;
const hop = 441; // 10 ms

function makeFFT(n) {
  const cos = new Float64Array(n / 2);
  const sin = new Float64Array(n / 2);
  const rev = new Uint32Array(n);
  const bits = Math.log2(n);
  for (let i = 0; i < n / 2; i++) {
    cos[i] = Math.cos((2 * Math.PI * i) / n);
    sin[i] = Math.sin((2 * Math.PI * i) / n);
  }
  for (let i = 0; i < n; i++) {
    let r = 0;
    let x = i;
    for (let b = 0; b < bits; b++) {
      r = (r << 1) | (x & 1);
      x >>= 1;
    }
    rev[i] = r;
  }
  const win = Float64Array.from(
    { length: n },
    (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n),
  );
  const re = new Float64Array(n);
  const im = new Float64Array(n);

  return {
    power(samples, center, stride) {
      im.fill(0);
      const halfN = n / 2;
      for (let i = 0; i < n; i++) {
        const j = center + stride * (i - halfN);
        let s = 0;
        if (j >= 0 && j + stride <= samples.length) {
          for (let k = 0; k < stride; k++) s += samples[j + k];
        }
        re[rev[i]] = (win[i] * s) / (stride * 32768);
      }
      for (let half = 1; half < n; half *= 2) {
        const step = n / (2 * half);
        for (let start = 0; start < n; start += 2 * half) {
          for (let i = start, k = 0; i < start + half; i++, k += step) {
            const j = i + half;
            const x = re[j] * cos[k] - im[j] * sin[k];
            const y = re[j] * sin[k] + im[j] * cos[k];
            re[j] = re[i] - x;
            im[j] = im[i] - y;
            re[i] += x;
            im[i] += y;
          }
        }
      }
      const mag = new Float32Array(n / 2);
      for (let i = 0; i < n / 2; i++) {
        mag[i] = Math.hypot(re[i], im[i]);
      }
      return mag;
    },
  };
}

function harmonicSal(mag, midis, harmonics) {
  const out = new Float32Array(midis.length);
  for (let idx = 0; idx < midis.length; idx++) {
    const f0 = 440 * 2 ** ((midis[idx] - 69) / 12);
    let sum = 0;
    let f0e = 0;
    for (const [h, w] of harmonics) {
      const bi = Math.round((f0 * h * 4096) / sr2);
      if (bi >= 1 && bi < 2046) {
        const peak = Math.max(mag[bi - 1], mag[bi], mag[bi + 1]);
        const floor = 0.5 * (mag[Math.max(1, bi - 6)] + mag[Math.min(2047, bi + 6)]);
        const tonal = Math.max(0, peak - floor * 0.65);
        if (h === 1) f0e = tonal;
        sum += w * tonal;
      }
    }
    const gate = Math.max(0.12, Math.min(1, f0e / (Math.max(sum, 1e-6) * 0.18)));
    out[idx] = sum * gate;
  }
  return out;
}

function viterbiDecode(scores, midis, transitionScore) {
  const N = scores.length;
  const K = midis.length;
  if (N === 0) return [];
  const dp = Array.from({ length: N }, () => new Float64Array(K));
  const back = Array.from({ length: N }, () => new Int16Array(K));

  for (let k = 0; k < K; k++) {
    dp[0][k] = Math.log(scores[0][k] + 0.02);
  }
  for (let i = 1; i < N; i++) {
    for (let k = 0; k < K; k++) {
      const emit = Math.log(scores[i][k] + 0.02);
      let bestVal = -Infinity;
      let bestPrev = 0;
      for (let p = 0; p < K; p++) {
        const diff = Math.abs(midis[k] - midis[p]);
        const val = dp[i - 1][p] + transitionScore(diff);
        if (val > bestVal) {
          bestVal = val;
          bestPrev = p;
        }
      }
      dp[i][k] = bestVal + emit;
      back[i][k] = bestPrev;
    }
  }

  const path = new Int16Array(N);
  let bestLast = 0;
  for (let k = 1; k < K; k++) {
    if (dp[N - 1][k] > dp[N - 1][bestLast]) bestLast = k;
  }
  path[N - 1] = bestLast;
  for (let i = N - 1; i > 0; i--) {
    path[i - 1] = back[i][path[i]];
  }
  return Array.from(path, (idx) => midis[idx]);
}

const onsetFft = makeFFT(1024);
const pitchFft = makeFFT(4096);
const melMidis = Array.from({ length: 25 }, (_, i) => 60 + i); // C4..C6
const bassMidis = Array.from({ length: 19 }, (_, i) => 41 + i); // F2..B3
const melHarmonics = [[1, 1], [2, 0.55], [3, 0.3], [4, 0.15]];
const bassHarmonics = [[1, 1], [2, 0.68], [3, 0.35]];

// Follow attacks within 30 ms of the sixteenth grid and track real harmonic melody & bass.
function runTranscribe(file, bpm, offset) {
  const wav = readFileSync('public/audio/' + file);
  const data = wav.indexOf('data') + 8;
  if (wav.readUInt32LE(24) !== rate || wav.readUInt16LE(22) !== 1 || wav.readUInt16LE(34) !== 16) {
    throw new Error('Expected mono 44.1 kHz PCM16');
  }
  const pcm = new Int16Array(wav.buffer, wav.byteOffset + data, wav.readUInt32LE(data - 4) / 2);
  const duration = pcm.length / rate;
  const nFrames = Math.ceil(pcm.length / hop);

  const prev = new Float32Array(512);
  const flux = new Float32Array(nFrames);
  for (let f = 0; f < nFrames; f++) {
    const mag = onsetFft.power(pcm, f * hop, 2);
    let fl = 0;
    for (let i = 6; i <= 240; i++) {
      const lm = Math.log1p(mag[i] * mag[i] * 100);
      const w = i < 12 || i > 180 ? 0.25 : 1;
      if (lm > prev[i]) fl += (lm - prev[i]) * w;
      prev[i] = lm;
    }
    flux[f] = fl;
  }

  const chroma = new Float64Array(12);
  for (let f = 4; f < nFrames - 4; f += 8) {
    const mag = pitchFft.power(pcm, f * hop, 2);
    const s = harmonicSal(mag, melMidis, melHarmonics);
    for (let i = 0; i < melMidis.length; i++) {
      chroma[melMidis[i] % 12] += s[i];
    }
  }
  const maxC = Math.max(...chroma, 1e-9);
  const melChromaW = Array.from(chroma, (v) => {
    const ratio = v / maxC;
    return ratio < 0.28 ? 0.22 : 0.6 + 0.4 * ratio;
  });
  const bassChromaW = Array.from(chroma, (v) => {
    const ratio = v / maxC;
    return ratio < 0.28 ? 0.15 : 0.6 + 0.4 * ratio;
  });

  const beat = 6000 / bpm;
  const peaks = [];
  for (let i = 0; offset + (i * beat) / 4 < nFrames - 35; i++) {
    const grid = Math.round(offset + (i * beat) / 4);
    let t = grid;
    for (let j = grid - 3; j <= grid + 3; j++) {
      if (j >= 0 && j < nFrames && flux[j] > flux[t]) t = j;
    }
    peaks.push({ t, strength: flux[t], step: i });
  }

  const selected = [];
  for (let i = 0; i < peaks.length; i++) {
    const peak = peaks[i];
    const bar = peaks.slice(i - (i % 16), i - (i % 16) + 16);
    const average = bar.reduce((sum, p) => sum + p.strength, 0) / bar.length;
    if (peak.t < 30 || peak.strength < 2) continue;
    const threshold = i % 2 ? 1.52 : i % 4 ? 0.8 : 0.52;
    if (peak.strength < average * threshold) continue;
    const last = selected.at(-1);
    if (last && peak.t - last.t < 13) {
      if (last.strength < peak.strength) selected[selected.length - 1] = peak;
    } else {
      selected.push(peak);
    }
  }

  const melScores = [];
  const bassScores = [];
  const rawAttackSal = [];
  const rawTailSal = [];

  for (const { t } of selected) {
    const m1 = pitchFft.power(pcm, Math.min(nFrames - 1, t + 4) * hop, 2);
    const m2 = pitchFft.power(pcm, Math.min(nFrames - 1, t + 8) * hop, 2);
    const s1 = harmonicSal(m1, melMidis, melHarmonics);
    const s2 = harmonicSal(m2, melMidis, melHarmonics);

    const rawMel = new Float32Array(melMidis.length);
    const avgMel = new Float32Array(melMidis.length);
    let maxMel = 1e-6;
    for (let k = 0; k < melMidis.length; k++) {
      rawMel[k] = (s1[k] + s2[k]) * 0.5;
      const reg = melMidis[k] <= 79 ? 1.0 : 0.88;
      avgMel[k] = rawMel[k] * melChromaW[melMidis[k] % 12] * reg;
      if (avgMel[k] > maxMel) maxMel = avgMel[k];
    }
    for (let k = 0; k < melMidis.length; k++) avgMel[k] /= maxMel;
    melScores.push(avgMel);
    rawAttackSal.push(rawMel);

    const b1 = harmonicSal(m1, bassMidis, bassHarmonics);
    const b2 = harmonicSal(m2, bassMidis, bassHarmonics);
    const avgBass = new Float32Array(bassMidis.length);
    let maxBass = 1e-6;
    for (let k = 0; k < bassMidis.length; k++) {
      avgBass[k] = (b1[k] + b2[k]) * 0.5 * bassChromaW[bassMidis[k] % 12];
      if (avgBass[k] > maxBass) maxBass = avgBass[k];
    }
    for (let k = 0; k < bassMidis.length; k++) avgBass[k] /= maxBass;
    bassScores.push(avgBass);

    const mTail = pitchFft.power(pcm, Math.min(nFrames - 1, t + 22) * hop, 2);
    rawTailSal.push(harmonicSal(mTail, melMidis, [[1, 1], [2, 0.55], [3, 0.3]]));
  }

  const decodedMel = viterbiDecode(melScores, melMidis, (diff) =>
    diff === 0 ? -0.02 : diff <= 5 ? 0 : diff <= 9 ? -0.1 : diff === 12 ? -0.35 : -0.22 - (diff - 9) * 0.03,
  );
  const decodedBass = viterbiDecode(bassScores, bassMidis, (diff) =>
    diff === 0 ? 0.15 : diff <= 5 ? 0 : -0.18,
  );

  const sortedPitches = [...decodedMel].sort((a, b) => a - b);
  const maxCs = Math.floor(duration * 100);
  const laneTrack = [];
  const rows = selected.map(({ t }, i) => {
    const midi = decodedMel[i];
    const bassMidi = decodedBass[i];
    const melIdx = midi - melMidis[0];
    const sustained = rawTailSal[i][melIdx] >= rawAttackSal[i][melIdx] * 0.22;
    const rank = (sortedPitches.indexOf(midi) + sortedPitches.lastIndexOf(midi) + 1) / 2;
    let lane = Math.min(4, Math.floor((5 * rank) / sortedPitches.length));
    if (
      i > 0 &&
      laneTrack[i - 1].lane === lane &&
      (t - laneTrack[i - 1].t < 26 || (i >= 2 && laneTrack[i - 2].lane === lane))
    ) {
      lane += lane >= 3 ? -1 : 1;
    }
    if (
      i >= 3 &&
      lane === laneTrack[i - 1].lane &&
      lane === laneTrack[i - 2].lane &&
      lane === laneTrack[i - 3].lane
    ) {
      lane += lane >= 3 ? -1 : 1;
    }
    laneTrack.push({ t, lane });
    const gap = (selected[i + 1]?.t ?? maxCs) - t;
    let hold =
      sustained && gap >= Math.min(52, beat - 2)
        ? Math.round(Math.min(gap - 10, beat * 1.5))
        : 0;
    if (t + hold > maxCs) hold = Math.max(0, maxCs - t);
    return [t, midi, lane, hold, bassMidi];
  });

  console.log(
    file,
    rows.length,
    'holds:',
    rows.filter((r) => r[3] > 0).length,
    'last:',
    rows.at(-1),
    'lanes:',
    [0, 1, 2, 3, 4].map((lane) => rows.filter((r) => r[2] === lane).length),
  );
  return { bpm, offset: offset / 100, duration, rows };
}

const base = runTranscribe('Base_Music.wav', 105, 7);
const alert = runTranscribe('Frentic_Music.wav', 136, 9);
const format = (track) =>
  JSON.stringify(track)
    .replaceAll('],[', '],\n    [')
    .replace('[[', '[\n    [')
    .replace(']]}', ']\n  ]\n}');
writeFileSync(
  'src/generated/concertCharts.ts',
  '// Generated by scripts/chart-music.mjs. Rows are onset (cs), MIDI, lane, hold (cs), bass MIDI.\n' +
    'export const baseChart = ' +
    format(base) +
    ';\nexport const alertChart = ' +
    format(alert) +
    ';\n',
);
