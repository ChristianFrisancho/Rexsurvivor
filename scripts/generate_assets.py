#!/usr/bin/env python3
"""Procedural PBR texture and WAV SFX generator for RexSurvivor 3D using NumPy and Pillow."""

from __future__ import annotations

from pathlib import Path
import wave
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
TEXTURES_DIR = ROOT / "public" / "textures"
AUDIO_DIR = ROOT / "public" / "audio"
TEX_SIZE = 256
SAMPLE_RATE = 22050


def tileable_fbm(size: int, seed: int, octaves: int = 4) -> np.ndarray:
    """Generate seamless periodic multi-octave noise via FFT spectrum shaping."""
    rng = np.random.default_rng(seed)
    acc = np.zeros((size, size), dtype=np.float32)
    freq_y = np.fft.fftfreq(size)[:, None]
    freq_x = np.fft.fftfreq(size)[None, :]
    radius = np.sqrt(freq_x**2 + freq_y**2) + 1e-4

    for o in range(octaves):
        white = rng.standard_normal((size, size)) + 1j * rng.standard_normal((size, size))
        cutoff = 0.04 * (2**o)
        filt = np.exp(-((radius / cutoff) ** 2)) / (radius ** 0.75)
        filt[0, 0] = 0.0
        layer = np.fft.ifft2(white * filt).real
        layer = (layer - layer.min()) / (layer.max() - layer.min() + 1e-6)
        acc += layer * (0.55**o)

    acc = (acc - acc.min()) / (acc.max() - acc.min() + 1e-6)
    return acc.astype(np.float32)


def height_to_normal(height: np.ndarray, strength: float = 3.0) -> np.ndarray:
    """Compute a seamless tangent-space normal map from a periodic heightfield."""
    dx = (np.roll(height, -1, axis=1) - np.roll(height, 1, axis=1)) * strength
    dy = (np.roll(height, -1, axis=0) - np.roll(height, 1, axis=0)) * strength
    nx = -dx
    ny = -dy
    nz = np.ones_like(height)
    inv_len = 1.0 / np.sqrt(nx**2 + ny**2 + nz**2)
    rgb = np.stack(
        [
            ((nx * inv_len) * 0.5 + 0.5) * 255.0,
            ((ny * inv_len) * 0.5 + 0.5) * 255.0,
            ((nz * inv_len) * 0.5 + 0.5) * 255.0,
        ],
        axis=-1,
    )
    return np.clip(rgb, 0, 255).astype(np.uint8)


def save_rgb(name: str, arr: np.ndarray) -> None:
    Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), mode="RGB").save(TEXTURES_DIR / name)


def save_gray(name: str, arr: np.ndarray) -> None:
    Image.fromarray(np.clip(arr * 255.0, 0, 255).astype(np.uint8), mode="L").save(TEXTURES_DIR / name)


