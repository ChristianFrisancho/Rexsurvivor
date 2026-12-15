# RexSurvivor AWS Serverless & Bedrock Backend

AWS SAM template and Node.js 22 Lambda powering the live hackathon global leaderboard and **Amazon Bedrock** generative AI features (`GET /recipe` and `POST /coach`).

## Resources Defined in [`template.yaml`](./template.yaml)

- **DynamoDB Table (`RexSurvivorScores`):** `PAY_PER_REQUEST` table (`id`, `timeRemaining`) with a `LeaderboardIndex` GSI (`board`, `timeRemaining`) for fast descending Top 5 queries.
- **HTTP API (`RexSurvivorApi`):** Exposes CORS-enabled `POST /scores`, `GET /leaderboard`, `GET /recipe`, and `POST /coach`.
- **Lambda (`ScoresFunction`, Node.js 22, 256 MB, 15s):** Validates payloads ([`lambdas/scores/index.mjs`](./lambdas/scores/index.mjs)), reads/writes DynamoDB, invokes **Amazon Bedrock** (`amazon.nova-micro-v1:0` by default via Converse API with on-demand `/recipe` and post-match `/coach`) under a conditional least-privilege `bedrock:InvokeModel` IAM policy when `EnableBedrock=true` (enabled by default), and streams invocation logs and Bedrock diagnostics to **Amazon CloudWatch**.

See the [AWS architecture diagram (PNG)](../../docs/assets/aws-architecture.png) and [vector PDF](../../docs/assets/aws-architecture.pdf) for the full cloud component topology.

## Deploy or Update with AWS SAM

```bash
cd infra/aws
sam build
sam deploy --parameter-overrides EnableBedrock=true BedrockModelId=amazon.nova-micro-v1:0
```

[`samconfig.toml`](./samconfig.toml) configures `stack_name = "rexsurvivor-backend"` and `region = "us-east-1"` by default. For an initial setup without `samconfig.toml`, run `sam deploy --guided`. Once deployed, set the `ApiBaseUrl` stack output as `VITE_AWS_API_URL` in AWS Amplify Hosting (or `.env` locally).

See [the AWS Deployment Guide](../../docs/reference/aws-deployment-guide.md) and [ADR 003](../../docs/decisions/2026-12-14-amazon-bedrock-converse-and-architecture.md) for IAM policy details and live smoke tests.
