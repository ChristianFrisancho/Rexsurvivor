"""Offline dual-resolution HPSS + KL-NMF polyphonic piano transcriber.

Reads the bundled 44.1 kHz mono 16-bit PCM masters (`Base_Music.wav` and
`Frentic_Music.wav`), separates tonal sustain from drum transients, solves a
sparse KL-NMF harmonic decomposition over MIDI 36..88 with broadband noise sinks,
tracks an onset-driven singing right-hand melody (`MIDI 60..84`) paired with
clean beat-synced left-hand piano bass + chord voicings (`MIDI 36..62`) and
fast 16th-note melodic fills, and writes `src/generated/concertCharts.ts`.

Run:
  python3 scripts/transcribe_piano.py
  python3 scripts/transcribe_piano.py --audition /path/to/scratch_dir
"""

from __future__ import annotations

import argparse
import bisect
import json
import math
import sys
import wave
from pathlib import Path

import numpy as np

RATE = 44100
HOP = 441  # 10 ms frame step (1 cs)
MIDI_LO = 36  # C2
MIDI_HI = 88  # E6
MEL_LO = 60  # C4
MEL_HI = 84  # C6
BASS_LO = 41  # F2
BASS_HI = 59  # B3

ROOT = Path(__file__).resolve().parents[1]
AUDIO_DIR = ROOT / 'public' / 'audio'
OUTPUT_TS = ROOT / 'src' / 'generated' / 'concertCharts.ts'


def load_wav_mono(path: Path) -> np.ndarray:
    with wave.open(str(path), 'rb') as wf:
        if wf.getnchannels() != 1 or wf.getframerate() != RATE or wf.getsampwidth() != 2:
            raise ValueError(f'{path}: expected mono 44.1 kHz 16-bit PCM')
        pcm = np.frombuffer(wf.readframes(wf.getnframes()), dtype=np.int16)
    return pcm.astype(np.float64) / 32768.0


def chunked_stft_mag(
    x: np.ndarray, n_fft: int, hop: int, f_lo: float, f_hi: float
) -> tuple[np.ndarray, np.ndarray]:
    """Compute frame-centered STFT magnitude normalized by coherent window gain."""
    n_frames = int(math.ceil(len(x) / hop))
    half = n_fft // 2
    padded = np.pad(x, (half, half + n_fft))
    win = np.hanning(n_fft)
    win_gain = np.sum(win) * 0.5
    all_freqs = np.fft.rfftfreq(n_fft, 1.0 / RATE)
    mask = (all_freqs >= f_lo) & (all_freqs < f_hi)
    freqs = all_freqs[mask]

    out = np.empty((n_frames, len(freqs)), dtype=np.float32)
    chunk = 1024
    for start in range(0, n_frames, chunk):
        end = min(n_frames, start + chunk)
        frames = np.lib.stride_tricks.sliding_window_view(
            padded[start * hop : (end - 1) * hop + n_fft],
            n_fft,
        )[::hop][: end - start]
        spec = np.fft.rfft(frames * win, axis=1)[:, mask]
        out[start:end] = (np.abs(spec) / win_gain).astype(np.float32)
    return out, freqs


def apply_gentle_hpss(mag: np.ndarray, ht: int = 7, hf: int = 15, p_weight: float = 0.28) -> np.ndarray:
    """Suppress drum transients via median HPSS while preserving melodic attacks."""
    n_frames = mag.shape[0]
    out = np.empty_like(mag)
    chunk = 1024
    pad_t = ht // 2
    pad_f = hf // 2
    for start in range(0, n_frames, chunk):
        end = min(n_frames, start + chunk)
        lo = max(0, start - pad_t)
        hi = min(n_frames, end + pad_t)
        block = mag[lo:hi]
        if start < pad_t:
            block = np.pad(block, ((pad_t - start, 0), (0, 0)), mode='edge')
        if end + pad_t > n_frames:
            block = np.pad(block, ((0, end + pad_t - n_frames), (0, 0)), mode='edge')
        H_med = np.median(
            np.lib.stride_tricks.sliding_window_view(block, ht, axis=0),
            axis=-1,
        )
        center_block = mag[start:end]
        P_med = np.median(
            np.lib.stride_tricks.sliding_window_view(
                np.pad(center_block, ((0, 0), (pad_f, pad_f)), mode='edge'),
                hf,
                axis=1,
            ),
            axis=-1,
        )
        mask = (H_med * H_med) / (H_med * H_med + p_weight * (P_med * P_med) + 1e-12)
        out[start:end] = center_block * mask
    return out


