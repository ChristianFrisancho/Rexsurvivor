# RexSurvivor 3D

[![Live Demo](https://img.shields.io/badge/Live%20Demo-AWS%20Amplify-DD344C?style=for-the-badge&logo=awsamplify&logoColor=white)](https://rexsurvivor.amplify.app/)
[![Amazon Bedrock](https://img.shields.io/badge/GenAI-Amazon%20Bedrock%20Nova%20Micro-01A88D?style=for-the-badge&logo=amazonaws&logoColor=white)](#3-aws-serverless--generative-ai-architecture)
[![3D Engine](https://img.shields.io/badge/Engine-Three.js%20r187%20%2B%20Rapier3D%20WASM-0F172A?style=for-the-badge&logo=threedotjs&logoColor=white)](#2-innovation--engineering-efficiency-metrics)
[![Tests](https://img.shields.io/badge/Vitest-36%20Suites%20%7C%20165%20Passing-16A34A?style=for-the-badge&logo=vitest&logoColor=white)](#4-quickstart--verification)

**RexSurvivor 3D** is an open-source **3D cooperative crisis-management, team-building, and logic-puzzle web platform** disguised as a fast-paced prehistoric survival game. Powered by **Three.js r187**, **Rapier3D WASM**, procedural **Python (`NumPy + Pillow`)** PBR/audio synthesis, and a **5-service AWS Serverless + Amazon Bedrock** backend, it runs instantly at 60 FPS in any desktop browser with zero downloads and near-zero cloud operating cost.

> **Play Live on AWS Amplify:** https://rexsurvivor.amplify.app/

---

## 1. Technological Impact & Real-World Value

Rather than treating multiplayer cooking and survival mechanics purely as entertainment, RexSurvivor 3D solves two concrete challenges across **corporate/academic training** and **low-budget 3D game engineering**:

### A. Gamified Education, Team-Building & Soft-Skills Training
- **Communication Under Countdown Pressure:** Players must constantly synchronize finite resources (meat, chilies, thermal cooling via the *Cubo Glacial S3*), fire containment, and aerial threats before a live countdown expires.
- **Dynamic Role Delegation (Human + AI or 2P Co-op):** In `1P` mode, transferring the Chef Hat forces real-time context switching between tactical kitchen assembly and autonomous **Dinobot** pathfinding; in `2P` co-op (keyboard + dual USB/Bluetooth gamepads), partners naturally split harvesting, chopping, cooking, and hazard defense.
- **Spatial & Logical Problem-Solving:** Three Dimensional Puzzle Realms (**Magma**, **Crystal**, and **Sun Temple**) train multi-step cause-and-effect reasoning using physics-driven pressure plates, movable magma orbs, ice mirrors, and synchronized beams.
- **Actionable Post-Match AI Coaching (`POST /coach`):** Every completed session sends match telemetry (`mode`, `difficulty`, `timeRemaining`, `tacosDelivered`, `maxComboStreak`, `worldsConquered`, `relicsCollected`) to **Amazon Bedrock** (`amazon.nova-micro-v1:0`), returning a tailored debrief highlighting soft skills such as role division, crisis communication, and prioritization.

### B. Near-Zero-Cost Open-Source 3D Web Template
- **Zero External Art/Audio Licensing Costs:** A reproducible Python pipeline ([`scripts/generate_assets.py`](./scripts/generate_assets.py)) synthesizes 512px PBR textures and Web Audio / WAV assets locally—eliminating expensive asset packs while keeping builds deterministic.
- **Pay-Per-Request Serverless Elasticity:** Hosted on **AWS Amplify + CloudFront** with **API Gateway HTTP API**, **AWS Lambda**, **DynamoDB (`PAY_PER_REQUEST`)**, and **Amazon Bedrock**, keeping idle cost at **\$0.00/day**.

### Player & Team-Building Journey

```mermaid
flowchart LR
  Start(["Play in Browser<br/>(Zero Install)"]) --> Menu["Main Menu<br/>(Zero Idle AI Calls)"]
  Menu -.->|"Click Nueva Receta"| Recipe["Amazon Bedrock<br/>GET /recipe (On-Demand)"]
  Menu --> Mode{"Select Mode"}
  Mode -->|"1P + Dinobot"| CoOpAI["Role Handoff via Chef Hat<br/>Human & AI Pathfinding"]
  Mode -->|"2P Local"| CoOp2P["Split-Role Co-op<br/>Crisis Communication"]
  Mode -->|"Exploración libre"| OpenWorld["Auto-Saved 3D Realms<br/>Spatial Logic Puzzles"]
  Mode -->|"Mundo Musical"| MusicWorld["Real 2-Octave Piano<br/>& Meteor Rhythm Concert"]
  CoOpAI & CoOp2P --> EndMatch["Match Outcome<br/>Rank S/A/B/C + Medals"]
  EndMatch --> Coach["Amazon Bedrock POST /coach<br/>Soft-Skills Debrief"]
  EndMatch --> Board["Amazon DynamoDB<br/>Global Top 5 Leaderboard"]
```

---

## 2. Innovation & Engineering Efficiency Metrics

All metrics below are verified from [`npm test`](./package.json) and production build output in `dist/`:

| Engineering Pillar | Technology / Implementation | Verified Metric / Benefit |
| --- | --- | --- |
| **Procedural PBR Pipeline** | Python `NumPy` + `Pillow` ([`scripts/generate_assets.py`](./scripts/generate_assets.py)) | **44** seamless 512px PBR textures (`albedo`, `normal`, `roughness`) in `public/textures/` |
| **Audio Synthesis & Sampler** | Web Audio + OGG Sampler ([`AudioSystem.ts`](./src/systems/AudioSystem.ts), [`MusicSampler.ts`](./src/systems/MusicSampler.ts)) | **5** sampled OGG banks, **2** spectral-split concert stems ([`scripts/concert_channels.py`](./scripts/concert_channels.py)), KL-NMF + harmonic salience polyphonic piano transcription ([`scripts/transcribe_piano.py`](./scripts/transcribe_piano.py)), **20** WAV SFX & adaptive `30s` / Pterodactyl battle stems |
| **Real-Time 3D & Physics** | Three.js r187 WebGL + UnrealBloom + **Rapier3D 0.21 WASM** | Kinematic capsule contact sweeps, Dinobot & mini-dino companion routing ([`miniDinoBrain.ts`](./src/domain/miniDinoBrain.ts)), Fire Dino flame-cone cooking/burning & organic gaits at **60 FPS** |
| **Runtime Optimization** | Pooled HTML HUD nodes ([`HudOverlay.ts`](./src/ui/HudOverlay.ts)), rate-limited snapshots | `1.95 kB` HTML (`1.02 kB` gzip) + `9.80 kB` gzip CSS + `485.68 kB` gzip app JS + `147.65 kB` gzip Three.js (`1,644.49 kB` gzip Rapier WASM) |
| **Strict Schema & Quality** | TypeScript strict mode (`tsc --noEmit`), **Zod v4**, Vitest | **0** type errors · **36** test suites · **165** passing automated tests |

### Game Modes & Controls
- **Difficulty Presets:** `Normal` (`4:00`), `Volcánico` (`3:15` faster hazards), and `Extinción` (`2:30` intense survival, triggering frantic 30s countdown & distinct Pterodactyl attack battle audio).
- **Misión meteorito · 1 jugador con Dinobot:** Transfer the Chef Hat (`Q` / `Shift` / Gamepad `Y`/`LB`/`RB`) with a choreographed head-flick → foot-catch → head-kick animation while Dinobot harvests and defends.
- **Companion assistance** — You can touch Dinobot or another player, stop together and back away immediately. Keep walking to slide past when there is room. Stand on an available courtyard plate for half a second in 1P to call Dinobot to its partner plate. Rescued mini-dinos share cooking and tortilla deliveries for 45 seconds of active kitchen time. Their labels show the current job.
- **Puzzle recovery** — Interact on a pink ring to reset the Magma or Solar orbs. If the Solar gate closes behind you, interact from inside to reopen it. Crystal Cavern marks the next note and shows when cubes reach their goals.
- **Misión cooperativa · 2 jugadores locales:** Split co-op on keyboard (`WASD + E + Q/F` vs. `Arrows + Enter + Shift`) or dual USB/Bluetooth gamepads.
- **Exploración libre:** Timerless open valley with automatic `localStorage` persistence for Golden Relics, breakable boulders, and 3 Dimensional Puzzle Realms.
- **Mundo Musical** includes a two-octave piano and a five-lane concert. Play **Del fogón al impacto** (3:56), **La taquería jurásica** (2:53), **Alerta de impacto** (1:04) or a short original composition. Concert prompts follow the song's accents with tempo-aware spacing (`0.23–0.32s`, `200 ms` hit window) so phrases stay expressive and comfortable; hits open the melodic channel and add a tactile instrument attack while misses cut the mix and drop melody until your next hit. In practice, every key and preview (**▶ Escuchar** / **⏸ Pausar** with pause-position resume) runs authentically through the selected [sampled instrument](./public/audio/keys/CREDITS.md) (`Piano` by default) with transcribed two-handed dynamics (`velocity`, `playDurationSec`), voice-led `pianoBacking` left-hand bass + chord voicings, and rolled `harmonyMidis` chords on guided hits. Time taps and sustained notes to the strike line with S, D, F, J and K. In free play, use the arrows to move and Shift to switch performers. See [concert timing](./docs/decisions/2026-12-14-concert-timing.md) to regenerate the charts.
- **Customizable Controls & Cross-Screen Navigation:** Rebind P1, P2, concert lanes, and Utility keys live via the **Configurar teclas** modal (`localStorage` persisted), and switch instantly between Main Menu, Normal Mission, Open World, and Music Mode from the topbar, Pause, End screen, and Rhythm toolbar.
- **Utilities:** Return Home (`H` or click Radar Mini-Map), Cycle 3D Camera (`C`), Zoom (Mouse Wheel), Audio Mute (`M`), Pause (`Esc` / `P`).

---

## 3. AWS Serverless + Generative AI Architecture

![RexSurvivor AWS Serverless & Bedrock Architecture](./docs/assets/aws-architecture.svg)

### Architecture Data Flow (Steps 1–8)
1. **Browser Ingress (`1`):** Players open `https://rexsurvivor.amplify.app/` via **Amazon CloudFront** Edge HTTPS with zero client installation (`1P + Dinobot`, `2P`, Open World, and Music modes, plus `localStorage` offline fallback).
2. **Static SPA & Procedural Asset Delivery (`2`):** CloudFront serves the **AWS Amplify Hosting** production build (`dist/` generated from [`amplify.yml`](./amplify.yml))—including `44` PBR textures, `5` OGG instrument banks, spectral-split concert audio stems, and `VITE_AWS_API_URL` injected at build time.
3. **REST & GenAI API (`3`):** Game client calls **Amazon API Gateway (HTTP API)** with CORS enabled over HTTPS (`GET /recipe`, `POST /coach`, `POST /scores`, `GET /leaderboard`).
4. **Serverless Compute (`4`):** Requests route to **AWS Lambda (`ScoresFunction`, Node.js 22, 256 MB, 15s)** inside [`infra/aws/lambdas/scores/index.mjs`](./infra/aws/lambdas/scores/index.mjs) for schema bounds validation and routing.
5. **Amazon Bedrock Converse API (`5`):** Lambda invokes **Amazon Bedrock (`amazon.nova-micro-v1:0`)** via `ConverseCommand` in two cost-optimized modes: **`GET /recipe` on demand** (only when clicking *Nueva Receta*, with **zero idle calls** on load) and **`POST /coach` automatically post-match** using real session telemetry.
6. **Global Leaderboard Storage (`6`):** Verified team scores persist in **Amazon DynamoDB** (`RexSurvivorScores` table, `PAY_PER_REQUEST`, descending queries via `LeaderboardIndex` Top-5 GSI).
7. **Continuous Delivery (`7`):** Pushes to `main` on **GitHub** automatically trigger AWS Amplify rebuilds and deployments.
8. **Infrastructure as Code & Telemetry (`8`):** **AWS SAM / CloudFormation** ([`infra/aws/template.yaml`](./infra/aws/template.yaml)) provisions API Gateway, Lambda, DynamoDB, CloudWatch Logs, and conditional least-privilege Bedrock IAM policies while **Amazon CloudWatch** captures latency metrics and Bedrock diagnostics.

### Runtime Request Sequence

```mermaid
flowchart LR
  Client["Web Client<br/>(Amplify / CloudFront)"] -->|"HTTPS REST"| APIGW["Amazon API Gateway<br/>(HTTP API)"]
  APIGW -->|"Invoke"| Lambda["AWS Lambda (Node.js 22)<br/>ScoresFunction"]
  Lambda -->|"Converse API (On-Demand /recipe<br/>+ Post-Match /coach)"| Bedrock["Amazon Bedrock<br/>amazon.nova-micro-v1:0"]
  Lambda -->|"Query / PutItem<br/>LeaderboardIndex GSI"| DDB["Amazon DynamoDB<br/>RexSurvivorScores"]
```

### AWS Services & Estimated Hackathon Cost

| Component | AWS Service | Responsibility | Est. Daily Cost (Hackathon Scale) |
| --- | --- | --- | --- |
| **Web Hosting & Edge CDN** | **AWS Amplify + CloudFront** | Builds Vite `dist/` from GitHub (`amplify.yml`) and serves HTTPS | **\$0.00/day** *(Free Tier: 1,000 build min + 15 GB served)* |
| **REST API** | **Amazon API Gateway (HTTP API)** | CORS endpoints: `GET /recipe`, `POST /coach`, `POST /scores`, `GET /leaderboard` | **\$0.00/day** *(~\$1.00 per million requests)* |
| **Serverless Compute** | **AWS Lambda (Node.js 22)** | Payload validation, DynamoDB access, Bedrock Converse client | **\$0.00/day** *(Free Tier: 1M requests/mo)* |
| **Database** | **Amazon DynamoDB** | `RexSurvivorScores` (`PAY_PER_REQUEST` + `LeaderboardIndex` GSI) | **\$0.00/day** *(Always Free: 25 GB + 25 WCU/RCU eq.)* |
| **Generative AI** | **Amazon Bedrock (`amazon.nova-micro-v1:0`)** | On-demand taco recipe ideation & post-match team-building coaching | **< \$0.01/day** *(\$0.035 / 1M input · \$0.14 / 1M output tokens)* |

### Live Hackathon Demo Guide (Showcasing Bedrock & DynamoDB)
1. **On-Demand Live GenAI Showcase:** Open `https://rexsurvivor.amplify.app/`. The **Amazon Bedrock AI** card starts ready (`LISTO`) with zero idle API calls; click **`🎲 Nueva Receta`** live in front of judges to invoke `GET /recipe` on demand, switching the pill to **`EN VIVO`** with a fresh prehistoric taco special and tagline.
2. **In-Game Persistence:** Start any mission; the active Bedrock special (`Bedrock: ...`) appears at the bottom of the top-left `RECETAS LÁSER` card.
3. **Post-Match AI Team Coach + Global Leaderboard:** Finish a match to see **`🤖 COACH DE EQUIPO · TEAM-BUILDING IA`** automatically call `POST /coach` with your real telemetry, then submit a 3–10 character team name (`POST /scores`) and verify it ranks live inside the **Amazon DynamoDB Top 5** (`☁️ AWS LIVE`).

---

## 4. Quickstart & Verification

### Run Locally

```bash
npm install
npm run generate-assets   # Optional: regenerates public/textures/ and src/generated/audioData.ts
npm run dev               # Starts Vite dev server at http://localhost:5173
```

*(Leaving `VITE_AWS_API_URL` empty in `.env` keeps everything playable offline via seeded `localStorage` and telemetry-aware local coaching.)*

### Verification Commands

```bash
npm run typecheck   # Strict TypeScript check (tsc --noEmit)
npm test            # Vitest suite (36 suites, 165 unit, AWS/Lambda, & Rapier3D physics tests)
npm run build       # Production Vite bundle in dist/
```

### Deploy Backend to AWS (SAM)

```bash
cd infra/aws
sam build
sam deploy --parameter-overrides EnableBedrock=true BedrockModelId=amazon.nova-micro-v1:0
```

See [the AWS Deployment Guide](./docs/reference/aws-deployment-guide.md) and [`infra/aws/README.md`](./infra/aws/README.md) for initial `--guided` setup and `Invoke-RestMethod` / `curl` smoke tests.

---

## Project Structure

- [`GDD.md`](./GDD.md) — Complete 3D Game Design Document (world quadrants, recipes, Dinobot AI, hazards, cutscenes).
- [`TASKS.md`](./TASKS.md) — Phase-by-phase engineering checklist.
- [`AGENTS.md`](./AGENTS.md) — Repository engineering standards and conventions.
- [`amplify.yml`](./amplify.yml) — AWS Amplify Hosting CI/CD specification (`dist/`).
- [`scripts/`](./scripts/generate_assets.py) — Procedural asset & music pipelines: NumPy + Pillow PBR/WAV generator (`generate_assets.py`), 2-channel spectral audio splitter ([`concert_channels.py`](./scripts/concert_channels.py)), and KL-NMF + harmonic salience polyphonic piano transcriber ([`transcribe_piano.py`](./scripts/transcribe_piano.py)).
- [`src/engine3d/`](./src/engine3d/) — Three.js r187 rendering, skeletal dino rigs (`DinoRigBuilder`), locomotion & dance animators, procedural 3D food (`FoodMeshBuilder`), realm terrain (`realmTerrain`), concert stage & crowd (`MusicWorld3D`, `RhythmCrowd3D`), particle pools, and Rapier3D physics (`PhysicsWorld`).
- [`src/game3d/`](./src/game3d/) — `GameApp3D`, `DinoController3D`, `DinobotNavigator`, `GamepadInput`, `KitchenManager3D`, `ExteriorManager3D`, `HazardsManager3D`, and `RealmManager3D`.
- [`src/domain/`](./src/domain/) — Framework-agnostic recipes, Dinobot & Mini-Dino helper brains (`dinobotBrain`, `miniDinoBrain`), puzzle & realm logic, concert rhythm & guided songs (`meteorRhythm`, `musicSongs`), gameplay modifiers, world coordinates, and Zod schemas.
- [`src/ui/`](./src/ui/) — Pooled HTML HUD overlays, Amazon Bedrock menu & post-match Team Coach cards, Radar Mini-Map, SVG hat cooldown ring, and Meteor Rhythm stage (`RhythmStage`).
- [`src/services/`](./src/services/) & [`src/systems/`](./src/systems/) — Typed AWS HTTP client (`awsService.ts`), custom keybindings persistence (`controlsConfig.ts`), Open World save persistence (`openWorldSave.ts`), OGG instrument sampler (`MusicSampler.ts`), and adaptive audio engine (`AudioSystem.ts`).
- [`tests/`](./tests/) — Automated Vitest suite (`36` files, `165` tests mirroring `src/` and `infra/`).
- [`infra/aws/`](./infra/aws/README.md) — AWS SAM `template.yaml` and Node.js 22 Lambda (`lambdas/scores/index.mjs`).
- [`docs/README.md`](./docs/README.md) — Architecture Decision Records ([ADR 001](./docs/decisions/2026-12-12-architecture-and-aws-readiness.md), [ADR 002](./docs/decisions/2026-12-12-3d-engine-physics-and-asset-pipeline.md), [ADR 003](./docs/decisions/2026-12-14-amazon-bedrock-converse-and-architecture.md), [ADR 004](./docs/decisions/2026-12-14-dino-contact-and-helper-routing.md), [ADR 005](./docs/decisions/2026-12-14-concert-timing.md)), vector diagram, and AWS deployment reference.
