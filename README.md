# RexSurvivor

Prehistoric 2D top-down co-op kitchen action and semi-open-world survival game built with **Phaser 3**, **TypeScript**, and **Vite**, featuring 100% procedural graphics/audio and an AWS serverless leaderboard stack.

## Quickstart (Local)

```bash
npm install
npm run dev
```

Open `http://localhost:5173` in your browser.

### Verification Commands

```bash
npm run typecheck   # Strict TypeScript verification (tsc --noEmit)
npm test            # Vitest unit test suite (domain, AWS client, Lambda handler)
npm run build       # Production bundle into dist/
```

## Controls

- **1 Jugador (Modo Sombrero + Dinobot):**
  - Move: `WASD` or `Arrows`
  - Interact / Chop / Harvest / Extinguish / Totem: `E` or `Space`
  - Throw Chef Hat (switch dino & camera): `Q` or `Shift`
  - Class Ability (`Dash` / `Embestida` / `Cono de Fuego`): `F`
- **2 Jugadores Local:**
  - Player 1: Move `WASD` · Interact `E` · Ability `Q` or `F`
  - Player 2: Move `Arrows` · Interact `Enter` · Ability `Shift`
- **Audio Mute Toggle:** `M` or click the `🔊` HUD button.

## Project Structure

- [`GDD.md`](./GDD.md) — Complete Game Design Document (world quadrants, recipes, Dinobot AI, threats).
- [`TASKS.md`](./TASKS.md) — Phase-by-phase implementation checklist.
- [`AGENTS.md`](./AGENTS.md) — Repository engineering standards and conventions.
- [`amplify.yml`](./amplify.yml) — AWS Amplify build pipeline (`dist/`).
- [`src/`](./src/) — Game source code (`config/`, `types/`, `domain/`, `entities/`, `systems/`, `scenes/`, `services/`).
- [`tests/`](./tests/) — Automated Vitest suites mirroring `src/` and `infra/`.
- [`infra/aws/`](./infra/aws/README.md) — AWS SAM infrastructure (`template.yaml` + Node.js 22 Lambda).
- [`docs/README.md`](./docs/README.md) — Architecture decisions and reference guides.

## AWS Hackathon Deployment Architecture

| Component | AWS Service | Role in RexSurvivor |
| --- | --- | --- |
| Web Hosting | **AWS Amplify** | Connects GitHub repo, runs [`amplify.yml`](./amplify.yml), serves `dist/` via HTTPS. |
| REST API | **Amazon API Gateway** | Exposes CORS-enabled `POST /scores`, `GET /leaderboard`, and `GET /recipe`. |
| Serverless Compute | **AWS Lambda (Node.js 22)** | Validates team scores and reads/writes DynamoDB ([`index.mjs`](./infra/aws/lambdas/scores/index.mjs)). |
| Database | **Amazon DynamoDB** | `RexSurvivorScores` table (`id`, `timeRemaining`, `LeaderboardIndex` GSI). |
| Bonus AI (Optional) | **Amazon Bedrock** | Generates creative Spanish prehistoric taco names via `GET /recipe`. |

See [the AWS Deployment Guide](./docs/reference/aws-deployment-guide.md) and [`infra/aws/README.md`](./infra/aws/README.md) for deployment commands (`sam build && sam deploy --guided`) and environment setup (`VITE_AWS_API_URL`).
