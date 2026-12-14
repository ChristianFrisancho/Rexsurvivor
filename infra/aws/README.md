# RexSurvivor AWS Serverless & Bedrock Backend

AWS SAM template and Node.js 22 Lambda powering the live hackathon global leaderboard and **Amazon Bedrock** generative AI features (`GET /recipe` and `POST /coach`).

## Resources Defined in [`template.yaml`](./template.yaml)

- **DynamoDB Table (`RexSurvivorScores`):** `PAY_PER_REQUEST` table (`id`, `timeRemaining`) with a `LeaderboardIndex` GSI (`board`, `timeRemaining`) for fast descending Top 5 queries.
- **HTTP API (`RexSurvivorApi`):** Exposes CORS-enabled `POST /scores`, `GET /leaderboard`, `GET /recipe`, and `POST /coach`.
- **Lambda (`ScoresFunction`, Node.js 22):** Validates payloads (`lambdas/scores/index.mjs`), reads/writes DynamoDB, and invokes **Amazon Bedrock** (`amazon.nova-micro-v1:0` by default via Converse API) when `EnableBedrock=true` (enabled by default).

## Deploy or Update with AWS SAM

```bash
cd infra/aws
sam build
sam deploy --parameter-overrides EnableBedrock=true BedrockModelId=amazon.nova-micro-v1:0
```

For an initial setup without a `samconfig.toml`, run `sam deploy --guided`. Once deployed, set the `ApiBaseUrl` stack output as `VITE_AWS_API_URL` in AWS Amplify Hosting (or `.env` locally).

See [the AWS Deployment Guide](../../docs/reference/aws-deployment-guide.md) and [ADR 003](../../docs/decisions/2026-12-14-amazon-bedrock-converse-and-architecture.md) for IAM policy details and live smoke tests.
