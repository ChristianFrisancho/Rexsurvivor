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
TEX_SIZE = 512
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
    noise_c = tileable_fbm(n, seed=303, octaves=4)

    # 1. Kitchen terracotta & warm cream ceramic checkerboard (high-res glaze + grout relief)
    tile_w = n // 4
    tx = (x // tile_w) % 2
    ty = (y // tile_w) % 2
    checker = (tx ^ ty).astype(np.float32)
    gx = np.minimum(x % tile_w, tile_w - (x % tile_w))
    gy = np.minimum(y % tile_w, tile_w - (y % tile_w))
    grout = np.clip(1.0 - np.minimum(gx, gy) / 6.0, 0.0, 1.0)
    cream = np.array([248, 228, 192], dtype=np.float32)
    terracotta = np.array([218, 140, 88], dtype=np.float32)
    mortar = np.array([104, 82, 66], dtype=np.float32)
    tile_variation = 0.88 + 0.2 * noise_a + 0.06 * noise_c
    base = cream * (1.0 - checker[..., None]) + terracotta * checker[..., None]
    base = base * tile_variation[..., None]
    albedo = base * (1.0 - grout[..., None]) + mortar * grout[..., None]
    height = (1.0 - grout) * 0.86 + noise_a * 0.1 + noise_c * 0.04
    roughness = 0.24 + grout * 0.62 + noise_a * 0.1
    save_rgb("kitchen_tile_albedo.png", albedo)
    save_rgb("kitchen_tile_normal.png", height_to_normal(height, 5.2))
    save_gray("kitchen_tile_roughness.png", roughness)

    # 2. Volcanic soil with warm mineral embers & dark basalt cracks
    ember_mask = np.clip((noise_b - 0.82) * 6.5, 0.0, 1.0)
    basalt_cracks = np.clip(1.0 - np.abs(noise_c - 0.5) * 14.0, 0.0, 1.0)
    volcanic = np.zeros((n, n, 3), dtype=np.float32)
    volcanic[..., 0] = 66 + noise_a * 38 - basalt_cracks * 22 + ember_mask * 180
    volcanic[..., 1] = 42 + noise_a * 24 - basalt_cracks * 15 + ember_mask * 68
    volcanic[..., 2] = 40 + noise_a * 20 - basalt_cracks * 12 + ember_mask * 12
    save_rgb("volcanic_albedo.png", volcanic)
    save_rgb(
        "volcanic_normal.png",
        height_to_normal(noise_a * 0.6 + noise_b * 0.3 - basalt_cracks * 0.35, 6.2),
    )
    save_gray("volcanic_roughness.png", 0.76 + 0.18 * noise_b - ember_mask * 0.25)

    # 3. Ancient ruins slate & lush moss
    slab_x = np.minimum(x % (n // 2), (n // 2) - (x % (n // 2)))
    slab_y = np.minimum(y % (n // 4), (n // 4) - (y % (n // 4)))
    seam = np.clip(1.0 - np.minimum(slab_x, slab_y) / 5.5, 0.0, 1.0)
    moss = np.clip((noise_b - 0.60) * 2.6, 0.0, 1.0) * np.clip(seam + 0.28, 0.0, 1.0)
    ruins = np.zeros((n, n, 3), dtype=np.float32)
    ruins[..., 0] = 104 + noise_a * 34 - seam * 42 - moss * 36
    ruins[..., 1] = 114 + noise_a * 34 - seam * 38 + moss * 36
    ruins[..., 2] = 128 + noise_a * 30 - seam * 34 - moss * 46
    save_rgb("ruins_albedo.png", ruins)
    save_rgb("ruins_normal.png", height_to_normal((1.0 - seam) * 0.7 + noise_a * 0.3, 5.8))
    save_gray("ruins_roughness.png", 0.70 + seam * 0.22 + noise_b * 0.08)

    # 4. Prehistoric forest grass & clover micro-variation
    clover = np.clip((noise_c - 0.65) * 3.0, 0.0, 1.0)
    forest = np.zeros((n, n, 3), dtype=np.float32)
    forest[..., 0] = 44 + noise_a * 28 + noise_b * 18 - clover * 12
    forest[..., 1] = 94 + noise_a * 52 + noise_b * 26 + clover * 28
    forest[..., 2] = 46 + noise_a * 22 + clover * 8
    save_rgb("forest_albedo.png", forest)
    save_rgb("forest_normal.png", height_to_normal(noise_b * 0.65 + noise_c * 0.35, 5.2))
    save_gray("forest_roughness.png", 0.78 + noise_a * 0.16)

    # 5. Stone wall masonry
    row = y // (n // 4)
    brick_x = (x + (row % 2) * (n // 4)) % (n // 2)
    brick_y = y % (n // 4)
    b_seam = np.clip(
        1.0
        - np.minimum(
            np.minimum(brick_x, (n // 2) - brick_x),
            np.minimum(brick_y, (n // 4) - brick_y),
        )
        / 7.0,
        0.0,
        1.0,
    )
    stone = np.zeros((n, n, 3), dtype=np.float32)
    stone[..., 0] = 122 + noise_a * 38 - b_seam * 50 + noise_c * 14
    stone[..., 1] = 125 + noise_a * 36 - b_seam * 50 + noise_c * 12
    stone[..., 2] = 132 + noise_a * 34 - b_seam * 48 + noise_c * 10
    save_rgb("stone_wall_albedo.png", stone)
    save_rgb("stone_wall_normal.png", height_to_normal((1.0 - b_seam) * 0.8 + noise_a * 0.2, 6.8))
    save_gray("stone_wall_roughness.png", 0.72 + b_seam * 0.22)

    # 6. Butcher-block wood grain
    grain = 0.5 + 0.5 * np.sin((y / n) * 2.0 * np.pi * 22.0 + noise_a * 8.0)
    wood = np.zeros((n, n, 3), dtype=np.float32)
    wood[..., 0] = 164 + grain * 44 + noise_b * 18
    wood[..., 1] = 108 + grain * 32 + noise_b * 12
    wood[..., 2] = 58 + grain * 18
    save_rgb("wood_albedo.png", wood)
    save_rgb("wood_normal.png", height_to_normal(grain * 0.55 + noise_a * 0.45, 4.0))
    save_gray("wood_roughness.png", 0.42 + (1.0 - grain) * 0.26)

    # 7. Dinosaur scales normal + roughness
    sx = np.sin((x / n) * 2.0 * np.pi * 24.0 + noise_c * 1.2)
    sy = np.sin((y / n) * 2.0 * np.pi * 24.0 + (x / n) * np.pi)
    scales = np.abs(sx * sy) * 0.72 + noise_a * 0.28
    save_rgb("scales_normal.png", height_to_normal(scales, 4.4))
    save_gray("scales_roughness.png", 0.34 + (1.0 - scales) * 0.26)

    # 8. Meteor cratered molten surface
    cx, cy = np.sin((x / n) * 2 * np.pi * 4), np.cos((y / n) * 2 * np.pi * 4)
    crater = np.clip((cx * cy + 1.0) * 0.5, 0.0, 1.0)
    molten = np.clip((noise_b - 0.70) * 4.8, 0.0, 1.0)
    meteor = np.zeros((n, n, 3), dtype=np.float32)
    meteor[..., 0] = 74 + noise_a * 28 + molten * 178
    meteor[..., 1] = 60 + noise_a * 22 + molten * 84
    meteor[..., 2] = 56 + noise_a * 20 + molten * 12
    save_rgb("meteor_albedo.png", meteor)
    save_rgb("meteor_normal.png", height_to_normal(crater * 0.5 + noise_a * 0.5, 6.5))
    save_gray("meteor_roughness.png", 0.85 - molten * 0.48)

    # 9. Tortilla warm golden corn masa with organic toasted comal blisters
    blister = np.clip((noise_b - 0.74) * 5.2, 0.0, 1.0)
    masa_speck = np.clip((noise_c - 0.58) * 3.0, 0.0, 1.0)
    tortilla = np.zeros((n, n, 3), dtype=np.float32)
    tortilla[..., 0] = 244 - blister * 76 + noise_a * 12 - masa_speck * 10
    tortilla[..., 1] = 208 - blister * 92 + noise_a * 14 - masa_speck * 18
    tortilla[..., 2] = 114 - blister * 68 + noise_a * 12 - masa_speck * 16
    save_rgb("tortilla_albedo.png", tortilla)
    save_rgb("tortilla_normal.png", height_to_normal(noise_a * 0.65 + blister * 0.35, 3.6))
    save_gray("tortilla_roughness.png", 0.62 + noise_a * 0.18 + blister * 0.14)

    # 10. Raw prime ribeye meat with delicate white fat marbling
    ridge = np.abs(noise_b - 0.5) * 2.0
    marbling = np.clip(1.0 - ridge * 6.5, 0.0, 1.0) * (0.55 + 0.45 * noise_c)
    meat_raw = np.zeros((n, n, 3), dtype=np.float32)
    meat_raw[..., 0] = 178 + noise_a * 36 + marbling * 68
    meat_raw[..., 1] = 44 + noise_a * 16 + marbling * 188
    meat_raw[..., 2] = 48 + noise_a * 16 + marbling * 176
    save_rgb("meat_raw_albedo.png", meat_raw)
    save_rgb("meat_raw_normal.png", height_to_normal(noise_a * 0.7 + marbling * 0.3, 3.8))
    save_gray("meat_raw_roughness.png", 0.28 + marbling * 0.14 + noise_a * 0.08)

    # 11. Caramelized seared carne asada with diagonal grill sear marks
    grill_wave = np.sin(((x + y) / n) * 2.0 * np.pi * 9.0 + noise_a * 1.4)
    grill_char = np.clip((grill_wave - 0.45) * 3.2, 0.0, 1.0)
    meat_cooked = np.zeros((n, n, 3), dtype=np.float32)
    meat_cooked[..., 0] = 136 + noise_a * 28 - grill_char * 84
    meat_cooked[..., 1] = 68 + noise_a * 18 - grill_char * 44
    meat_cooked[..., 2] = 36 + noise_a * 12 - grill_char * 22
    save_rgb("meat_cooked_albedo.png", meat_cooked)
    save_rgb(
        "meat_cooked_normal.png",
        height_to_normal((1.0 - grill_char) * 0.45 + noise_b * 0.55, 5.2),
    )
    save_gray("meat_cooked_roughness.png", 0.34 + grill_char * 0.42 + noise_a * 0.1)

    # 12. Carved golden Mesoamerican temple sandstone ashlar
    sand_x = (x + (row % 2) * (n // 4)) % (n // 2)
    sand_y = y % (n // 4)
    s_seam = np.clip(
        1.0
        - np.minimum(
            np.minimum(sand_x, (n // 2) - sand_x),
            np.minimum(sand_y, (n // 4) - sand_y),
        )
        / 6.5,
        0.0,
        1.0,
    )
    sandstone = np.zeros((n, n, 3), dtype=np.float32)
    sandstone[..., 0] = 214 + noise_a * 26 - s_seam * 64 + noise_c * 14
    sandstone[..., 1] = 166 + noise_a * 24 - s_seam * 56 + noise_c * 12
    sandstone[..., 2] = 98 + noise_a * 18 - s_seam * 42
    save_rgb("sandstone_albedo.png", sandstone)
    save_rgb("sandstone_normal.png", height_to_normal((1.0 - s_seam) * 0.75 + noise_a * 0.25, 6.2))
    save_gray("sandstone_roughness.png", 0.68 + s_seam * 0.22 + noise_b * 0.08)

    # 13. Glacial crystal ice with sharp fracture ridges
    fracture = np.clip(1.0 - np.abs(noise_b - 0.5) * 10.0, 0.0, 1.0)
    ice = np.zeros((n, n, 3), dtype=np.float32)
    ice[..., 0] = 148 + noise_a * 34 + fracture * 86
    ice[..., 1] = 224 + noise_a * 22 + fracture * 28
    ice[..., 2] = 248 + noise_c * 7
    save_rgb("ice_albedo.png", ice)
    save_rgb("ice_normal.png", height_to_normal(fracture * 0.5 + noise_a * 0.5, 5.4))
    save_gray("ice_roughness.png", 0.12 + fracture * 0.32 + noise_a * 0.08)

    # 14. Glowing magma & dark obsidian crust veins
    magma_vein = np.clip(1.0 - np.abs(noise_b - 0.52) * 8.5, 0.0, 1.0)
    magma_core = magma_vein**2.2
    lava = np.zeros((n, n, 3), dtype=np.float32)
    lava[..., 0] = 48 + noise_a * 24 + magma_vein * 195 + magma_core * 12
    lava[..., 1] = 26 + noise_a * 12 + magma_vein * 90 + magma_core * 115
    lava[..., 2] = 22 + noise_a * 10 + magma_core * 42
    save_rgb("lava_albedo.png", lava)
    save_rgb("lava_normal.png", height_to_normal((1.0 - magma_vein) * 0.7 + noise_a * 0.3, 6.0))
    save_gray("lava_roughness.png", 0.85 - magma_vein * 0.55)

    # 15. Layered red-rock fossil canyon desert soil
    strata = 0.5 + 0.5 * np.sin((y / n) * 2.0 * np.pi * 6.0 + noise_a * 5.0)
    canyon = np.zeros((n, n, 3), dtype=np.float32)
    canyon[..., 0] = 178 + strata * 34 + noise_b * 24
    canyon[..., 1] = 98 + strata * 26 + noise_b * 18
    canyon[..., 2] = 66 + strata * 16 + noise_b * 14
    save_rgb("canyon_albedo.png", canyon)
    save_rgb("canyon_normal.png", height_to_normal(strata * 0.45 + noise_b * 0.55, 5.6))
    save_gray("canyon_roughness.png", 0.76 + noise_a * 0.16)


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
    write_wav("hat_kick.wav", mix(sweep(0.14, 340, 1180), sweep(0.11, 680, 960) * 0.45))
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

    # Shimmering dimensional warp chord
    t_warp = t_arr(0.52)
    warp_chord = (
        np.sin(2 * np.pi * (293.66 + t_warp * 180) * t_warp)
        + 0.7 * np.sin(2 * np.pi * (440.0 + t_warp * 240) * t_warp)
        + 0.5 * np.sin(2 * np.pi * (659.25 + t_warp * 340) * t_warp)
    ) * (np.sin(np.pi * (t_warp / 0.52)) ** 0.75)
    write_wav("portal_warp.wav", mix(warp_chord * 0.7, filtered_noise(0.45, 6) * 0.2))

    # Heroic 4-note relic fanfare (C5 - E5 - G5 - C6)
    fanfare_notes = [523.25, 659.25, 783.99, 1046.5]
    fanfare = np.zeros(int(SAMPLE_RATE * 0.48), dtype=np.float32)
    t_fn = t_arr(0.22)
    for idx, f in enumerate(fanfare_notes):
        offset = int(idx * 0.075 * SAMPLE_RATE)
        tone = (np.sin(2 * np.pi * f * t_fn) + 0.3 * np.sin(4 * np.pi * f * t_fn)) * np.exp(-t_fn * 9.0)
        end = min(len(fanfare), offset + len(tone))
        fanfare[offset:end] += tone[: end - offset]
    write_wav("relic_pickup.wav", fanfare)

    write_wav("boulder_smash.wav", mix(sweep(0.32, 165, 36, "saw") * 0.75, filtered_noise(0.35, 22) * 0.85))

    t_chime = t_arr(0.42)
    crystal_bell = (
        np.sin(2 * np.pi * 880.0 * t_chime)
        + 0.45 * np.sin(2 * np.pi * 1760.0 * t_chime)
        + 0.25 * np.sin(2 * np.pi * 2640.0 * t_chime)
    ) * np.exp(-t_chime * 6.5) * np.minimum(1.0, t_chime / 0.008)
    write_wav("crystal_chime.wav", crystal_bell)

    write_wav("geyser_boost.wav", mix(sweep(0.34, 240, 1120), filtered_noise(0.34, 7) * 0.75))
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
