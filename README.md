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

## Game Modes & Controls

- **Difficulty Presets:** `Normal` (`4:00`), `Volcánico` (`3:15` faster hazards), and `Extinción` (`2:30` intense survival).
- **1 Jugador (Misión Sombrero + Dinobot):** Defend against fires and pterodactyls, cook classic/spicy tacos (with timed **Special Orders** and **Combo Streaks**), explore portals/relics, and charge the Giant Laser to 100%.
- **Mundo Abierto (Exploración Libre):** Timerless open-world valley with **automatic `localStorage` saving** for Golden Relics, broken boulders, and conquered Dimensional Realms.
- **2 Jugadores Local:** Split co-op on keyboard or mixed keyboard + 2 standard USB/Bluetooth **Gamepads**.
- **1P / Mundo Abierto Controls:**
  - Move: `WASD` / `Arrows` / Left Analog Stick or D-Pad
  - Interact / Chop / Harvest / Extinguish / Portal / Puzzle Switch: `E` / `Space` / Gamepad `A` or `X`
  - Pass Chef Hat (head flick → foot catch → kick onto head; control transfers on landing): `Q` / `Shift` / Gamepad `Y`, `LB`, or `RB`
  - Hold interact at the chopping board for quick chili slices or heavier two-handed meat strokes. Class bonuses still determine preparation time.
  - Pickups arc into the dinosaur's arms, with heavier items lifting more slowly. Nearby palm leaves and chili bushes sway as either dinosaur passes.
  - Class Ability (`Dash` / `Embestida` / `Cono de Fuego`): `F` / Gamepad `B` or `RT`
- **2P Local Controls:**
  - Player 1 (`J1`): Move `WASD` · Interact `E` · Ability `Q` or `F` *(or Gamepad 1)*
  - Player 2 (`J2`): Move `Arrows` · Interact `Enter` · Ability `Shift` *(or Gamepad 2)*
- **Utilities, Camera & Audio:**
  - Pause Menu (SFX/Music volume sliders, Bloom toggle, Restart, Reset Save, Menu): `Esc` / `P` / Gamepad `Start` / HUD `⏸` button
  - Quick Return to Taquería: `H` or click the **Radar Mini-Map**
  - Cycle 3D Camera Preset (`Aventura` / `Cerca` / `Táctica`): `C` / Gamepad `Select` / HUD button
  - Zoom In / Out: Mouse Wheel
  - Audio Mute Toggle: `M` or HUD `🔊` button

## Project Structure

- [`GDD.md`](./GDD.md) — Complete 3D Game Design Document (world quadrants, recipes, Dinobot AI, hazards, cutscenes).
- [`TASKS.md`](./TASKS.md) — Phase-by-phase implementation checklist (Phases 0–8).
- [`AGENTS.md`](./AGENTS.md) — Repository engineering standards and conventions.
- [`amplify.yml`](./amplify.yml) — AWS Amplify build pipeline (`dist/`).
- [`scripts/generate_assets.py`](./scripts/generate_assets.py) — NumPy (`2.5.5`) + Pillow (`13.0.0`) generator for `44` seamless 512px PBR textures (`public/textures/`) and `20` embedded 16-bit WAV audio effects (`src/generated/audioData.ts`).
- [`src/`](./src/) — Game source code:
  - [`src/engine3d/`](./src/engine3d/) — Three.js r187 `AssetRegistry`, `MeshFactory`, `DinoRigBuilder`, `DinoAnimator3D`, `FoodMeshBuilder`, `SkyDomeBuilder` (with dynamic meteor storm shader), `ParticlePool`, `WorldBuilder`, hardware `UnrealBloomPass` composer, and Rapier3D `PhysicsWorld`.
  - [`src/game3d/`](./src/game3d/) — `GameApp3D`, `DinoController3D`, `GamepadInput`, `KitchenManager3D`, `ExteriorManager3D`, `HazardsManager3D`, and `RealmManager3D`.
  - [`src/domain/`](./src/domain/) — Framework-agnostic recipes, Dinobot brain, pressure puzzle logic, dimensional realm puzzle logic (`realmPuzzleLogic`), gameplay modifiers (`gameplayModifiers`: difficulties, combos, special orders, ranks/medals, compass), world coordinates, and Zod schemas.
  - [`src/ui/`](./src/ui/) — Pooled HTML HUD overlays, Special Order & Combo pill, Exploration Compass, Pause/Audio modal, Radar Mini-Map & Realm Objective cards, SVG hat cooldown ring, 3D menu showcase, off-screen alerts, and Victory/Defeat Rank & Medal leaderboard modal.
  - [`src/services/`](./src/services/) & [`src/systems/`](./src/systems/) — AWS API client, Zod Open World save persistence (`openWorldSave`), and procedural WAV + adaptive Web Audio soundtrack system (`AudioSystem`).
- [`tests/`](./tests/) — Automated Vitest suites (`11` files, `34` tests mirroring `src/` and `infra/`).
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
