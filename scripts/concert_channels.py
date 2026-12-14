"""Prepare sample-accurate concert channels from the two mono game masters."""
import subprocess

import imageio_ffmpeg
from pathlib import Path

import numpy as np
import soundfile as sf

ROOT = Path(__file__).resolve().parents[1] / 'public' / 'audio'
SIZE = 2048
HOP = SIZE // 4


def guide(name):
    # Decode a compact, seekable mono bank for practice without expanding the
    # entire stereo master and then copying it in the browser.
    source = ROOT / 'concert' / (name + '.ogg')
    dest = ROOT / 'guide' / (name + '.ogg')
    dest.parent.mkdir(exist_ok=True)
    original, original_rate = sf.read(source)
    subprocess.run([imageio_ffmpeg.get_ffmpeg_exe(), '-v', 'error', '-y', '-f', 'f32le',
                    '-ar', str(original_rate), '-ac', '1', '-i', '-', '-ar', '22050',
                    '-c:a', 'libvorbis', '-q:a', '6', str(dest)],
                   input=original[:, 1].astype('<f4').tobytes(), check=True)
    line, rate = sf.read(dest)
    assert line.ndim == 1 and rate == original_rate / 2
    assert abs(len(line) * 2 - len(original)) <= 1, (len(line), len(original))
    print(name, 'guide correlation', np.corrcoef(original[::2, 1], line)[0, 1],
          'bytes', dest.stat().st_size)


def split(name):
    audio, rate = sf.read(ROOT / (name + '.wav'), dtype='float32')
    assert rate == 44100 and audio.ndim == 1
    # Keep tonal energy above the bass register in the playable channel.
    # Percussive attacks and bass stay audible as a timing reference.
    padded = np.pad(audio, (SIZE, SIZE))
    window = np.hanning(SIZE).astype('float32')
    bins = np.fft.rfftfreq(SIZE, 1 / rate)
    band = np.clip((bins - 120) / 130, 0, 1) * np.clip((8500 - bins) / 3500, 0, 1)
    notes = np.zeros_like(padded)
    frames = np.lib.stride_tricks.sliding_window_view(padded, SIZE)[::HOP]
    for start in range(0, len(frames), 256):
        left = max(0, start - 6)
        spectra = np.fft.rfft(frames[left:start + 262] * window)
        mag = abs(spectra)
        # Compare a bin's persistence in time against the energy in adjacent bins.
        tonal = np.median(np.lib.stride_tricks.sliding_window_view(
            np.pad(mag, ((6, 6), (0, 0)), mode='edge'), 13, axis=0), axis=-1)
        attacks = np.median(np.lib.stride_tricks.sliding_window_view(
            np.pad(mag, ((0, 0), (6, 6)), mode='edge'), 13, axis=1), axis=-1)
        mask = band * tonal**2 / (tonal**2 + attacks**2 + 1e-8)
        blocks = np.fft.irfft(spectra * mask) * window / 1.5
        for i, block in enumerate(blocks[start-left:start-left+256]):
            t = (start + i) * HOP
            notes[t:t+SIZE] += block
    notes = notes[SIZE:-SIZE]
    channels = np.column_stack([audio - notes, notes])
    channels *= 0.96 / max(1, np.abs(channels).max())
    # Store both parts in a single file so they share a decoder and clock.
    dest = ROOT / 'concert' / (name + '.ogg')
    dest.parent.mkdir(exist_ok=True)
    subprocess.run([imageio_ffmpeg.get_ffmpeg_exe(), '-v', 'error', '-y', '-f', 'f32le',
                    '-ar', str(rate), '-ac', '2', '-i', '-', '-c:a', 'libvorbis', '-q:a', '6', str(dest)],
                   input=channels.astype('<f4').tobytes(), check=True)
    mixed, _ = sf.read(dest)
    assert mixed.shape == channels.shape
    print(name, len(audio), 'correlation', np.corrcoef(audio, mixed.sum(axis=1))[0, 1],
          'rms', np.std(mixed, axis=0), 'bytes', dest.stat().st_size)


if __name__ == '__main__':
    for master in ('Base_Music', 'Frentic_Music'):
        split(master)
        guide(master)