def build_harmonic_dictionary(freqs: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """Build dual-timbre harmonic Gaussian templates for MIDI 36..88 plus 3 noise sinks."""
    midis = np.arange(MIDI_LO, MIDI_HI + 1)
    n_notes = len(midis)
    n_sub = 2
    n_bins = len(freqs)
    W = np.zeros((n_bins, n_notes * n_sub + 3), dtype=np.float64)

    df = np.empty_like(freqs)
    df[1:-1] = 0.5 * (freqs[2:] - freqs[:-2])
    df[0] = freqs[1] - freqs[0]
    df[-1] = freqs[-1] - freqs[-2]

    for idx, m in enumerate(midis):
        f0 = 440.0 * (2.0 ** ((m - 69) / 12.0))
        for sub, decay in enumerate((0.44, 0.78)):
            col = np.zeros(n_bins, dtype=np.float64)
            for h in range(1, 10):
                fh = f0 * h
                if fh >= freqs[-1]:
                    break
                bw = max(9.0, fh * 0.016)
                col += (decay ** (h - 1)) * np.exp(-0.5 * ((freqs - fh) / bw) ** 2) * df
            s = col.sum()
            if s > 0:
                W[:, idx * n_sub + sub] = col / s

    noise_low = np.exp(-freqs / 220.0) * df
    noise_mid = np.exp(-0.5 * ((freqs - 1150.0) / 680.0) ** 2) * df
    noise_hi = np.clip((freqs - 2200.0) / 2400.0, 0.02, 1.0) * df
    for k, ncol in enumerate((noise_low, noise_mid, noise_hi)):
        W[:, n_notes * n_sub + k] = ncol / (ncol.sum() + 1e-12)

    return midis, W


def solve_kl_nmf(V: np.ndarray, W: np.ndarray, n_notes: int, n_iter: int = 38) -> np.ndarray:
    """Multiplicative KL-divergence NMF updates with L1 sparsity and noise sinks."""
    Vn = np.power(np.maximum(V, 0.0), 0.70).astype(np.float64) + 1e-9
    Vn /= float(np.mean(Vn)) + 1e-9

    M, T = W.shape[1], Vn.shape[1]
    H = np.full((M, T), 0.1, dtype=np.float64)
    col_sums = W.sum(axis=0, keepdims=True).T
    sparsity = np.full((M, 1), 0.15, dtype=np.float64)
    sparsity[-3:, 0] = 0.015

    WT = W.T
    eps = 1e-9
    for _ in range(n_iter):
        WH = W @ H + eps
        H *= (WT @ (Vn / WH)) / (col_sums + sparsity)

    return H[: n_notes * 2].reshape(n_notes, 2, T).sum(axis=1)


def compute_harmonic_salience(
    V: np.ndarray, freqs: np.ndarray, midis: np.ndarray
) -> np.ndarray:
    """Compute vectorized harmonic-sum salience over HPSS tonal spectrogram `V`."""
    n_notes = len(midis)
    n_frames = V.shape[1]
    sal = np.zeros((n_notes, n_frames), dtype=np.float64)
    harm_weights = (1.0, 0.68, 0.46, 0.30, 0.20, 0.14)
    f_max = float(freqs[-1]) - 15.0

    for idx, m in enumerate(midis):
        f0 = 440.0 * (2.0 ** ((int(m) - 69) / 12.0))
        acc = np.zeros(n_frames, dtype=np.float64)
        e1 = np.zeros(n_frames, dtype=np.float64)
        e2 = np.zeros(n_frames, dtype=np.float64)
        w_sum = 0.0

        for h_idx, hw in enumerate(harm_weights, start=1):
            fh = f0 * h_idx
            if fh >= f_max:
                break
            tol = max(6.2 if fh < 450.0 else 11.5, fh * 0.015)
            mask = (freqs >= fh - tol) & (freqs <= fh + tol)
            if not np.any(mask):
                continue
            eh = np.max(V[mask, :], axis=0).astype(np.float64)
            if h_idx == 1:
                e1 = eh
            elif h_idx == 2:
                e2 = eh
            acc += hw * eh
            w_sum += hw

        if w_sum > 0.0:
            # Penalize pure subharmonic octave illusions where fundamental lacks support vs 2*f0
            min_sub = 0.30 if int(m) < 52 else 0.18
            f0_support = np.clip(e1 / (0.14 * e2 + 1e-9), min_sub, 1.0)
            sal[idx] = (acc / w_sum) * f0_support

    return sal


def viterbi_decode(
    scores: np.ndarray, states: np.ndarray, trans_fn, stay_bonus_per_step: np.ndarray | None = None
) -> list[int]:
    n_steps, k_states = scores.shape
    if n_steps == 0:
        return []
    dp = np.zeros((n_steps, k_states), dtype=np.float64)
    back = np.zeros((n_steps, k_states), dtype=np.int16)
    dp[0] = scores[0]

    diff_mat = np.abs(states[:, None] - states[None, :])
    trans = np.vectorize(trans_fn, otypes=[np.float64])(diff_mat)
    eye_k = np.eye(k_states, dtype=np.float64)

    for i in range(1, n_steps):
        t_mat = trans
        if stay_bonus_per_step is not None:
            t_mat = trans + stay_bonus_per_step[i] * eye_k
        cand = dp[i - 1][:, None] + t_mat
        best_prev = np.argmax(cand, axis=0)
        dp[i] = cand[best_prev, np.arange(k_states)] + scores[i]
        back[i] = best_prev

    path = [int(np.argmax(dp[-1]))]
    for i in range(n_steps - 1, 0, -1):
        path.append(int(back[i, path[-1]]))
    path.reverse()
    return [int(states[idx]) for idx in path]


def viterbi_decode_matrix(log_emit: np.ndarray, trans_mats: list[np.ndarray] | np.ndarray) -> list[int]:
    n_steps, k_states = log_emit.shape
    if n_steps == 0:
        return []
    dp = np.zeros((n_steps, k_states), dtype=np.float64)
    back = np.zeros((n_steps, k_states), dtype=np.int16)
    dp[0] = log_emit[0]
    per_step = isinstance(trans_mats, list)
    for i in range(1, n_steps):
        t_mat = trans_mats[i] if per_step else trans_mats
        cand = dp[i - 1][:, None] + t_mat
        best_prev = np.argmax(cand, axis=0)
        dp[i] = cand[best_prev, np.arange(k_states)] + log_emit[i]
        back[i] = best_prev
    path = [int(np.argmax(dp[-1]))]
    for i in range(n_steps - 1, 0, -1):
        path.append(int(back[i, path[-1]]))
    path.reverse()
    return path


def fold_melody_midi(m: int) -> int:
    while m > MEL_HI:
        m -= 12
    while m < MEL_LO:
        m += 12
    return m


def fold_bass_midi(m: int) -> int:
    while m < BASS_LO:
        m += 12
    while m > BASS_HI:
        m -= 12
    return m


def fold_comp_bass_midi(m: int) -> int:
    while m < 36:
        m += 12
    while m > 52:
        m -= 12
    return m


CHORD_TEMPLATES: tuple[tuple[str, tuple[int, ...]], ...] = (
    ('maj', (0, 4, 7)),
    ('min', (0, 3, 7)),
    ('7', (0, 4, 7, 10)),
    ('m7', (0, 3, 7, 10)),
    ('maj7', (0, 4, 7, 11)),
    ('dim7', (0, 3, 6, 9)),
    ('sus4', (0, 5, 7)),
)


def compute_rolling_ref(curve: np.ndarray, global_floor: float) -> np.ndarray:
    """Compute ~4 s rolling 90th-percentile envelope anchored by a global floor."""
    n_frames = len(curve)
    half_w = 200
    sampled_idx = np.arange(0, n_frames, 5)
    sampled_vals = np.empty(len(sampled_idx), dtype=np.float64)
    for k, idx in enumerate(sampled_idx):
        lo = max(0, idx - half_w)
        hi = min(n_frames, idx + half_w + 1)
        sampled_vals[k] = np.percentile(curve[lo:hi], 90)
    ref = np.interp(np.arange(n_frames), sampled_idx, sampled_vals)
    return np.maximum(ref, global_floor)


def decode_beats_bass_and_chords(
    A: np.ndarray,
    onset_A: np.ndarray,
    chroma_weight: np.ndarray,
    grid_steps: list[dict],
    n_frames: int,
    is_frentic: bool,
) -> tuple[list[dict], np.ndarray]:
    """Decode beat-level Viterbi bass and 7-template chords (84 states)."""
    n_steps = len(grid_steps)
    n_beats = int(math.ceil(n_steps / 4))
    bass_states = np.arange(36, 56)  # C2..G3

    # Also build beat chroma (MIDI 45..81) and beat activity
    beat_info: list[dict] = []
    bass_scores = np.zeros((n_beats, len(bass_states)), dtype=np.float64)

    for b in range(n_beats):
        s_lo = b * 4
        s_hi = min(n_steps, (b + 1) * 4)
        t0 = grid_steps[s_lo]['t']
        t1 = grid_steps[s_hi]['t'] if s_hi < n_steps else min(n_frames, t0 + 44)
        t1 = max(t0 + 4, min(n_frames, t1))

        t_att = min(t1, t0 + 10)
        seg = A[:, t0:t1]
        att_seg = A[:, t0:t_att]
        mean_vec = 0.65 * np.mean(seg, axis=1) + 0.35 * np.mean(att_seg, axis=1)

        # Bass score in C2..G3 (with gentle octave harmonic blending for bass instruments)
        row_b = np.zeros(len(bass_states), dtype=np.float64)
        for idx_b, m in enumerate(bass_states):
            base_val = float(mean_vec[m - MIDI_LO])
            oct_val = float(mean_vec[m + 12 - MIDI_LO]) if (m + 12) <= MIDI_HI else 0.0
            # Prefer real sub-bass octave when present, avoid muddy subharmonic below C2
            val = (base_val + 0.32 * oct_val) * float(chroma_weight[m % 12])
            if m < 48 and base_val < 0.14 * max(oct_val, 1e-9):
                val *= 0.55
            row_b[idx_b] = val
        b_max = max(float(np.max(row_b)), 1e-9)
        bass_scores[b] = np.log((row_b / b_max) + 0.03)

        # Beat chroma from MIDI 45..81 for chord template scoring
        c_vec = np.zeros(12, dtype=np.float64)
        for m in range(45, 82):
            c_vec[m % 12] += float(mean_vec[m - MIDI_LO])
        c_sum = max(float(np.sum(c_vec)), 1e-9)
        c_vec /= c_sum

        low_energy = float(np.sum(np.sort(mean_vec[:24])[-3:]))
        mid_energy = float(np.sum(np.sort(mean_vec[(48 - MIDI_LO) : (69 - MIDI_LO + 1)])[-4:]))
        beat_info.append({
            'beat': b,
            'bar_beat': b % 4,
            't0': t0,
            't1': t1,
            'chroma': c_vec,
            'low_energy': low_energy,
            'mid_energy': mid_energy,
            'mean_vec': mean_vec,
        })

    # Bass transition matrix: strong stay on same pitch within bars, smooth 4th/5th/step changes
    stay_bonus = np.array(
        [0.42 if (b % 2 == 1) else (0.14 if (b % 4 == 0) else 0.24) for b in range(n_beats)],
        dtype=np.float64,
    )
    decoded_bass = viterbi_decode(
        bass_scores,
        bass_states,
        lambda d: 0.22 if d == 0 else (-0.08 if d in (2, 3, 4, 5, 7) else (-0.28 if d == 12 else -0.35 - 0.02 * d)),
        stay_bonus_per_step=stay_bonus,
    )

    # 84 chord states = 12 roots * 7 templates
    n_tmpls = len(CHORD_TEMPLATES)
    n_chords = 12 * n_tmpls
    chord_emit = np.zeros((n_beats, n_chords), dtype=np.float64)
    chord_pcs_table: list[tuple[int, set[int], tuple[int, ...]]] = []
    for root in range(12):
        for _name, intervals in CHORD_TEMPLATES:
            pcs = tuple((root + iv) % 12 for iv in intervals)
            chord_pcs_table.append((root, set(pcs), pcs))

    role_weights = (1.30, 1.15, 0.92, 0.72)
    for b in range(n_beats):
        c_vec = beat_info[b]['chroma']
        bass_pc = decoded_bass[b] % 12
        for c_idx, (root, pc_set, pcs_ordered) in enumerate(chord_pcs_table):
            pos = 0.0
            w_tot = 0.0
            for k_i, pc in enumerate(pcs_ordered):
                w = role_weights[min(k_i, len(role_weights) - 1)]
                pos += w * float(c_vec[pc])
                w_tot += w
            pos /= (w_tot ** 0.72)
            neg = sum(float(c_vec[pc]) for pc in range(12) if pc not in pc_set)
            if bass_pc == root:
                bass_agree = 0.34
            elif bass_pc in pc_set:
                bass_agree = 0.12
            else:
                bass_agree = -0.24
            chord_emit[b, c_idx] = (pos * 2.2 - 0.42 * neg + bass_agree) * 3.0

    # Transition matrix across 84 chords
    base_trans = np.full((n_chords, n_chords), -0.34, dtype=np.float64)
    for i, (r1, _s1, _p1) in enumerate(chord_pcs_table):
        for j, (r2, _s2, _p2) in enumerate(chord_pcs_table):
            if i == j:
                base_trans[i, j] = 0.0
            else:
                r_diff = (r2 - r1) % 12
                if r_diff == 0:
                    base_trans[i, j] = -0.10
                elif r_diff in (5, 7):
                    base_trans[i, j] = -0.12
                elif r_diff in (2, 3, 4, 8, 9, 10):
                    base_trans[i, j] = -0.18

    trans_list: list[np.ndarray] = []
    eye_c = np.eye(n_chords, dtype=np.float64)
    for b in range(n_beats):
        sb = (0.48 if is_frentic else 0.75) if (b % 2 == 1) else ((0.18 if is_frentic else 0.25) if (b % 4 == 0) else 0.36)
        trans_list.append(base_trans + sb * eye_c)

    chord_path = viterbi_decode_matrix(chord_emit, trans_list)

    for b in range(n_beats):
        root, pc_set, pcs_ordered = chord_pcs_table[chord_path[b]]
        beat_info[b]['bass_raw'] = decoded_bass[b]
        beat_info[b]['bass_midi'] = fold_bass_midi(decoded_bass[b])
        beat_info[b]['comp_bass_midi'] = fold_comp_bass_midi(decoded_bass[b])
        beat_info[b]['chord_root'] = root
        beat_info[b]['chord_pcs'] = pc_set
        beat_info[b]['chord_ordered'] = pcs_ordered

    return beat_info, beat_info_low_p90(beat_info)


def beat_info_low_p90(beat_info: list[dict]) -> np.ndarray:
    if not beat_info:
        return np.array([1.0, 1.0], dtype=np.float64)
    lows = np.array([b['low_energy'] for b in beat_info], dtype=np.float64)
    mids = np.array([b['mid_energy'] for b in beat_info], dtype=np.float64)
    return np.array([max(float(np.percentile(lows, 90)), 1e-6), max(float(np.percentile(mids, 90)), 1e-6)], dtype=np.float64)


def score_step_melody(
    A: np.ndarray,
    onset_A: np.ndarray,
    midis: np.ndarray,
    chroma_weight: np.ndarray,
    chord_pcs: set[int],
    t: int,
    n_frames: int,
    lead_midis: np.ndarray,
) -> tuple[np.ndarray, float, float]:
    """Score C4..C6 right-hand singing melody with 0.72 sustain + 0.28 onset weighting."""
    w_start = min(n_frames - 1, t + 1)
    w_end = min(n_frames, t + 7)
    prev_end = max(1, t)
    prev_start = max(0, t - 5)
    o_start = max(0, t - 1)
    o_end = min(n_frames, t + 4)

    sustain_vec = np.mean(A[:, w_start:w_end], axis=1)
    prev_vec = np.mean(A[:, prev_start:prev_end], axis=1) if prev_end > prev_start else np.zeros_like(sustain_vec)
    delta_vec = np.maximum(0.0, sustain_vec - 0.66 * prev_vec)
    flux_vec = np.max(onset_A[:, o_start:o_end], axis=1)
    onset_vec = 0.62 * delta_vec + 0.38 * flux_vec

    row = np.zeros(len(lead_midis), dtype=np.float64)
    best_sustain = 0.0
    best_onset = 0.0

    for m in range(MEL_LO, MIDI_HI + 1):
        src_idx = m - MIDI_LO
        pitch = fold_melody_midi(m)
        dst_idx = pitch - MEL_LO

        f0_sus = float(sustain_vec[src_idx])
        f0_on = float(onset_vec[src_idx])

        # Attenuate pure 2nd-harmonic bleeds from lower octave when lower note clearly dominates
        if m - 12 >= MIDI_LO:
            low_sus = float(sustain_vec[src_idx - 12])
            low_on = float(onset_vec[src_idx - 12])
            if f0_sus < low_sus * 0.34 and f0_on < low_on * 0.44:
                f0_sus *= 0.28
                f0_on *= 0.28

        # Singing right-hand register preference (G4..Bb5 carries acoustic leads cleanly)
        if pitch < 65:
            reg = 0.68
        elif pitch < 67:
            reg = 0.92
        elif pitch < 80:
            reg = 1.25
        elif pitch < 83:
            reg = 1.15
        else:
            reg = 0.88

        chord_bonus = 1.14 if (pitch % 12) in chord_pcs else 1.0
        # Sustained-prominence formula: 0.72 * sustain + 0.28 * onset
        prom = 0.72 * f0_sus + 0.28 * f0_on
        val = prom * reg * float(chroma_weight[pitch % 12]) * chord_bonus

        if val > row[dst_idx]:
            row[dst_idx] = val
        if prom * reg > best_sustain:
            best_sustain = prom * reg
        if f0_on * reg > best_onset:
            best_onset = f0_on * reg

    # Gentle upper-octave preference when upper register clearly sings alongside its octave lower
    for low_i in range(0, len(lead_midis) - 12):
        if lead_midis[low_i + 12] <= 82 and row[low_i + 12] >= row[low_i] * 0.66:
            row[low_i + 12] *= 1.18

    mx = float(np.max(row))
    if mx > 1e-9:
        row /= mx
    return row, best_sustain, best_onset


def choose_fill_pitch(mel_midi: int, chord_pcs: set[int], avg_vec: np.ndarray) -> int:
    """Pick a crisp consonant inner-groove fill pitch near active melody without semitone rub."""
    if not chord_pcs:
        return mel_midi
    best_m = mel_midi
    best_sc = -1e9
    for cand in range(max(MEL_LO, mel_midi - 10), min(MEL_HI, mel_midi + 7) + 1):
        interval = abs(cand - mel_midi)
        if interval in (1, 2):
            continue
        if (cand % 12) not in chord_pcs and cand != mel_midi:
            continue
        # Prefer consonant 3rds/4ths/5ths/6ths smoothly below melody, or light octave/unison echo
        act_sc = float(avg_vec[cand - MIDI_LO])
        interval_pref = 0.35 if interval in (3, 4, 5, 7, 8, 9) else (0.18 if interval == 12 else -0.10)
        if cand < mel_midi:
            interval_pref += 0.14
        sc = act_sc + interval_pref
        if sc > best_sc:
            best_sc = sc
            best_m = cand
    return best_m


def measure_acoustic_duration(
    A: np.ndarray,
    midi: int,
    t: int,
    next_primary_t: int,
    max_cs: int,
    beat_cs: float,
) -> int:
    """Measure true acoustic sustain duration (durCs) directly from NMF+salience decay."""
    src_idx = midi - MIDI_LO
    n_frames = A.shape[1]
    pk = max(float(np.max(A[src_idx, t : min(n_frames, t + 8)])), 1e-9)
    max_cap = int(round(min(185, beat_cs * 3.4)))
    limit = min(next_primary_t - t - 2, max_cs - t - 2, max_cap)
    if limit <= 14:
        return max(12, min(max_cs - t - 2, next_primary_t - t - 2))

    thresh = pk * 0.16
    dur = 14
    for dt in range(14, limit + 1, 2):
        val = float(A[src_idx, min(n_frames - 1, t + dt)])
        if val >= thresh:
            dur = dt
        elif dt >= 18:
            # Allow a brief 2-step dip only if it recovers immediately
            la4 = float(A[src_idx, min(n_frames - 1, t + dt + 4)])
            la6 = float(A[src_idx, min(n_frames - 1, t + dt + 6)])
            if max(la4, la6) < thresh:
                break
    return max(12, min(limit, dur))


def choose_voice_led_chord(
    chord_root: int,
    chord_ordered: tuple[int, ...],
    mel_midi: int,
    prev_voicing: tuple[int, ...],
    include_three_notes: bool,
) -> tuple[int, ...]:
    """Select smooth voice-led chord voicing in MIDI 46..61, strictly >= 3 semitones below lead."""
    top_limit = min(61, mel_midi - 3)
    lo_limit = max(46, top_limit - 14)
    if top_limit <= lo_limit + 4:
        lo_limit = 43

    # Build available pitch candidates matching chord pitch classes in [lo_limit..top_limit]
    allowed_pcs = set(chord_ordered)
    pool = [m for m in range(lo_limit, top_limit + 1) if (m % 12) in allowed_pcs]
    if len(pool) < 2:
        pool = [m for m in range(44, top_limit + 1) if (m % 12) in allowed_pcs]
    if not pool:
        return ()

    # Prefer essential 3rd and 7th/5th voices for transparent harmony without bass doubling
    core_pcs = set(chord_ordered[1:])
    target_k = 3 if (include_three_notes and len(pool) >= 3) else min(2, len(pool))

    best_voicing: tuple[int, ...] = ()
    best_cost = 1e9

    def search_combos(start_idx: int, curr: list[int]) -> None:
        nonlocal best_voicing, best_cost
        if len(curr) == target_k:
            # Require at least one color tone (3rd/4th/7th) and >= 3 semitone spacing between adjacent notes
            for k in range(len(curr) - 1):
                if curr[k + 1] - curr[k] < 3 or curr[k + 1] - curr[k] > 9:
                    return
            if len({m % 12 for m in curr}) < len(curr):
                return
            pcs_here = {m % 12 for m in curr}
            has_color = any(pc in pcs_here for pc in core_pcs)
            color_pen = 0.0 if has_color else 12.0
            center = sum(curr) / len(curr)
            center_pen = abs(center - 54.0) * 0.45
            if prev_voicing and len(prev_voicing) >= 2:
                motion = sum(min(abs(v - pv) for pv in prev_voicing) for v in curr)
            else:
                motion = 0.0
            cost = motion + color_pen + center_pen
            if cost < best_cost:
                best_cost = cost
                best_voicing = tuple(curr)
            return
        for idx in range(start_idx, len(pool)):
            curr.append(pool[idx])
            search_combos(idx + 1, curr)
            curr.pop()

    search_combos(0, [])
    if not best_voicing and len(pool) >= 2:
        best_voicing = (pool[0], pool[min(len(pool) - 1, 1)])
    return best_voicing


def rebalance_lanes(rows: list[list[int]], max_cs: int) -> None:
    """Assign and rebalance lanes in 0..4 while keeping dt >= 26 cs same-lane & <4 repeats."""
    n = len(rows)
    if n == 0:
        return

    # Initial pitch-contour quantile lanes
    pitches = [r[1] for r in rows]
    sorted_p = sorted(pitches)
    rev_p = sorted_p[::-1]
    ideal_lanes: list[int] = []
    for p in pitches:
        rank = (sorted_p.index(p) + (n - 1 - rev_p.index(p)) + 1) / 2.0
        ideal_lanes.append(min(4, int((5.0 * rank) / n)))

    def is_legal_at(idx: int, cand_lane: int, cur_lanes: list[int]) -> bool:
        t = rows[idx][0]
        # Same lane dt >= 26 before and after
        for j in range(idx - 1, -1, -1):
            if t - rows[j][0] >= 26:
                break
            if cur_lanes[j] == cand_lane:
                return False
        for j in range(idx + 1, n):
            if rows[j][0] - t >= 26:
                break
            if cur_lanes[j] == cand_lane:
                return False
        # Avoid 4 consecutive identical lanes covering index `idx`
        tmp = cur_lanes[idx]
        cur_lanes[idx] = cand_lane
        bad = False
        lo = max(0, idx - 3)
        hi = min(n, idx + 4)
        for s in range(lo, hi - 3):
            if cur_lanes[s] == cur_lanes[s + 1] == cur_lanes[s + 2] == cur_lanes[s + 3]:
                bad = True
                break
        cur_lanes[idx] = tmp
        return not bad

    # Forward assignment respecting ideal contour & same-lane constraint
    lanes = [-1] * n
    counts = [0] * 5
    for i in range(n):
        t = rows[i][0]
        ideal = ideal_lanes[i]
        cands = []
        for l_c in range(5):
            # Check only past indices since forward isn't assigned yet
            prev_ok = True
            for j in range(i - 1, -1, -1):
                if t - rows[j][0] >= 26:
                    break
                if lanes[j] == l_c:
                    prev_ok = False
                    break
            rep_ok = not (i >= 3 and lanes[i - 1] == lanes[i - 2] == lanes[i - 3] == l_c)
            if prev_ok and rep_ok:
                score = abs(l_c - ideal) * 2.0 + (counts[l_c] / max(1, i)) * 2.5
                cands.append((score, l_c))
        chosen = min(cands)[1] if cands else ((ideal + 1) % 5)
        lanes[i] = chosen
        counts[chosen] += 1

    # Soft rebalancing into [14.5% .. 27.5%] target band (test asserts 12%..32%)
    min_cnt = max(1, int(math.ceil(n * 0.145)))
    max_cnt = int(math.floor(n * 0.275))

    for _pass in range(6):
        changed = False
        for over_l in range(5):
            if counts[over_l] <= max_cnt:
                continue
            # Prefer shifting soft fill notes first, then step-close notes
            order = sorted(
                [i for i in range(n) if lanes[i] == over_l],
                key=lambda i: (rows[i][5], abs(ideal_lanes[i] - over_l)),
            )
            for idx in order:
                if counts[over_l] <= max_cnt:
                    break
                best_target = -1
                best_score = 1e9
                for l_c in range(5):
                    if l_c == over_l or counts[l_c] >= max_cnt:
                        continue
                    if is_legal_at(idx, l_c, lanes):
                        need_bonus = -5.0 if counts[l_c] < min_cnt else 0.0
                        sc = need_bonus + abs(l_c - ideal_lanes[idx]) + counts[l_c] * 0.05
                        if sc < best_score:
                            best_score = sc
                            best_target = l_c
                if best_target >= 0:
                    counts[over_l] -= 1
                    counts[best_target] += 1
                    lanes[idx] = best_target
                    changed = True
        for under_l in range(5):
            if counts[under_l] >= min_cnt:
                continue
            order = sorted(
                [i for i in range(n) if counts[lanes[i]] > min_cnt],
                key=lambda i: (rows[i][5], abs(under_l - ideal_lanes[i])),
            )
            for idx in order:
                if counts[under_l] >= min_cnt:
                    break
                old_l = lanes[idx]
                if counts[old_l] <= min_cnt:
                    continue
                if is_legal_at(idx, under_l, lanes):
                    counts[old_l] -= 1
                    counts[under_l] += 1
                    lanes[idx] = under_l
                    changed = True
        if not changed:
            break

    for i in range(n):
        rows[i][2] = lanes[i]


def verify_chart_contract(
    filename: str, chart: dict, backing: list[list[int]], is_frentic: bool
) -> None:
    """Assert every Meteor Concert + Guided Piano contract constraint."""
    rows = chart['rows']
    dur = chart['duration']
    max_cs = int(math.floor(dur * 100))
    n = len(rows)
    nps = n / dur
    assert nps > 2.85, f"{filename}: NPS too low ({nps:.2f})"

    same_lane_last: dict[int, int] = {}
    counts = [0] * 5
    holds = 0
    for idx, r in enumerate(rows):
        assert len(r) == 7, f"{filename}: row {idx} expected 7-tuple, got {r}"
        t, midi, lane, hold, bass, vel, play_dur = r
        assert MEL_LO <= midi <= MEL_HI, f"{filename}: midi {midi} out of {MEL_LO}..{MEL_HI}"
        assert 0 <= lane <= 4, f"{filename}: lane {lane} invalid"
        assert BASS_LO <= bass <= BASS_HI, f"{filename}: bass {bass} out of range"
        assert 40 <= vel <= 95, f"{filename}: vel {vel} out of range"
        assert 12 <= play_dur <= 220, f"{filename}: play_dur {play_dur} out of range"
        assert t + hold <= max_cs, f"{filename}: hold extends past duration ({t}+{hold}>{max_cs})"
        if idx > 0:
            dt = t - rows[idx - 1][0]
            assert dt >= 13, f"{filename}: dt={dt} < 13 at idx {idx} (t={t})"
        if lane in same_lane_last:
            sdt = t - same_lane_last[lane]
            assert sdt >= 26, f"{filename}: same-lane dt={sdt} < 26 on lane {lane} at t={t}"
        same_lane_last[lane] = t
        if idx >= 3 and lane == rows[idx - 1][2] == rows[idx - 2][2] == rows[idx - 3][2]:
            raise AssertionError(f"{filename}: 4 consecutive notes on lane {lane} at t={t}")
        counts[lane] += 1
        if hold > 0:
            holds += 1

    assert holds > 0, f"{filename}: must contain at least one sustained hold note"
    for l_idx, cnt in enumerate(counts):
        pct = cnt / n
        assert 0.125 <= pct <= 0.315, f"{filename}: lane {l_idx} pct={pct:.3f} outside 12.5%..31.5%"

    last_end = max(r[0] + r[3] for r in rows)
    assert last_end > 0.92 * max_cs, f"{filename}: chart ends early ({last_end} <= {0.92 * max_cs})"

    for b_idx, b in enumerate(backing):
        assert len(b) == 4, f"{filename}: backing {b_idx} expected 4-tuple"
        bt, bm, bd, bv = b
        assert 36 <= bm <= 84, f"{filename}: backing midi {bm} invalid"
        assert 10 <= bd <= 220, f"{filename}: backing dur {bd} invalid"
        assert 20 <= bv <= 95, f"{filename}: backing vel {bv} invalid"
        assert bt + bd <= max_cs + 2, f"{filename}: backing overflows duration"
        if b_idx > 0:
            assert (bt, bm) >= (backing[b_idx - 1][0], backing[b_idx - 1][1]), f"{filename}: backing unsorted"


def transcribe_track(
    filename: str, bpm: int, offset_cs: int, is_frentic: bool
) -> tuple[dict, list[list[int]]]:
    wav_path = AUDIO_DIR / filename
    x = load_wav_mono(wav_path)
    duration = len(x) / RATE
    max_cs = int(math.floor(duration * 100))

    # 1. Dual-resolution STFT + gentle HPSS
    mag_low, freqs_low = chunked_stft_mag(x, 8192, HOP, 40.0, 450.0)
    mag_hi, freqs_hi = chunked_stft_mag(x, 4096, HOP, 450.0, 6000.0)

    h_low = apply_gentle_hpss(mag_low, ht=7, hf=19, p_weight=0.28)
    h_hi = apply_gentle_hpss(mag_hi, ht=7, hf=13, p_weight=0.28)

    n_frames = min(h_low.shape[0], h_hi.shape[0])
    freqs = np.concatenate([freqs_low, freqs_hi]).astype(np.float64)
    V = np.hstack([h_low[:n_frames], h_hi[:n_frames]]).T

    # 2. KL-NMF + Harmonic-Sum Salience blend
    midis, W = build_harmonic_dictionary(freqs)
    H = solve_kl_nmf(V, W, len(midis), n_iter=38)
    H_s = H.copy()
    H_s[:, 1:-1] = 0.22 * H[:, :-2] + 0.56 * H[:, 1:-1] + 0.22 * H[:, 2:]

    sal = compute_harmonic_salience(V, freqs, midis)
    sal_s = sal.copy()
    sal_s[:, 1:-1] = 0.20 * sal[:, :-2] + 0.60 * sal[:, 1:-1] + 0.20 * sal[:, 2:]

    H_norm = H_s / max(float(np.percentile(H_s, 98.5)), 1e-9)
    S_norm = sal_s / max(float(np.percentile(sal_s, 98.5)), 1e-9)
    A = 0.56 * H_norm + 0.44 * np.sqrt(np.maximum(H_norm * S_norm, 0.0))

    # Data-driven global chroma from MIDI 45..84 (preserving jazz/swing accidentals)
    chroma = np.zeros(12, dtype=np.float64)
    for idx, m in enumerate(midis):
        if 45 <= m <= 84:
            chroma[int(m) % 12] += float(np.sum(A[idx]))
    max_chroma = max(float(np.max(chroma)), 1e-9)
    chroma_ratios = chroma / max_chroma
    chroma_weight = np.where(chroma_ratios < 0.22, 0.35, 0.66 + 0.34 * chroma_ratios)

    onset_A = np.zeros_like(A)
    onset_A[:, 2:-2] = np.maximum(0.0, A[:, 3:-1] - 0.62 * A[:, :-4])

    # Envelope curves for global + rolling rest gating
    mel_slice = A[(MEL_LO - MIDI_LO) : (MEL_HI - MIDI_LO + 1)]
    mel_env = np.sum(np.sort(mel_slice, axis=0)[-3:], axis=0)
    mel_global_p90 = max(float(np.percentile(mel_env, 90)), 1e-6)
    mel_local_ref = compute_rolling_ref(mel_env, mel_global_p90 * 0.14)

    # Tonal high-band spectral flux for tight onset snapping
    hi_mask = (freqs >= 320.0) & (freqs <= 4500.0)
    log_v = np.log1p(V[hi_mask] * 120.0)
    spec_flux = np.zeros(n_frames, dtype=np.float64)
    spec_flux[1:] = np.sum(np.maximum(0.0, log_v[:, 1:] - log_v[:, :-1]), axis=0)

    mel_reg_w = np.array(
        [0.0 if m < 58 else (0.70 if m < 64 else 1.25) for m in midis],
        dtype=np.float64,
    )[:, None]
    mel_onset_curve = np.sum(onset_A * mel_reg_w, axis=0)
    comb_flux = (mel_onset_curve / (np.median(mel_onset_curve) + 1e-9)) + 0.60 * (
        spec_flux / (np.median(spec_flux) + 1e-9)
    )

    # 3. Walk all 16th-note grid steps
    beat_cs = 6000.0 / bpm
    step16_cs = beat_cs / 4.0
    lead_midis = np.arange(MEL_LO, MEL_HI + 1)

    grid_steps: list[dict] = []
    step_idx = 0
    while offset_cs + step_idx * step16_cs < n_frames - 14:
        grid_t = int(round(offset_cs + step_idx * step16_cs))
        lo_t = max(2, grid_t - 3)
        hi_t = min(n_frames - 6, grid_t + 4)
        best_t = grid_t
        best_sc = -1.0
        for j in range(lo_t, hi_t):
            if comb_flux[j] > best_sc:
                best_sc = float(comb_flux[j])
                best_t = j
        if step_idx == 0:
            best_t = max(offset_cs - 1, min(offset_cs + 2, best_t))

        grid_steps.append({
            'step': step_idx,
            'beat': step_idx // 4,
            'bar_beat': (step_idx // 4) % 4,
            'step_mod': step_idx % 16,
            't': best_t,
            'grid_t': grid_t,
            'flux_sc': best_sc,
            'mel_env': float(np.mean(mel_env[max(0, best_t) : min(n_frames, best_t + 5)])),
            'mel_ref': float(mel_local_ref[best_t]),
        })
        step_idx += 1

    # 4. Decode beat-level Viterbi bass & 7-template harmony
    beat_info, low_mid_p90 = decode_beats_bass_and_chords(
        A, onset_A, chroma_weight, grid_steps, n_frames, is_frentic
    )
    low_p90, mid_p90 = float(low_mid_p90[0]), float(low_mid_p90[1])

    # 5. Score right-hand singing melody across ALL grid steps
    for st in grid_steps:
        b_info = beat_info[st['beat']]
        m_row, s_val, o_val = score_step_melody(
            A, onset_A, midis, chroma_weight, b_info['chord_pcs'], st['t'], n_frames, lead_midis
        )
        st['m_score'] = np.log(m_row + 0.025)
        st['mel_sustain'] = s_val
        st['mel_onset'] = o_val
        st['bassMidi'] = b_info['bass_midi']
        st['chord_pcs'] = b_info['chord_pcs']

    # Rest-gate active steps across the song before Viterbi melody decoding
    active_steps: list[dict] = []
    for st in grid_steps:
        if st['t'] >= max_cs - 12:
            continue
        is_tonal = st['mel_env'] >= max(mel_global_p90 * 0.09, st['mel_ref'] * 0.16)
        if is_tonal or (st['step_mod'] == 0 and st['mel_env'] >= mel_global_p90 * 0.05):
            active_steps.append(st)

    if active_steps:
        mel_scores = np.vstack([s['m_score'] for s in active_steps])
        mel_path = viterbi_decode(
            mel_scores,
            lead_midis,
            lambda d: 0.08 if d == 0 else (-0.02 if d <= 4 else (-0.11 if d <= 7 else (-0.28 if d == 12 else -0.22 - 0.03 * (d - 7)))),
        )
        for idx, st in enumerate(active_steps):
            st['midi'] = mel_path[idx]

    # Compute per-pitch onset and sustain directly on the decoded Viterbi melody path
    n_act = len(active_steps)
    for st in active_steps:
        m_idx = st['midi'] - MIDI_LO
        tt = st['t']
        p_sus = float(np.mean(A[m_idx, min(n_frames - 1, tt + 1) : min(n_frames, tt + 7)]))
        p_prev = float(np.mean(A[m_idx, max(0, tt - 5) : max(1, tt)])) if tt > 0 else 0.0
        p_flux = float(np.max(onset_A[m_idx, max(0, tt - 1) : min(n_frames, tt + 4)]))
        st['pitch_sus'] = p_sus
        st['pitch_onset'] = max(0.0, 0.62 * max(0.0, p_sus - 0.66 * p_prev) + 0.38 * p_flux)

    # Classify Primary Singing Melody Attacks vs Inner-Groove Fill Candidates
    for i, st in enumerate(active_steps):
        lo = max(0, i - 8)
        hi = min(n_act, i + 8)
        local_p_on_p85 = max(float(np.percentile([p['pitch_onset'] for p in active_steps[lo:hi]], 85)), 1e-6)
        prev_midi = active_steps[i - 1]['midi'] if i > 0 else -1
        is_turn = st['midi'] != prev_midi
        is_downbeat = st['step_mod'] == 0
        is_beat = (st['step_mod'] % 4) == 0
        is_eighth = (st['step_mod'] % 2) == 0
        p_ratio = st['pitch_onset'] / local_p_on_p85
        re_artic = st['pitch_onset'] >= st['pitch_sus'] * (0.30 if is_frentic else 0.34)

        st['is_primary'] = (
            is_downbeat
            or (is_turn and (p_ratio >= 0.28 or (is_eighth and st['mel_sustain'] >= st['mel_ref'] * 0.14)))
            or (not is_turn and p_ratio >= (0.46 if is_frentic else 0.56) and (is_frentic or is_beat) and re_artic)
        )
        metric_bonus = 3.2 if is_downbeat else (1.1 if is_beat else (0.55 if is_eighth else 0.0))
        turn_bonus = 1.05 if is_turn else 0.0
        primary_bonus = 1.6 if st['is_primary'] else 0.0
        st['pick_weight'] = primary_bonus + min(2.2, p_ratio * 1.1) + metric_bonus + turn_bonus

    # Identify active bar downbeats to guarantee >= 21 cs clearance before each downbeat
    downbeat_times = [s['t'] for s in active_steps if s['step_mod'] == 0 and s['t'] < max_cs - 16]

    def clears_downbeat(t: int, is_db: bool) -> bool:
        if is_db:
            return True
        for db_t in downbeat_times:
            diff = db_t - t
            if 0 < diff < 21:
                return False
        return True

    # 6. Select Primary Singing Attacks first (`dt >= 13 cs`, clearing downbeats, avoiding held-note chatter)
    selected: list[dict] = []
    for st in active_steps:
        is_db = st['step_mod'] == 0
        if not st['is_primary']:
            continue
        if not clears_downbeat(st['t'], is_db):
            continue
        last = selected[-1] if selected else None
        if last is not None and st['t'] - last['t'] < 13:
            last_db = last['step_mod'] == 0
            if is_db or (not last_db and st['pick_weight'] > last['pick_weight']):
                selected[-1] = st
            continue
        if (
            not is_db
            and last is not None
            and st['midi'] == last['midi']
            and st['t'] - last['t'] < (20 if is_frentic else 26)
        ):
            continue
        selected.append(st)

    # Cap primary count so sustained notes breathe cleanly and soft inner-groove fills balance target NPS
    max_primary = int(round(duration * (3.55 if is_frentic else 2.85)))
    if len(selected) > max_primary:
        removable = sorted(
            [s for s in selected if s['step_mod'] != 0],
            key=lambda s: s['pick_weight'],
        )
        drop_ids = {id(s) for s in removable[: len(selected) - max_primary]}
        selected = [s for s in selected if id(s) not in drop_ids]

    # Top up smoothly to target density with clean inner-groove fills
    target_nps = 3.92 if is_frentic else 3.35
    target_count = int(round(duration * target_nps))
    selected_ids = {id(s) for s in selected}

    fill_pool = sorted(
        [s for s in active_steps if id(s) not in selected_ids and clears_downbeat(s['t'], False)],
        key=lambda s: (-(1 if (s['step_mod'] % 2 == 0) else 0), -s['pick_weight']),
    )
    for cand in fill_pool:
        if len(selected) >= target_count:
            break
        if any(abs(cand['t'] - s['t']) < (14 if is_frentic else 16) for s in selected):
            continue
        cand['is_fill'] = True
        selected.append(cand)
        selected_ids.add(id(cand))

    # Emergency backfill if an unusually quiet track falls under contract min (> 2.95 nps)
    floor_count = int(math.ceil(duration * (3.72 if is_frentic else 3.20)))
    if len(selected) < floor_count:
        used_steps = {s['step'] for s in selected}
        extra_pool = sorted(
            [s for s in grid_steps if s['step'] not in used_steps and s['t'] < max_cs - 16 and clears_downbeat(s['t'], s['step_mod'] == 0)],
            key=lambda s: (-(1 if s['step_mod'] % 2 == 0 else 0), -s['flux_sc']),
        )
        for cand in extra_pool:
            if len(selected) >= floor_count:
                break
            if any(abs(cand['t'] - s['t']) < 13 for s in selected):
                continue
            cand['midi'] = int(lead_midis[int(np.argmax(cand['m_score']))])
            cand['is_fill'] = True
            cand['is_primary'] = cand['step_mod'] == 0
            selected.append(cand)

    selected.sort(key=lambda s: s['t'])
    while selected and selected[-1]['t'] >= max_cs - 15:
        selected.pop()

    # Ensure final bar reaches > 0.92 * duration (and keeps dt >= 13 cs)
    if selected and selected[-1]['t'] <= int(0.925 * max_cs):
        tail_cands = [
            s for s in grid_steps
            if int(0.93 * max_cs) <= s['t'] <= max_cs - 16
            and s['t'] - selected[-1]['t'] >= 13
            and clears_downbeat(s['t'], s['step_mod'] == 0)
        ]
        if tail_cands:
            best_tail = max(tail_cands, key=lambda s: s['mel_env'] + s['flux_sc'] * 0.2)
            best_tail['midi'] = int(lead_midis[int(np.argmax(best_tail['m_score']))])
            best_tail['is_fill'] = True
            selected.append(best_tail)

    # Track indices of primary attacks for acoustic phrase sustain lookahead
    prim_indices = [idx for idx, st in enumerate(selected) if not st.get('is_fill', False)]
    rows: list[list[int]] = []

    for i, st in enumerate(selected):
        t = st['t']
        is_fill = bool(st.get('is_fill', False))
        midi = st['midi']
        bass_midi = st['bassMidi']
        next_row_t = selected[i + 1]['t'] if i + 1 < len(selected) else max_cs - 2
        gap = next_row_t - t

        if is_fill:
            # Find preceding primary note to determine whether to play a consonant inner harmony ping
            prev_prim = None
            for pi in range(i - 1, -1, -1):
                if not selected[pi].get('is_fill', False):
                    prev_prim = selected[pi]
                    break
            mel_ref_m = prev_prim['midi'] if prev_prim is not None else midi
            b_mean = beat_info[st['beat']]['mean_vec']
            midi = choose_fill_pitch(mel_ref_m, st['chord_pcs'], b_mean)
            dur_cs = max(12, min(22 if is_frentic else 26, int(round(gap * 0.80)), max_cs - t - 2))
            vel_pct = int(round(46 + min(10.0, (st['mel_sustain'] / max(mel_global_p90 * 0.35, 1e-6)) * 6.0)))
            hold = 0
        else:
            # Find next primary attack for true acoustic sustain lookahead
            next_prim_t = max_cs - 2
            for p_idx in prim_indices:
                if p_idx > i:
                    next_prim_t = selected[p_idx]['t']
                    break
            raw_dur_cs = measure_acoustic_duration(A, midi, t, next_prim_t, max_cs, beat_cs)
            # Assign playable meteor hold tile when note clearly sustains across >= ~1 beat gap
            src_idx = midi - MIDI_LO
            pk_level = max(float(np.max(A[src_idx, t : min(n_frames, t + 6)])), 1e-9)
            tail_level = float(A[src_idx, min(n_frames - 1, t + 20)])
            sustained = tail_level >= pk_level * (0.24 if is_frentic else 0.27)
            hold = 0
            if sustained and gap >= min(48, int(round(beat_cs - 2))):
                hold = int(round(min(gap - 10, raw_dur_cs, beat_cs * 1.45, max_cs - t)))
                if hold < 18:
                    hold = 0
            dur_cs = max(raw_dur_cs, hold)
            if 22 <= next_prim_t - t <= int(round(beat_cs * 1.18)):
                g_lo = min(n_frames - 1, t + 8)
                g_hi = min(n_frames, max(g_lo + 1, next_prim_t - 4))
                if float(np.mean(mel_env[g_lo:g_hi])) >= mel_global_p90 * 0.14:
                    legato_floor = min(
                        next_prim_t - t - 2,
                        max_cs - t - 2,
                        int(round((next_prim_t - t) * 0.86)),
                    )
                    dur_cs = max(dur_cs, legato_floor)
            rel_amp = min(1.5, st['mel_sustain'] / max(mel_global_p90 * 0.25, 1e-6))
            vel_pct = int(round(min(90, max(78, 78 + 7.5 * math.sqrt(max(0.0, rel_amp))))))

        rows.append([t, midi, 0, hold, bass_midi, vel_pct, dur_cs])

    # Fallback guarantee for phrase hold tile if dense swing passages skipped long gaps
    if not any(r[3] > 0 for r in rows) and len(rows) >= 2:
        best_hold_idx = -1
        best_hold_score = -1.0
        for idx in range(len(rows)):
            nxt_t = rows[idx + 1][0] if idx + 1 < len(rows) else max_cs
            g = nxt_t - rows[idx][0]
            if g >= min(36, int(round(beat_cs * 0.78))) and g > best_hold_score:
                best_hold_score = float(g)
                best_hold_idx = idx
        if best_hold_idx >= 0:
            nxt_t = rows[best_hold_idx + 1][0] if best_hold_idx + 1 < len(rows) else max_cs
            g = nxt_t - rows[best_hold_idx][0]
            h_val = max(14, int(round(min(g - 8, beat_cs * 1.25, max_cs - rows[best_hold_idx][0]))))
            rows[best_hold_idx][3] = h_val
            rows[best_hold_idx][6] = max(rows[best_hold_idx][6], h_val)

    # Rebalance 5 lanes smoothly preserving melodic contour & contract limits
    rebalance_lanes(rows, max_cs)

    # Build lookup for active lead pitch at any centisecond
    lead_timeline = [(r[0], r[1]) for r in rows]

    def lead_near(t: int) -> int:
        best_m = 72
        for rt, rm in lead_timeline:
            if rt <= t + 6:
                best_m = rm
            else:
                break
        return best_m

    # 7. Clean Rest-Gated Polyphonic Backing:
    #    (a) Only genuine high-onset skipped 16th-note melodic turns (no rhythmic sludge!)
    #    (b) Clean beat-locked bass (`36..52`) + voice-led chords (`48..61`), gated strictly on silence/intro
    backing: list[list[int]] = []
    primary_set = {id(s) for s in selected if not s.get('is_fill', False)}

    # (a) Crisp high-onset rapid melodic passing turns + targeted melodic gap bridges
    mel_turns: list[list[int]] = []
    for i, st in enumerate(active_steps):
        if id(st) in selected_ids:
            continue
        t = st['t']
        if t < 6 or t >= max_cs - 16:
            continue
        lo = max(0, i - 6)
        hi = min(n_act, i + 6)
        local_on_p85 = max(float(np.percentile([p['mel_onset'] for p in active_steps[lo:hi]], 85)), 1e-6)
        prev_m = active_steps[i - 1]['midi'] if i > 0 else st['midi']
        nxt_m = active_steps[i + 1]['midi'] if i + 1 < n_act else st['midi']
        is_mel_turn = (st['midi'] != prev_m) or (st['midi'] != nxt_m)
        if not (is_mel_turn and st['mel_onset'] >= local_on_p85 * (0.76 if is_frentic else 0.90)):
            continue
        # Never clutter within +/- 8 cs of an existing row
        if any(abs(r[0] - t) < 8 for r in rows):
            continue
        dur_turn = 14 if is_frentic else 18
        vel_turn = 70 if (st['step_mod'] % 4 == 0) else 64
        mel_turns.append([t, st['midi'], min(dur_turn, max_cs - t - 2), vel_turn])

    # Targeted Melodic Gap-Bridge Pass: fill genuine active-phrase holes without touching silent rests
    mel_events = sorted([(r[0], r[6]) for r in rows] + [(m[0], m[2]) for m in mel_turns])
    bridge_added = 0
    for j in range(len(mel_events) - 1):
        t0, d0 = mel_events[j]
        t1, _ = mel_events[j + 1]
        gap = t1 - t0
        needs_bridge = (
            ((gap >= 36 and gap - d0 >= 14) or gap >= 52)
            if is_frentic
            else (gap >= 52 and gap - d0 >= 28)
        )
        if not needs_bridge:
            continue
        g_lo = min(n_frames - 1, t0 + 10)
        g_hi = min(n_frames, max(g_lo + 1, t1 - 8))
        if float(np.mean(mel_env[g_lo:g_hi])) < mel_global_p90 * (0.20 if is_frentic else 0.25):
            continue
        cands = [
            st
            for st in active_steps
            if t0 + 10 <= st['t'] <= t1 - 9
            and all(abs(r[0] - st['t']) >= 9 for r in rows)
            and all(abs(m[0] - st['t']) >= 9 for m in mel_turns)
        ]
        if not cands:
            continue
        best_st = max(
            cands,
            key=lambda s: (1.35 if s['step_mod'] % 2 == 0 else 1.0)
            * (s['pitch_sus'] + 0.45 * s['pitch_onset']),
        )
        mel_turns.append([best_st['t'], best_st['midi'], 18, 66])
        bridge_added += 1

    # Size turn/bridge durations smoothly up to the next melodic onset
    all_mel_onsets = sorted([r[0] for r in rows] + [m[0] for m in mel_turns])
    dur_cap = 34 if is_frentic else 40
    dur_min = 15 if is_frentic else 18
    for m in mel_turns:
        nxt_idx = bisect.bisect_right(all_mel_onsets, m[0])
        nxt = all_mel_onsets[nxt_idx] if nxt_idx < len(all_mel_onsets) else max_cs
        m[2] = max(12, min(dur_cap, max(dur_min, nxt - m[0] - 2), max_cs - m[0] - 2))
    backing.extend(mel_turns)

    # (b) Beat-locked rest-gated bass (`36..52`) + smooth voice-led chord voicings (`46..61`)
    last_bass_midi: int | None = None
    last_bass_t = -999
    last_voicing: tuple[int, ...] = ()
    last_chord_t = -999

    # Track 16th slots:
    # Base (105 BPM): bass on bar downbeat (0), `& of 2` syncopation (6), beat 3 (8); chords on (0), (6), (10)
    # Frentic (136 BPM): driving walking bass on quarters (0, 4, 8, 12); crisp swing chords on (0, 4, 8, 12)
    bass_slots = {0, 4, 8, 12} if is_frentic else {0, 6, 8}
    chord_slots = {0, 4, 8, 12} if is_frentic else {0, 6, 10}

    for st in grid_steps:
        t = st['t']
        if t < 4 or t >= max_cs - 16:
            continue
        mod = st['step_mod']
        b_info = beat_info[st['beat']]
        low_ok = b_info['low_energy'] >= low_p90 * 0.14
        mid_ok = b_info['mid_energy'] >= mid_p90 * 0.15
        mel_ok = st['mel_env'] >= mel_global_p90 * 0.10
        if not mel_ok:
            continue

        # Left-hand Bass
        if mod in bass_slots and low_ok:
            bm = b_info['comp_bass_midi']
            should_hit = (
                mod == 0
                or bm != last_bass_midi
                or (t - last_bass_t >= (34 if is_frentic else 50))
            )
            if should_hit:
                if is_frentic:
                    dur_b = 40 if mod in (0, 8) else 36
                    vel_b = 58 if mod in (0, 8) else 50
                else:
                    dur_b = 70 if mod == 0 else (54 if mod == 8 else 42)
                    vel_b = 55 if mod == 0 else (49 if mod == 8 else 43)
                backing.append([t, bm, min(dur_b, max_cs - t - 2), vel_b])
                last_bass_midi = bm
                last_bass_t = t

        # Smooth voice-led inner chord voicings
        if mod in chord_slots and mid_ok:
            mel_here = lead_near(t)
            include_three = (mod == 0) and (mel_here >= 67)
            voicing = choose_voice_led_chord(
                b_info['chord_root'], b_info['chord_ordered'], mel_here, last_voicing, include_three
            )
            if voicing and (mod == 0 or voicing != last_voicing or (t - last_chord_t >= (36 if is_frentic else 52))):
                if is_frentic:
                    dur_c = 34 if mod in (0, 8) else 28
                    vel_c = 40 if mod in (0, 8) else 34
                else:
                    dur_c = 62 if mod == 0 else 40
                    vel_c = 36 if mod == 0 else 30
                d_clamped = min(dur_c, max_cs - t - 2)
                if d_clamped >= 12:
                    for cm in voicing:
                        backing.append([t, cm, d_clamped, vel_c])
                    last_voicing = voicing
                    last_chord_t = t

    backing.sort(key=lambda b: (b[0], b[1]))
    lead_hits = [(r[0], r[1]) for r in rows]
    clean_backing = [
        b for b in backing if not any(abs(lt - b[0]) <= 4 and lm == b[1] for lt, lm in lead_hits)
    ]

    chart = {'bpm': bpm, 'offset': offset_cs / 100.0, 'duration': duration, 'rows': rows}
    verify_chart_contract(filename, chart, clean_backing, is_frentic)

    prim_cnt = sum(1 for s in selected if not s.get('is_fill', False))
    print(
        f"{filename}: lead={len(rows)} ({len(rows)/duration:.2f} nps, primary={prim_cnt}, fill={len(rows)-prim_cnt}), "
        f"holds={sum(1 for r in rows if r[3] > 0)}, "
        f"backing={len(clean_backing)} (bridges={bridge_added}), "
        f"lanes={[sum(1 for r in rows if r[2] == l) for l in range(5)]}",
        file=sys.stderr,
    )
    return chart, clean_backing


def format_chart_ts(obj: dict) -> str:
    rows_str = ',\n    '.join(json.dumps(r, separators=(',', ':')) for r in obj['rows'])
    return (
        f'{{"bpm":{obj["bpm"]},"offset":{obj["offset"]},"duration":{obj["duration"]},"rows":[\n'
        f'    {rows_str}\n  ]\n}}'
    )


def format_backing_ts(rows: list[list[int]]) -> str:
    chunks = []
    for i in range(0, len(rows), 10):
        chunks.append(', '.join(json.dumps(r, separators=(',', ':')) for r in rows[i : i + 10]))
    body = ',\n  '.join(chunks)
    return f'[\n  {body}\n]'


def render_audition_wavs(
    base_chart: dict,
    base_backing: list[list[int]],
    alert_chart: dict,
    alert_backing: list[list[int]],
    out_dir: Path,
) -> None:
    """Synthesize audition WAVs using `piano.ogg` with exact chart `durCs` & `velPct`."""
    import av

    container = av.open(str(AUDIO_DIR / 'keys' / 'piano.ogg'))
    stream = container.streams.audio[0]
    bank = np.concatenate([frame.to_ndarray().reshape(-1) for frame in container.decode(stream)]).astype(
        np.float64
    )
    if np.max(np.abs(bank)) > 1.5:
        bank /= 32768.0
    roots = [36 + 3 * i for i in range(21)]
    slot_len = 5 * RATE

    def synthesize_slice(
        rows: list[list[int]], backing: list[list[int]], t_start: float, t_end: float, out_path: Path
    ) -> None:
        total_len = int(math.ceil((t_end - t_start + 1.0) * RATE))
        mix = np.zeros(total_len, dtype=np.float64)

        events: list[tuple[float, int, float, float]] = []
        for r in rows:
            t = r[0] / 100.0
            if t < t_start or t > t_end:
                continue
            midi = r[1]
            hold = r[3] / 100.0
            vel = r[5] / 100.0
            play_dur = r[6] / 100.0
            dur = max(0.12, max(hold, play_dur))
            events.append((t, midi, dur, vel))

        for b in backing:
            t = b[0] / 100.0
            if t < t_start or t > t_end:
                continue
            events.append((t, b[1], b[2] / 100.0, b[3] / 100.0))

        tau = 0.088 * RATE
        for t, midi, dur, vel in events:
            root = min(roots, key=lambda n: abs(midi - n))
            slot_idx = roots.index(root)
            rate_ratio = 2.0 ** ((midi - root) / 12.0)
            src = bank[slot_idx * slot_len : (slot_idx + 1) * slot_len - 441]
            out_n = min(len(mix), int((dur + 0.40) * RATE))
            src_pos = np.arange(out_n, dtype=np.float64) * rate_ratio
            src_pos = src_pos[src_pos < len(src) - 1]
            i0 = src_pos.astype(np.int64)
            frac = src_pos - i0
            note_audio = src[i0] * (1.0 - frac) + src[i0 + 1] * frac

            dur_samples = int(dur * RATE)
            if len(note_audio) > dur_samples:
                decay_idx = np.arange(len(note_audio) - dur_samples, dtype=np.float64)
                note_audio[dur_samples:] *= np.exp(-decay_idx / tau)

            start_idx = int((t - t_start) * RATE)
            end_idx = min(len(mix), start_idx + len(note_audio))
            if end_idx > start_idx:
                mix[start_idx:end_idx] += note_audio[: end_idx - start_idx] * vel

        # Gentle headroom scale matching MusicSampler output stage
        mix *= 0.68
        peak = float(np.max(np.abs(mix)))
        rms = float(np.sqrt(np.mean(mix * mix)))
        clipped = int(np.sum(np.abs(mix) >= 0.99))
        print(f"Audition {out_path.name}: peak={peak:.3f}, rms={rms:.3f}, clipped_samples={clipped}")
        mix_clamped = np.clip(mix, -1.0, 1.0)
        pcm16 = (mix_clamped * 32767.0).astype(np.int16)
        with wave.open(str(out_path), 'wb') as wf:
            wf.setnchannels(1)
            wf.setsampwidth(2)
            wf.setframerate(RATE)
            wf.writeframes(pcm16.tobytes())

    out_dir.mkdir(parents=True, exist_ok=True)
    synthesize_slice(base_chart['rows'], base_backing, 0.0, 42.0, out_dir / 'audition_base_00_42.wav')
    synthesize_slice(base_chart['rows'], base_backing, 54.0, 80.0, out_dir / 'audition_base_54_80.wav')
    synthesize_slice(base_chart['rows'], base_backing, 100.0, 125.0, out_dir / 'audition_base_100_125.wav')
    synthesize_slice(alert_chart['rows'], alert_backing, 0.0, 31.8, out_dir / 'audition_frentic_full.wav')


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument('--audition', type=Path, default=None, help='Optional output folder for piano WAV renders')
    args = parser.parse_args()

    base_chart, base_backing = transcribe_track('Base_Music.wav', bpm=105, offset_cs=7, is_frentic=False)
    alert_chart, alert_backing = transcribe_track('Frentic_Music.wav', bpm=136, offset_cs=9, is_frentic=True)

    ts_code = (
        '// Generated by scripts/transcribe_piano.py.\n'
        '// Chart rows: [onsetCs, midi, lane, holdCs, bassMidi, velPct, durCs]\n'
        '// Backing rows: [onsetCs, midi, durCs, velPct]\n'
        'export type ChartRow = readonly [number, number, number, number, number, number, number];\n'
        'export type BackingRow = readonly [number, number, number, number];\n\n'
        f'export const baseChart = {format_chart_ts(base_chart)};\n\n'
        f'export const alertChart = {format_chart_ts(alert_chart)};\n\n'
        f'export const basePianoBacking: readonly BackingRow[] = {format_backing_ts(base_backing)};\n\n'
        f'export const alertPianoBacking: readonly BackingRow[] = {format_backing_ts(alert_backing)};\n'
    )
    OUTPUT_TS.write_text(ts_code, encoding='utf-8')
    print(f"Wrote {OUTPUT_TS} ({len(ts_code)} bytes)")

    if args.audition is not None:
        render_audition_wavs(base_chart, base_backing, alert_chart, alert_backing, args.audition)


if __name__ == '__main__':
    main()

