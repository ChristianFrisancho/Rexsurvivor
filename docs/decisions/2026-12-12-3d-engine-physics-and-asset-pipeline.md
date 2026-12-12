# ADR 002: Three.js r187 3D Engine, Rapier3D Physics, Zod Schemas & NumPy/Pillow Asset Pipeline

- **Date:** 2026-12-12
- **Status:** Accepted

## Context

RexSurvivor required an upgrade from its audited 2D Phaser prototype to a true, smooth 3D WebGL experience with realistic rigid-body physics, clean obstacle avoidance, runtime data validation, and procedural PBR materials + WAV audio without relying on external unbundled assets.

## Decision

1. **Three.js r187 (`0.187.0`) WebGL Renderer:**
   - Provides physically based rendering (`MeshStandardMaterial`, `RoomEnvironment` PMREM IBL + `2048px PCFShadowMap` on hardware GPUs; adaptive `BasicShadowMap` + `0.7` DPR on software WebGL), `InstancedMesh` batching for perimeter walls, gate pillars/lintels/braziers/torches, rocks, trees, chili bushes, and cage bars, plus a `480`-particle pooled emitter.
2. **Rapier3D WASM Physics (`@dimforge/rapier3d-compat@0.21.0`):**
   - Fixed `1/60s` physics simulation using `KinematicCharacterController` (swept capsule collision + wall sliding + dynamic body pushing) for dinosaurs and CCD-enabled dynamic rigid bodies for the rolling puzzle boulder. Eliminates clipping and wall snagging.
3. **NumPy + Pillow Procedural Asset Pipeline (`scripts/generate_assets.py`):**
   - Generates seamless periodic `256x256` PBR texture triplets (`albedo`, Sobel tangent-space `normal`, `roughness`) via NumPy FFT spectrum shaping and Pillow into `public/textures/`.
   - Synthesizes 14 22050Hz 16-bit PCM WAV SFX via NumPy DSP into `public/audio/` and embeds them as base64 in `src/generated/audioData.ts` for zero-error Web Audio decoding.
4. **Zod (`4.6.7`) Schema Validation (`src/domain/schemas.ts`):**
   - Replaces manual payload validation with declarative Pydantic-style Zod schemas for leaderboard scores, local storage persistence, and AWS REST API responses.
5. **Blender Note:**
   - Blender 5.3 is not available in this Ubuntu 24.04 environment; all characters, stations, and props are built as detailed multi-part articulated Three.js geometry rigs paired with NumPy/Pillow PBR normal & roughness maps.

## Validation

- `npm run generate-assets`
- `npx tsc --noEmit`
- `npm test`
- `npm run build`
- Multi-pass live browser screenshot & physics/FPS audit.