def generate_textures() -> None:
    TEXTURES_DIR.mkdir(parents=True, exist_ok=True)
    n = TEX_SIZE
    y, x = np.mgrid[0:n, 0:n]
    noise_a = tileable_fbm(n, seed=101, octaves=4)
    noise_b = tileable_fbm(n, seed=202, octaves=5)

    # 1. Kitchen terracotta & warm cream ceramic checkerboard
    tile_w = n // 4
    tx = (x // tile_w) % 2
    ty = (y // tile_w) % 2
    checker = (tx ^ ty).astype(np.float32)
    gx = np.minimum(x % tile_w, tile_w - (x % tile_w))
    gy = np.minimum(y % tile_w, tile_w - (y % tile_w))
    grout = np.clip(1.0 - np.minimum(gx, gy) / 3.5, 0.0, 1.0)
    cream = np.array([245, 224, 186], dtype=np.float32)
    terracotta = np.array([218, 146, 98], dtype=np.float32)
    mortar = np.array([110, 86, 68], dtype=np.float32)
    base = cream * (1.0 - checker[..., None]) + terracotta * checker[..., None]
    base = base * (0.92 + 0.14 * noise_a[..., None])
    albedo = base * (1.0 - grout[..., None]) + mortar * grout[..., None]
    height = (1.0 - grout) * 0.85 + noise_a * 0.12
    roughness = 0.28 + grout * 0.55 + noise_a * 0.1
    save_rgb("kitchen_tile_albedo.png", albedo)
    save_rgb("kitchen_tile_normal.png", height_to_normal(height, 4.0))
    save_gray("kitchen_tile_roughness.png", roughness)

    # 2. Volcanic soil with warm mineral embers
    ember_mask = np.clip((noise_b - 0.84) * 6.0, 0.0, 1.0)
    volcanic = np.zeros((n, n, 3), dtype=np.float32)
    volcanic[..., 0] = 68 + noise_a * 36 + ember_mask * 175
    volcanic[..., 1] = 43 + noise_a * 24 + ember_mask * 65
    volcanic[..., 2] = 41 + noise_a * 20 + ember_mask * 10
    save_rgb("volcanic_albedo.png", volcanic)
    save_rgb("volcanic_normal.png", height_to_normal(noise_a * 0.7 + noise_b * 0.3, 5.5))
    save_gray("volcanic_roughness.png", 0.78 + 0.18 * noise_b)

    # 3. Ancient ruins slate & moss
    slab_x = np.minimum(x % (n // 2), (n // 2) - (x % (n // 2)))
    slab_y = np.minimum(y % (n // 4), (n // 4) - (y % (n // 4)))
    seam = np.clip(1.0 - np.minimum(slab_x, slab_y) / 3.0, 0.0, 1.0)
    moss = np.clip((noise_b - 0.62) * 2.5, 0.0, 1.0) * np.clip(seam + 0.25, 0.0, 1.0)
    ruins = np.zeros((n, n, 3), dtype=np.float32)
    ruins[..., 0] = 98 + noise_a * 34 - seam * 38 - moss * 35
    ruins[..., 1] = 108 + noise_a * 34 - seam * 36 + moss * 32
    ruins[..., 2] = 122 + noise_a * 30 - seam * 32 - moss * 45
    save_rgb("ruins_albedo.png", ruins)
    save_rgb("ruins_normal.png", height_to_normal((1.0 - seam) * 0.7 + noise_a * 0.3, 5.0))
    save_gray("ruins_roughness.png", 0.72 + seam * 0.22 + noise_b * 0.06)

    # 4. Prehistoric forest grass
    forest = np.zeros((n, n, 3), dtype=np.float32)
    forest[..., 0] = 46 + noise_a * 28 + noise_b * 18
    forest[..., 1] = 88 + noise_a * 48 + noise_b * 22
    forest[..., 2] = 48 + noise_a * 20
    save_rgb("forest_albedo.png", forest)
    save_rgb("forest_normal.png", height_to_normal(noise_b, 4.5))
    save_gray("forest_roughness.png", 0.82 + noise_a * 0.14)

    # 5. Stone wall masonry
    row = y // (n // 4)
    brick_x = (x + (row % 2) * (n // 4)) % (n // 2)
    brick_y = y % (n // 4)
    b_seam = np.clip(
        1.0 - np.minimum(np.minimum(brick_x, (n // 2) - brick_x), np.minimum(brick_y, (n // 4) - brick_y)) / 4.0,
        0.0,
        1.0,
    )
    stone = np.zeros((n, n, 3), dtype=np.float32)
    stone[..., 0] = 118 + noise_a * 36 - b_seam * 48
    stone[..., 1] = 122 + noise_a * 34 - b_seam * 48
    stone[..., 2] = 128 + noise_a * 32 - b_seam * 46
    save_rgb("stone_wall_albedo.png", stone)
    save_rgb("stone_wall_normal.png", height_to_normal((1.0 - b_seam) * 0.8 + noise_a * 0.2, 6.0))
    save_gray("stone_wall_roughness.png", 0.74 + b_seam * 0.2)

    # 6. Butcher-block wood grain
    grain = 0.5 + 0.5 * np.sin((y / n) * 2.0 * np.pi * 16.0 + noise_a * 7.0)
    wood = np.zeros((n, n, 3), dtype=np.float32)
    wood[..., 0] = 158 + grain * 42 + noise_b * 18
    wood[..., 1] = 104 + grain * 30 + noise_b * 12
    wood[..., 2] = 56 + grain * 18
    save_rgb("wood_albedo.png", wood)
    save_rgb("wood_normal.png", height_to_normal(grain * 0.6 + noise_a * 0.4, 3.2))
    save_gray("wood_roughness.png", 0.45 + (1.0 - grain) * 0.25)

    # 7. Dinosaur scales normal + roughness
    sx = np.sin((x / n) * 2.0 * np.pi * 18.0)
    sy = np.sin((y / n) * 2.0 * np.pi * 18.0 + (x / n) * np.pi)
    scales = np.abs(sx * sy) * 0.75 + noise_a * 0.25
    save_rgb("scales_normal.png", height_to_normal(scales, 3.5))
    save_gray("scales_roughness.png", 0.38 + (1.0 - scales) * 0.25)

    # 8. Meteor cratered molten surface
    cx, cy = np.sin((x / n) * 2 * np.pi * 3), np.cos((y / n) * 2 * np.pi * 3)
    crater = np.clip((cx * cy + 1.0) * 0.5, 0.0, 1.0)
    molten = np.clip((noise_b - 0.74) * 4.5, 0.0, 1.0)
    meteor = np.zeros((n, n, 3), dtype=np.float32)
    meteor[..., 0] = 74 + noise_a * 28 + molten * 170
    meteor[..., 1] = 62 + noise_a * 22 + molten * 72
    meteor[..., 2] = 58 + noise_a * 20
    save_rgb("meteor_albedo.png", meteor)
    save_rgb("meteor_normal.png", height_to_normal(crater * 0.5 + noise_a * 0.5, 6.0))
    save_gray("meteor_roughness.png", 0.85 - molten * 0.45)


def write_wav(name: str, samples: np.ndarray) -> None:
    AUDIO_DIR.mkdir(parents=True, exist_ok=True)
    peak = float(np.max(np.abs(samples))) if len(samples) else 1.0
    norm = samples / max(peak, 1e-5) * 0.78
    pcm = np.clip(norm * 32767.0, -32768, 32767).astype(np.int16)
    with wave.open(str(AUDIO_DIR / name), "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(SAMPLE_RATE)
        wf.writeframes(pcm.tobytes())


def generate_audio() -> None:
    rng = np.random.default_rng(777)

    def t_arr(dur: float) -> np.ndarray:
        return np.linspace(0.0, dur, int(SAMPLE_RATE * dur), endpoint=False, dtype=np.float32)

    def sweep(dur: float, f0: float, f1: float, wave_type: str = "sine") -> np.ndarray:
        t = t_arr(dur)
        freq = f0 * ((f1 / max(f0, 1.0)) ** (t / max(dur, 1e-4)))
        phase = 2.0 * np.pi * np.cumsum(freq) / SAMPLE_RATE
        sig = np.sin(phase) if wave_type == "sine" else np.sign(np.sin(phase)) * 0.6 + np.sin(phase) * 0.4
        env = np.sin(np.pi * (t / dur)) ** 0.7
        return sig * env

    def filtered_noise(dur: float, kernel_len: int = 12) -> np.ndarray:
        t = t_arr(dur)
        raw = rng.standard_normal(len(t)).astype(np.float32)
        # Simple bandpass via difference of moving averages
        fast = np.convolve(raw, np.ones(max(2, kernel_len // 3)) / max(2, kernel_len // 3), mode="same")
        slow = np.convolve(raw, np.ones(kernel_len) / kernel_len, mode="same")
        env = np.exp(-t / max(dur * 0.45, 0.03)) * np.minimum(1.0, t / 0.015)
        return (fast - slow) * env

    def mix(*tracks: np.ndarray) -> np.ndarray:
        max_len = max(len(x) for x in tracks)
        out = np.zeros(max_len, dtype=np.float32)
        for tr in tracks:
            out[: len(tr)] += tr
        return out

    write_wav("hat_throw.wav", mix(sweep(0.26, 260, 880), filtered_noise(0.26, 10) * 0.25))
    write_wav("chop.wav", mix(sweep(0.09, 260, 75), filtered_noise(0.06, 6) * 0.45))
    write_wav("sizzle.wav", filtered_noise(0.32, 8))

    # Cheerful 3-note major arpeggio (C5 - E5 - G5)
    notes = [523.25, 659.25, 783.99]
    t_note = t_arr(0.18)
    arpeggio = np.zeros(int(SAMPLE_RATE * 0.38), dtype=np.float32)
    for idx, f in enumerate(notes):
        offset = int(idx * 0.08 * SAMPLE_RATE)
        tone = np.sin(2 * np.pi * f * t_note) * np.exp(-t_note * 10.0)
        end = min(len(arpeggio), offset + len(tone))
        arpeggio[offset:end] += tone[: end - offset]
    write_wav("taco_deliver.wav", arpeggio)

    write_wav("pterodactyl_alert.wav", mix(sweep(0.45, 1380, 520, "saw") * 0.8, sweep(0.45, 1980, 740) * 0.3))
    write_wav("laser_blast.wav", mix(sweep(0.65, 180, 48, "saw") * 0.7, sweep(0.65, 620, 1760) * 0.5))
    write_wav("dash.wav", mix(sweep(0.16, 400, 980), filtered_noise(0.16, 8) * 0.25))
    write_wav("charge.wav", mix(sweep(0.26, 170, 58, "saw"), filtered_noise(0.22, 16) * 0.4))
    write_wav("flame.wav", mix(filtered_noise(0.36, 18) * 0.8, sweep(0.32, 220, 110) * 0.3))
    write_wav("extinguish.wav", mix(filtered_noise(0.22, 6) * 0.7, sweep(0.22, 520, 920) * 0.35))
    write_wav("mutate.wav", mix(sweep(0.36, 330, 1050), sweep(0.36, 495, 1480) * 0.45))
    write_wav("puzzle_unlock.wav", arpeggio)
    write_wav("explosion.wav", mix(sweep(0.75, 125, 28, "saw") * 0.75, filtered_noise(0.75, 24) * 0.7))
    write_wav("ui_click.wav", sweep(0.06, 660, 880))


import base64


def write_embedded_audio_module() -> None:
    out_dir = ROOT / "src" / "generated"
    out_dir.mkdir(parents=True, exist_ok=True)
    lines = [
        "// Auto-generated by scripts/generate_assets.py — do not edit manually.",
        "export const AUDIO_BASE64: Record<string, string> = {",
    ]
    for wav_path in sorted(AUDIO_DIR.glob("*.wav")):
        b64 = base64.b64encode(wav_path.read_bytes()).decode("ascii")
        lines.append(f"  {wav_path.stem}: '{b64}',")
    lines.append("};")
    lines.append("")
    (out_dir / "audioData.ts").write_text("\n".join(lines), encoding="utf-8")


if __name__ == "__main__":
    generate_textures()
    generate_audio()
    write_embedded_audio_module()
    print(f"Generated textures in {TEXTURES_DIR}, audio in {AUDIO_DIR}, and src/generated/audioData.ts")
