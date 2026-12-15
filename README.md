# RexSurvivor 3D

[![Live Demo](https://img.shields.io/badge/Live%20Demo-AWS%20Amplify-DD344C?style=for-the-badge&logo=awsamplify&logoColor=white)](https://rexsurvivor.amplify.app/)
[![Amazon Bedrock](https://img.shields.io/badge/GenAI-Amazon%20Bedrock%20Nova%20Micro-01A88D?style=for-the-badge&logo=amazonaws&logoColor=white)](#2-aws-serverless-and-generative-ai-architecture)
[![3D Engine](https://img.shields.io/badge/Engine-Three.js%20r187%20%2B%20Rapier3D%20WASM-0F172A?style=for-the-badge&logo=threedotjs&logoColor=white)](#3-innovation-and-engineering-efficiency-metrics)
[![Tests](https://img.shields.io/badge/Vitest-36%20Suites%20%7C%20165%20Passing-16A34A?style=for-the-badge&logo=vitest&logoColor=white)](#5-quickstart-verification-and-aws-deployment)

**RexSurvivor 3D** is an open-source **3D cooperative crisis-management, team-building, and logic-puzzle web platform** disguised as a fast-paced prehistoric survival game. Powered by **Three.js r187**, **Rapier3D 0.21 WASM**, procedural **Python (`NumPy + Pillow`)** PBR/audio pipelines, and **8 AWS services across 5 serverless & generative AI components** running **Amazon Bedrock** (`amazon.nova-micro-v1:0`), it launches instantly at 60 FPS in any desktop browser with zero downloads and near-zero cloud operating cost.

> **Play Live on AWS Amplify:** https://rexsurvivor.amplify.app/

### Contents
- [1. Technological Impact and Real-World Value](#1-technological-impact-and-real-world-value)
- [2. AWS Serverless and Generative AI Architecture](#2-aws-serverless-and-generative-ai-architecture)
- [3. Innovation and Engineering Efficiency Metrics](#3-innovation-and-engineering-efficiency-metrics)
- [4. Game Modes, Mechanics and Controls](#4-game-modes-mechanics-and-controls)
- [5. Quickstart, Verification and AWS Deployment](#5-quickstart-verification-and-aws-deployment)
- [6. Project Structure and Documentation](#6-project-structure-and-documentation)

---

## 1. Technological Impact and Real-World Value

Rather than treating multiplayer cooking and survival mechanics purely as entertainment, RexSurvivor 3D addresses two practical challenges across **corporate/academic team-building** and **low-budget 3D web engineering**:

### A. Gamified Education, Team-Building & Soft-Skills Training
- **Communication Under Countdown Pressure:** Players synchronize finite ingredients (meat, chilies, thermal cooling via the *Cubo Glacial S3*), stove fire containment, and aerial threats before a live mission timer expires.
- **Dynamic Role Delegation (Human + AI or 2P Co-op):** In `1P` mode, transferring the Chef Hat forces real-time context switching between tactical kitchen assembly and autonomous **Dinobot** pathfinding; in `2P` co-op (keyboard + dual USB/Bluetooth gamepads), partners split harvesting, chopping, cooking, and hazard defense.
- **Spatial & Logical Problem-Solving:** Three Dimensional Puzzle Realms (**Magma**, **Crystal**, and **Sun Temple**) train multi-step cause-and-effect reasoning using physics-driven pressure plates, movable magma orbs, ice mirrors, and synchronized beams.
- **Actionable Post-Match AI Coaching (`POST /coach`):** Every completed session sends real match telemetry (`victory`, `mode`, `difficulty`, `timeRemaining`, `tacosDelivered`, `maxComboStreak`, `worldsConquered`, `relicsCollected`, `laserCharge`) to **Amazon Bedrock** (`amazon.nova-micro-v1:0`), returning a tailored Spanish debrief on role division, crisis communication, and prioritization.

### B. Near-Zero-Cost Open-Source 3D Web Template
- **Zero External Art/Audio Licensing Costs:** A reproducible Python pipeline ([`scripts/generate_assets.py`](./scripts/generate_assets.py)) synthesizes 512px PBR textures and Web Audio / WAV assets locally—eliminating expensive asset packs while keeping builds deterministic.
- **Pay-Per-Request Serverless Elasticity:** Delivered via **AWS Amplify + Amazon CloudFront** and backed by **Amazon API Gateway (HTTP API)**, **AWS Lambda**, **Amazon DynamoDB (`PAY_PER_REQUEST`)**, **Amazon CloudWatch**, and **Amazon Bedrock**, keeping idle infrastructure cost at **\$0.00/day**.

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

## 2. AWS Serverless and Generative AI Architecture

![RexSurvivor 3D — Official AWS Serverless and Amazon Bedrock Architecture](./docs/assets/aws-architecture.png)

*Official AWS architecture diagram — [open full-resolution vector PDF](./docs/assets/aws-architecture.pdf).*

### Architectural Components (5 AWS Cloud Groups)
1. **Web Delivery component:** **Amazon CloudFront** (global HTTPS edge CDN serving `rexsurvivor.amplify.app`) + **AWS Amplify Hosting** (CI/CD Vite `dist/` builds via [`amplify.yml`](./amplify.yml), PBR/audio assets, and `VITE_AWS_API_URL`).
2. **Source & Infrastructure as Code component:** **GitHub (Public Repo)** (`ChristianFrisancho/Rexsurvivor`, `main` webhook CI/CD + versioned asset scripts) + **AWS SAM & CloudFormation** ([`infra/aws/template.yaml`](./infra/aws/template.yaml) in `us-east-1` with least-privilege IAM).
3. **Serverless API & Compute component:** **Amazon API Gateway** (CORS-enabled HTTP API for `GET /recipe`, `POST /coach`, `POST /scores`, `GET /leaderboard`) + **AWS Lambda (Node.js 22)** (`ScoresFunction`, `256 MB`, `15s` in [`infra/aws/lambdas/scores/index.mjs`](./infra/aws/lambdas/scores/index.mjs)).
4. **Generative AI component:** **Amazon Bedrock** (`amazon.nova-micro-v1:0` via Converse API for cost-optimized on-demand `GET /recipe` and post-match `POST /coach`, with **zero idle calls**).
5. **Persistence & Observability component:** **Amazon DynamoDB** (`RexSurvivorScores` table, `PAY_PER_REQUEST`, Top-5 `LeaderboardIndex` GSI) + **Amazon CloudWatch** (execution logs, latency metrics, and Bedrock diagnostics).

### End-to-End Request & Delivery Flow (Steps 1–8 + Telemetry)
1. **Browser Ingress (`1`):** `Players (Web Browser)` open `https://rexsurvivor.amplify.app/` through **Amazon CloudFront** over global Edge HTTPS—running Three.js r187, Rapier3D WASM, WAV/WebAudio + OGG sampler, and 44 PBR textures in `1P+AI` or `2P` modes with offline `localStorage` fallback.
2. **Managed Edge Origin (`2`):** **Amazon CloudFront** serves the static SPA bundle built by **AWS Amplify Hosting** (`dist/` from [`amplify.yml`](./amplify.yml)) along with PBR textures, sampled audio banks, and injected `VITE_AWS_API_URL`.
3. **HTTPS API Calls (`3`):** Game clients invoke **Amazon API Gateway** (HTTP API with CORS enabled) on `GET /recipe`, `POST /coach`, `POST /scores`, and `GET /leaderboard`.
4. **Serverless Compute (`4`):** API Gateway routes requests to **AWS Lambda (`ScoresFunction`, Node.js 22, 256 MB, 15s)** inside [`infra/aws/lambdas/scores/index.mjs`](./infra/aws/lambdas/scores/index.mjs) for schema bounds validation, Bedrock Converse SDK calls, and DynamoDB persistence.
5. **Amazon Bedrock Converse API (`5`):** Lambda invokes **Amazon Bedrock (`amazon.nova-micro-v1:0`)** via `ConverseCommand` in two cost-optimized patterns: **on-demand `GET /recipe`** (only when clicking *Nueva Receta*, guaranteeing zero idle calls on menu load) and **automatic post-match `POST /coach`** using real session telemetry.
6. **Global Leaderboard Storage (`6`):** Verified team scores are written to and queried from **Amazon DynamoDB** (`RexSurvivorScores`, `PAY_PER_REQUEST`) using descending Top-5 range queries on `LeaderboardIndex`.
7. **Continuous Delivery Webhook (`7`):** Commits pushed to `main` on **GitHub** (`ChristianFrisancho/Rexsurvivor`) trigger **AWS Amplify Hosting** CI/CD rebuilds automatically.
8. **Infrastructure as Code & Least-Privilege IAM (`8`):** **AWS SAM & CloudFormation** ([`infra/aws/template.yaml`](./infra/aws/template.yaml), `us-east-1`) declaratively provisions API Gateway, Lambda, DynamoDB, CloudWatch Logs, and conditional least-privilege Bedrock/DynamoDB IAM policies across the backend, AI, and persistence components.
- **Telemetry & Invocation Logs (`AWS Lambda ⇢ Amazon CloudWatch`):** Streams Lambda invocation traces, request latency metrics, and Bedrock model diagnostics / fallback status to **Amazon CloudWatch**.

### API Endpoints & Offline Fallback

| Route | Trigger in App | AWS Services Invoked | Offline / Local Fallback (`VITE_AWS_API_URL` unset) |
| --- | --- | --- | --- |
| `GET /recipe` | Clicking **`🎲 Nueva Receta`** in Main Menu | API Gateway → Lambda → Amazon Bedrock | Rotates curated prehistoric specials locally |
| `POST /coach` | Match finish (victory or timeout) | API Gateway → Lambda → Amazon Bedrock | Telemetry-aware Spanish coaching heuristics |
| `POST /scores` | Submitting a 3–10 char team name | API Gateway → Lambda → Amazon DynamoDB | Persists top scores in browser `localStorage` |
| `GET /leaderboard` | Opening Menu or End-of-Match Leaderboard | API Gateway → Lambda → Amazon DynamoDB (`LeaderboardIndex`) | Returns seeded Top 5 `localStorage` leaderboard |

### AWS Services & Estimated Hackathon Cost

| Component Group | AWS Service | Responsibility | Est. Daily Cost (Hackathon Scale) |
| --- | --- | --- | --- |
| **Web Delivery** | **Amazon CloudFront + AWS Amplify Hosting** | Global HTTPS Edge CDN (`rexsurvivor.amplify.app`) + GitHub CI/CD Vite builds ([`amplify.yml`](./amplify.yml)) | **\$0.00/day** *(Free Tier: 1,000 build min + 15 GB served)* |
| **Source & IaC** | **AWS SAM & CloudFormation** | Declarative stack provisioning (`infra/aws/template.yaml`, `us-east-1`) & least-privilege IAM | **\$0.00/day** *(No charge for SAM/CloudFormation templates)* |
| **Serverless API** | **Amazon API Gateway (HTTP API)** | CORS endpoints: `GET /recipe`, `POST /coach`, `POST /scores`, `GET /leaderboard` | **\$0.00/day** *(~\$1.00 per million requests)* |
| **Serverless Compute** | **AWS Lambda (Node.js 22)** | `ScoresFunction` (256 MB, 15s): payload validation, DynamoDB access, Bedrock Converse client | **\$0.00/day** *(Free Tier: 1M requests/mo)* |
| **Generative AI** | **Amazon Bedrock (`amazon.nova-micro-v1:0`)** | On-demand taco recipe ideation & post-match team-building coaching (zero idle calls) | **< \$0.01/day** *(\$0.035 / 1M input · \$0.14 / 1M output tokens)* |
| **Persistence** | **Amazon DynamoDB** | `RexSurvivorScores` (`PAY_PER_REQUEST` + `LeaderboardIndex` Top-5 GSI) | **\$0.00/day** *(Always Free: 25 GB + 25 WCU/RCU eq.)* |
| **Observability** | **Amazon CloudWatch** | Invocation logs, request latency metrics, and Bedrock diagnostics | **\$0.00/day** *(Free Tier: 5 GB ingestion + basic metrics)* |

### Live Hackathon Demo Guide (Showcasing Bedrock & DynamoDB)
1. **On-Demand Live GenAI Showcase:** Open `https://rexsurvivor.amplify.app/`. The **Amazon Bedrock AI** card starts ready (`LISTO`) with zero idle API calls; click **`🎲 Nueva Receta`** live in front of judges to invoke `GET /recipe` on demand, switching the pill to **`EN VIVO`** with a fresh prehistoric taco special and tagline.
2. **In-Game Persistence:** Start any mission; the active Bedrock special (`Bedrock: ...`) stays synced at the bottom of the top-left `RECETAS LÁSER` HUD card.
3. **Post-Match AI Team Coach + Global Leaderboard:** Finish a match to see **`🤖 COACH DE EQUIPO · TEAM-BUILDING IA`** automatically call `POST /coach` with your live match telemetry, then submit a 3–10 character team name (`POST /scores`) and verify it ranks inside the **Amazon DynamoDB Top 5** (`☁️ AWS LIVE`).

---

## 3. Innovation and Engineering Efficiency Metrics

All metrics below are verified from [`package.json`](./package.json), the repository asset pipeline, and production build output in `dist/`:

| Engineering Pillar | Technology / Implementation | Verified Metric / Benefit |
| --- | --- | --- |
| **Procedural PBR Pipeline** | Python `NumPy` + `Pillow` ([`scripts/generate_assets.py`](./scripts/generate_assets.py)) | **44** seamless 512px PBR textures (`albedo`, `normal`, `roughness`) in `public/textures/` |
| **Audio Synthesis & Sampler** | Web Audio + OGG Sampler ([`AudioSystem.ts`](./src/systems/AudioSystem.ts), [`MusicSampler.ts`](./src/systems/MusicSampler.ts)) | **5** sampled OGG banks, **4** spectral-split concert/guide stems ([`scripts/concert_channels.py`](./scripts/concert_channels.py)), KL-NMF + harmonic salience polyphonic piano transcription ([`scripts/transcribe_piano.py`](./scripts/transcribe_piano.py)), **20** WAV SFX, **2** full WAV soundtrack tracks & adaptive `30s` / Pterodactyl battle stems |
| **Real-Time 3D & Physics** | Three.js r187 WebGL + UnrealBloom + **Rapier3D 0.21 WASM** | Kinematic capsule contact sweeps, Dinobot & mini-dino companion routing ([`miniDinoBrain.ts`](./src/domain/miniDinoBrain.ts)), Fire Dino flame-cone cooking/burning & organic gaits at **60 FPS** |
| **Runtime Optimization** | Pooled HTML HUD nodes ([`HudOverlay.ts`](./src/ui/HudOverlay.ts)), rate-limited snapshots | `1.95 kB` HTML (`1.02 kB` gzip) + `9.80 kB` gzip CSS + `485.68 kB` gzip app JS + `147.65 kB` gzip Three.js (`1,644.49 kB` gzip Rapier WASM) |
| **Strict Schema & Quality** | TypeScript strict mode (`tsc --noEmit`), **Zod v4**, Vitest | **0** type errors · **36** test suites · **165** passing automated tests |

---

## 4. Game Modes, Mechanics and Controls

### Playable Modes & Difficulty Presets
- **Difficulty Presets:** `Normal` (`4:00`), `Volcánico` (`3:15` faster hazards), and `Extinción` (`2:30` intense survival, triggering frantic 30s countdown audio & distinct Pterodactyl attack battle stems).
- **Misión meteorito · 1 jugador con Dinobot:** Transfer the Chef Hat (`Q` / `Shift` / Gamepad `Y`/`LB`/`RB`) with a choreographed head-flick → foot-catch → head-kick animation while autonomous Dinobot harvests, defends, and collaborates.
- **Misión cooperativa · 2 jugadores locales:** Split co-op across two players using shared keyboard or dual USB/Bluetooth gamepads.
- **Exploración libre:** Timerless open valley with automatic `localStorage` persistence for Golden Relics, breakable boulders, and all 3 Dimensional Puzzle Realms.

### Mundo Musical (Sampled Piano & Meteor Rhythm Concert)
- **2-Octave Studio Practice:** Every key and preview (**▶ Escuchar** / **⏸ Pausar** with pause-position resume) renders authentically through the selected [sampled instrument bank](./public/audio/keys/CREDITS.md) (`Piano` by default) with transcribed two-handed dynamics (`velocity`, `playDurationSec`), voice-led `pianoBacking` left-hand bass + chords, and rolled `harmonyMidis` chords on guided hits.
- **5-Lane Meteor Rhythm Concert:** Play **Del fogón al impacto** (`3:56`), **La taquería jurásica** (`2:53`), **Alerta de impacto** (`1:04`), or a short original composition.
- **Concert Timing & Shield Mechanics:** Prompts follow musical accents with tempo-aware spacing (`0.23–0.32s`, `200 ms` hit window) so phrases stay expressive and comfortable; hits open the melodic channel and fire dual laser cannons while misses briefly dip the mix until your next hit. See [ADR 005 — Concert timing](./docs/decisions/2026-12-14-concert-timing.md) to regenerate charts cleanly.

### Companion AI & Puzzle Recovery
- **Companion Assistance:** You can touch Dinobot or another player, stop together, and back away cleanly—or keep walking to slide past when there is space. In `1P` mode, standing on an available courtyard plate for half a second summons Dinobot to its partner plate. Rescued mini-dinos share cooking and tortilla deliveries for 45 seconds of active kitchen time with live job labels.
- **Puzzle Recovery:** Interact on a pink ring to reset the **Magma** or **Solar** orbs. If the Solar Temple gate closes behind you, interact from inside to reopen it. **Crystal Cavern** highlights the next musical note and signals when cubes reach their targets.

### Controls & Cross-Screen Navigation

| Context | Actions & Default Bindings |
| --- | --- |
| **Player 1 (`1P` / `2P`)** | Move: `W` `A` `S` `D` · Interact / Chop: `E` · Transfer Chef Hat: `Q` · Special Ability: `F` |
| **Player 2 (`2P` Local)** | Move: `↑` `↓` `←` `→` · Interact / Chop: `Enter` · Special Ability: `Right Shift` |
| **USB / Bluetooth Gamepads** | Left Stick / D-Pad: Move · `A` / `X`: Interact · `Y` / `LB` / `RB`: Chef Hat · `B` / `RT`: Special Ability |
| **Mundo Musical & Concert** | 5-Lane Strike Line: `S`, `D`, `F`, `J`, `K` · Free Play Move: `↑` `↓` `←` `→` · Switch Performer: `Shift` |
| **Utilities** | Return Home: `H` (or click Radar Mini-Map) · Cycle Camera: `C` · Zoom: Mouse Wheel · Mute: `M` · Pause: `Esc` / `P` |

- **Live Key Rebinding & Cross-Screen Navigation:** Rebind Player 1, Player 2, Concert lanes, and Utility keys anytime via **Configurar teclas** (`localStorage` persisted), and switch seamlessly between Main Menu, Normal Mission, Exploración libre, and Mundo Musical from the topbar, Pause screen, End screen, and Rhythm toolbar.

---

## 5. Quickstart, Verification and AWS Deployment

### Run Locally

```bash
npm install
npm run generate-assets   # Optional: regenerates public/textures/ and src/generated/audioData.ts
npm run dev               # Starts Vite dev server at http://localhost:5173
```

*(Leaving `VITE_AWS_API_URL` empty in `.env` keeps every feature playable offline via seeded `localStorage` and telemetry-aware local coaching.)*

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

See [the AWS Deployment Guide](./docs/reference/aws-deployment-guide.md) and [`infra/aws/README.md`](./infra/aws/README.md) for initial `--guided` setup (`stack_name = "rexsurvivor-backend"`, `region = "us-east-1"`) and live endpoint smoke tests.

---

## 6. Project Structure and Documentation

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
- [`infra/aws/`](./infra/aws/README.md) — AWS SAM `template.yaml`, `samconfig.toml`, and Node.js 22 Lambda (`lambdas/scores/index.mjs`).
- [`docs/README.md`](./docs/README.md) — Documentation hub with the [AWS architecture PNG](./docs/assets/aws-architecture.png) & [vector PDF](./docs/assets/aws-architecture.pdf), [AWS Deployment Guide](./docs/reference/aws-deployment-guide.md), and Architectural Decision Records ([ADR 001](./docs/decisions/2026-12-12-architecture-and-aws-readiness.md), [ADR 002](./docs/decisions/2026-12-12-3d-engine-physics-and-asset-pipeline.md), [ADR 003](./docs/decisions/2026-12-14-amazon-bedrock-converse-and-architecture.md), [ADR 004](./docs/decisions/2026-12-14-dino-contact-and-helper-routing.md), [ADR 005](./docs/decisions/2026-12-14-concert-timing.md)).
