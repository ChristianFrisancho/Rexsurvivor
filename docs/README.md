# Documentation

Entry point to current project documentation.

## Core Documents

- [Root README](../README.md) — Quickstart, game modes (`Mundo Abierto` free-roam), controls (`[C]` camera presets), 3D modules, and AWS deployment overview.
- [Game Design Document](../GDD.md) — Complete 3D mechanics, world quadrants, recipes, abilities, physics, and audio/AWS design.
- [Implementation Checklist](../TASKS.md) — Milestone progress tracker (Phases 0–7 complete, including skeletal rigs, sculpted food, 5-biome open world, and 3 Dimensional Puzzle Realms).

## Sections

- [Architectural Decisions](./decisions/README.md)
  - [ADR 002: Three.js r187 3D Engine, Rapier3D Physics, Zod Schemas & NumPy/Pillow Asset Pipeline](./decisions/2026-12-12-3d-engine-physics-and-asset-pipeline.md) *(Current engine & asset architecture; expanded in Phase 7 per `TASKS.md`)*
  - [ADR 001: Game Architecture, Pinned Toolchain, and AWS Readiness](./decisions/2026-12-12-architecture-and-aws-readiness.md) *(Initial AWS & repo structure baseline; 2D Phaser runtime superseded by ADR 002)*
- [Reference](./reference/aws-deployment-guide.md)
  - [AWS Deployment Guide](./reference/aws-deployment-guide.md) — Amplify, SAM, API Gateway, Lambda, DynamoDB, and Bedrock instructions.
