# RexSurvivor 3D

Prehistoric **3D** top-down co-op kitchen action and semi-open-world survival game built with **Three.js r187 (`0.187.0`)**, **Rapier3D WASM (`0.21.0`)**, **TypeScript**, **Zod**, and **Vite**, featuring a **NumPy + Pillow** procedural PBR texture & audio pipeline and an **AWS serverless** leaderboard stack.

## Quickstart (Local)

```bash
npm install
npm run generate-assets   # Optional: regenerates public/textures/ and src/generated/audioData.ts
npm run dev
```

Open `http://localhost:5173` in your browser.

### Verification Commands

```bash
npm run typecheck   # Strict TypeScript verification (tsc --noEmit)
npm test            # Vitest unit & physics test suite (domain, AWS, Lambda, Rapier3D)
npm run build       # Production bundle into dist/
```

## Controls

- **1 Jugador (Modo Sombrero + Dinobot):**
  - Move: `WASD` or `Arrows`
  - Interact / Chop / Harvest / Extinguish / Totem: `E` or `Space`
  - Throw Chef Hat (switch dino & glide camera): `Q` or `Shift`
  - Class Ability (`Dash` / `Embestida` / `Cono de Fuego`): `F`
- **2 Jugadores Local:**
  - Player 1 (`J1`): Move `WASD` · Interact `E` · Ability `Q` or `F`
  - Player 2 (`J2`): Move `Arrows` · Interact `Enter` · Ability `Shift`
- **Audio Mute Toggle:** `M` or click the top-left `🔊` HUD button.

## Project Structure

- [`GDD.md`](./GDD.md) — Complete 3D Game Design Document (world quadrants, recipes, Dinobot AI, hazards, cutscenes).
- [`TASKS.md`](./TASKS.md) — Phase-by-phase implementation checklist.
- [`AGENTS.md`](./AGENTS.md) — Repository engineering standards and conventions.
- [`amplify.yml`](./amplify.yml) — AWS Amplify build pipeline (`dist/`).
- [`scripts/generate_assets.py`](./scripts/generate_assets.py) — NumPy (`2.5.5`) + Pillow (`13.0.0`) generator for 23 seamless PBR textures and 14 embedded 16-bit WAV audio effects.
- [`src/`](./src/) — Game source code:
  - [`src/engine3d/`](./src/engine3d/) — Three.js r187 `AssetRegistry`, `MeshFactory`, `ParticlePool`, `WorldBuilder`, and Rapier3D `PhysicsWorld`.
  - [`src/game3d/`](./src/game3d/) — `GameApp3D`, `DinoController3D`, `ChefHat3D`, `KitchenManager3D`, `ExteriorManager3D`, `HazardsManager3D`.
  - [`src/domain/`](./src/domain/) — Framework-agnostic recipes, Dinobot brain, pressure puzzle logic, world coordinates, and Zod schemas.
  - [`src/ui/`](./src/ui/) — Pooled HTML HUD overlays, menu 3D showcase, off-screen alerts, and Victory/Defeat leaderboard modal.
  - [`src/services/`](./src/services/) & [`src/systems/`](./src/systems/) — AWS API client and procedural WAV audio system.
- [`tests/`](./tests/) — Automated Vitest suites (8 files, 25 tests mirroring `src/` and `infra/`).
- [`infra/aws/`](./infra/aws/README.md) — AWS SAM infrastructure (`template.yaml` + Node.js 22 Lambda).
- [`docs/README.md`](./docs/README.md) — Architecture decisions and reference guides.

## AWS Hackathon Deployment Architecture

| Component | AWS Service | Role in RexSurvivor 3D |
| --- | --- | --- |
| Web Hosting | **AWS Amplify** | Connects GitHub repo, runs [`amplify.yml`](./amplify.yml), serves `dist/` via HTTPS. |
| REST API | **Amazon API Gateway** | Exposes CORS-enabled `POST /scores`, `GET /leaderboard`, and `GET /recipe`. |
| Serverless Compute | **AWS Lambda (Node.js 22)** | Validates team scores and reads/writes DynamoDB ([`index.mjs`](./infra/aws/lambdas/scores/index.mjs)). |
| Database | **Amazon DynamoDB** | `RexSurvivorScores` table (`id`, `timeRemaining`, `LeaderboardIndex` GSI). |
| Bonus AI (Optional) | **Amazon Bedrock** | Generates creative Spanish prehistoric taco names via `GET /recipe`. |

See [the AWS Deployment Guide](./docs/reference/aws-deployment-guide.md) and [`infra/aws/README.md`](./infra/aws/README.md) for deployment commands (`sam build && sam deploy --guided`) and environment setup (`VITE_AWS_API_URL`).
