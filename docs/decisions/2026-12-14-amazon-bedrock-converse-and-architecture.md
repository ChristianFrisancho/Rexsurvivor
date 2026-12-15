# ADR 003: Amazon Bedrock Converse API Integration, AI Team Coach & Serverless Architecture

- **Date:** 2026-12-14
- **Status:** Accepted

## Context

RexSurvivor 3D previously shipped an optional Amazon Bedrock integration (`EnableBedrock=false`) inside [the AWS SAM template](../../infra/aws/template.yaml) targeting `anthropic.claude-3-5-haiku-20241022-v1:0` via legacy `InvokeModel` for a single recipe title on `GET /recipe`. In practice, defaulting Bedrock to `false` hid generative AI in the live hackathon demo (`source: "fallback"`), and a single unstyled text banner on the title menu failed to showcase how generative AI supports real-time **team-building, crisis communication, and role delegation**—a key impact dimension alongside AWS architecture depth.

Furthermore, official AWS Bedrock guidance recommends using the unified **Converse API** (`ConverseCommand` in `@aws-sdk/client-bedrock-runtime` `^3.700.0`) with first-party **Amazon Nova Micro** (`amazon.nova-micro-v1:0`) and cross-region-compatible IAM ARNs so requests avoid third-party marketplace onboarding friction while achieving low latency and minimal cost.

## Decision

1. **Enable Amazon Bedrock by Default with Amazon Nova Micro (`amazon.nova-micro-v1:0`):**
   - Set `EnableBedrock` default to `'true'` and `BedrockModelId` default to `'amazon.nova-micro-v1:0'` in [the AWS SAM template](../../infra/aws/template.yaml) and [the Scores Lambda handler](../../infra/aws/lambdas/scores/index.mjs).
   - Expand `ScoresFunction`'s conditional `bedrock:InvokeModel` IAM policy to cover foundation models across regions (`arn:aws:bedrock:*::foundation-model/...`) and inference profile ARNs (`arn:aws:bedrock:<region>:<account>:inference-profile/<modelId>`).
   - Increase `ScoresFunction` timeout from `10s` to `15s` (and frontend timeouts to `8–9s`) to absorb cold-start latency reliably.
2. **Standardize on the Bedrock Converse API (`ConverseCommand`):**
   - Upgrade `getDefaultBedrockClient()` in [the Scores Lambda handler](../../infra/aws/lambdas/scores/index.mjs) to invoke `ConverseCommand` dynamically (keeping `@aws-sdk/*` lazily imported inside helpers so local Vitest suites run without Lambda runtime packages installed in the root workspace) while retaining a compatibility path for legacy `invokeModel` test doubles.
3. **Add Dual Generative AI Touchpoints (`GET /recipe` + `POST /coach`):**
   - Upgrade `GET /recipe` to return structured JSON (`{ recipeName, tagline, source, modelId }`) invoked **on demand** only when clicking **Nueva Receta** (guaranteeing zero idle Bedrock calls on menu load), updating the title menu pill (`⚡ EN VIVO`, `☁️ API FALLBACK`, or `💾 LOCAL`), flavor tagline, and synced in-game recipe card footer.
   - Add `POST /coach` validated by `validateCoachPayload` to analyze post-match team telemetry (`victory`, `mode`, `difficulty`, `timeRemaining`, `tacosDelivered`, `maxComboStreak`, `worldsConquered`, `relicsCollected`, `laserCharge`) and surface an actionable Spanish team-building debrief in the end-of-match modal ([`HudOverlay`](../../src/ui/HudOverlay.ts)) with seamless telemetry-aware local fallback when offline.
4. **Publish Official AWS Vector Architecture & Reorganized README:**
   - Add [the official AWS architecture diagram](../assets/aws-architecture.png) and [its source vector PDF](../assets/aws-architecture.pdf) alongside the player-journey Mermaid diagram and impact/efficiency documentation in [the root README](../../README.md).

## Tradeoffs

- **Amazon Nova Micro (`amazon.nova-micro-v1:0`) vs. Claude 3.5 Haiku:** Nova Micro is AWS first-party, low-latency, low-cost (~$0.035 per million input tokens / ~$0.14 per million output tokens), and requires no external Anthropic use-case form for first-time AWS hackathon accounts, while `BedrockModelId` remains parameterized so any compatible Converse model or cross-region inference profile can be substituted without code changes.
- **Public Read/Write Endpoints for Hackathon Demo vs. Cognito Auth:** Keeping `/recipe`, `/coach`, `/scores`, and `/leaderboard` unauthenticated with strict Zod/server-side bounds validation removes login friction during live judging; adding WAF rate limiting or Cognito is straightforward if moving beyond hackathon scope.

## Validation & Verified References

- **Official AWS Documentation Verified (2026-12-14):**
  - Bedrock Converse API Reference (`Converse`): https://docs.aws.amazon.com/bedrock/latest/APIReference/API_runtime_Converse.html
  - Amazon Nova Using Converse API Guide (`amazon.nova-*`): https://docs.aws.amazon.com/nova/latest/userguide/using-converse-api.html
  - Amazon Bedrock Inference Profiles IAM Prerequisites: https://docs.aws.amazon.com/bedrock/latest/userguide/inference-profiles-use.html
- **Automated Verification:**
  - `tests/infra/scoresLambda.test.ts` verifies mocked `ConverseCommand` execution, legacy `invokeModel` compatibility, structured `/recipe` JSON parsing, `/coach` payload validation (`400` / `200`), and fallback behavior.
  - `tests/services/awsService.test.ts` verifies typed frontend Zod parsing and offline fallback behavior for `fetchPrehistoricRecipe` and `fetchBedrockMatchCoach`.

## Affected Documents

- [AWS Architecture Diagram (PNG)](../assets/aws-architecture.png)
- [AWS Architecture Diagram (Vector PDF)](../assets/aws-architecture.pdf)
- [AWS SAM Template](../../infra/aws/template.yaml)
- [Scores Lambda Handler](../../infra/aws/lambdas/scores/index.mjs)
- [Frontend AWS Service](../../src/services/awsService.ts)
- [HUD Overlay](../../src/ui/HudOverlay.ts)
- [AWS Deployment Guide](../reference/aws-deployment-guide.md)
- [Root README](../../README.md)
