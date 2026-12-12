# ADR 001: Game Architecture, Pinned Toolchain, and AWS Readiness

- **Date:** 2026-12-12
- **Status:** Partially Superseded (Domain/AWS SAM decisions remain active; 2D Phaser runtime superseded by [ADR 002](./2026-12-12-3d-engine-physics-and-asset-pipeline.md))

## Context

RexSurvivor requires a self-contained Phaser 3 + TypeScript + Vite web game that runs immediately on localhost with zero external media assets and deploys cleanly to AWS Amplify + API Gateway + Lambda + DynamoDB (+ optional Amazon Bedrock).

## Decision

1. **Pinned Toolchain Versions (verified against npm registry on 2026-12-12):**
   - `phaser`: `^3.90.0` (Phaser 4.x is published under `@latest`, so pinning `^3.90.0` prevents accidental Phaser 4 breaking changes).
   - `vite`: `^6.4.6` with dedicated `phaser` Rollup manual chunk.
   - `typescript`: `^5.9.3` in `strict` mode (`noUnusedLocals`, `noUnusedParameters`).
   - `vitest`: `^3.2.7` for fast Node-based unit tests without browser overhead.
   - Runtime verified on Node.js `v22.23.5` and npm `12.2.2`.
2. **Decoupled Domain Layer (`src/domain/`):**
   - Pure TypeScript modules (`recipeLogic.ts`, `dinobotBrain.ts`, `puzzleLogic.ts`, `leaderboardValidation.ts`) have zero Phaser or DOM imports so game mechanics and edge cases are verified deterministically via Vitest.
3. **100% Procedural Graphics & Audio:**
   - `BootScene` draws every sprite, animation frame, tile, prop, and particle with `Phaser.GameObjects.Graphics.generateTexture()`.
   - `AudioSystem` synthesizes all sound effects using native Web Audio API nodes.
4. **AWS Serverless Backend Ready (`infra/aws/`):**
   - Frontend uses `import.meta.env.VITE_AWS_API_URL` and falls back cleanly to seeded `localStorage` when running offline or before backend deployment.
   - Backend is modeled as an AWS SAM template (`RexSurvivorScores` DynamoDB table, HTTP API Gateway with CORS, and Node.js 22 Lambda with dependency injection for full local unit testing).

## Tradeoffs

- **Procedural Canvas Textures vs External Spritesheets:** Eliminates 404 asset loading failures and guarantees instant startup, at the expense of hand-crafted pixel-art complexity. Mitigated by layered geometric detail and 2-frame animations.
- **SAM Template vs CDK:** SAM (`template.yaml`) is concise, hackathon-friendly, and requires no extra build step for Node.js ESM Lambdas.

## Validation

- `npx tsc --noEmit`
- `npm test`
- `npm run build`
- Live headless/webview browser smoke test on `http://localhost:5173`.

## Affected Documents

- [Root README](../../README.md)
- [Game Design Document](../../GDD.md)
- [Tasks Checklist](../../TASKS.md)
- [Documentation Index](../README.md)
