# Documentation

Entry point to current project documentation.

## Core Documents

- [Root README](../README.md) — Impact narrative, official AWS serverless + Bedrock architecture, innovation metrics, game modes/controls, and quickstart.
- [Game Design Document](../GDD.md) — Complete 3D mechanics, world quadrants, recipes, abilities, physics, and audio/AWS design.
- [Implementation Checklist](../TASKS.md) — Milestone progress tracker (Phases 0–8).

## Architecture & Visual Assets

- [AWS Serverless & Bedrock Architecture (PNG)](./assets/aws-architecture.png) — High-resolution diagram covering all 5 cloud component groups (CloudFront, Amplify, GitHub, AWS SAM/CloudFormation, API Gateway, Lambda, Amazon Bedrock, DynamoDB, and CloudWatch).
- [AWS Serverless & Bedrock Architecture (Vector PDF)](./assets/aws-architecture.pdf) — Original full-resolution Draw.io vector export.

## Sections

- [Architectural Decisions](./decisions/README.md)
  - [ADR 005 — Concert timing and stage alignment](./decisions/2026-12-14-concert-timing.md)
  - [ADR 004 — Dino contact and companion routing](./decisions/2026-12-14-dino-contact-and-helper-routing.md)
  - [ADR 003: Amazon Bedrock Converse API Integration, AI Team Coach & Serverless Architecture](./decisions/2026-12-14-amazon-bedrock-converse-and-architecture.md) *(Current generative AI & serverless backend specification)*
  - [ADR 002: Three.js r187 3D Engine, Rapier3D Physics, Zod Schemas & NumPy/Pillow Asset Pipeline](./decisions/2026-12-12-3d-engine-physics-and-asset-pipeline.md) *(Current 3D engine & procedural asset pipeline)*
  - [ADR 001: Game Architecture, Pinned Toolchain, and AWS Readiness](./decisions/2026-12-12-architecture-and-aws-readiness.md) *(Initial AWS & repo baseline; 2D Phaser runtime superseded by ADR 002)*
- [Reference](./reference/aws-deployment-guide.md)
  - [AWS Deployment Guide](./reference/aws-deployment-guide.md) — Amplify, SAM (`EnableBedrock=true`), API Gateway, Lambda (`amazon.nova-micro-v1:0`), DynamoDB, and Bedrock verification commands.
