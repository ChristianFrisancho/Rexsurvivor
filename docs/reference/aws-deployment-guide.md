# AWS Deployment Guide

RexSurvivor 3D deploys end-to-end as a 100% serverless AWS application while retaining seamless offline/local fallback via `localStorage` and local AI coaching heuristics when `VITE_AWS_API_URL` is unset.

## Architecture Overview

| Component | AWS Service | Responsibility |
| --- | --- | --- |
| **Web Hosting & Edge** | **AWS Amplify + Amazon CloudFront** | Builds Vite `dist/` bundle via [`amplify.yml`](../../amplify.yml) and serves HTTPS globally. |
| **REST API** | **Amazon API Gateway (HTTP API)** | Exposes CORS-enabled `GET /recipe`, `POST /coach`, `POST /scores`, and `GET /leaderboard`. |
| **Serverless Compute** | **AWS Lambda (Node.js 22)** | Runs [`ScoresFunction`](../../infra/aws/lambdas/scores/index.mjs) with payload validation, DynamoDB queries, and Bedrock Converse SDK calls. |
| **Database** | **Amazon DynamoDB** | `RexSurvivorScores` table (`PAY_PER_REQUEST`, `LeaderboardIndex` GSI sorted descending by remaining time). |
| **Generative AI** | **Amazon Bedrock (`amazon.nova-micro-v1:0`)** | Generates live Spanish prehistoric recipes (`GET /recipe`) and post-match team-building debriefs (`POST /coach`). |
| **Observability & IaC** | **AWS SAM + CloudWatch** | Declarative stack deployment ([`template.yaml`](../../infra/aws/template.yaml)), least-privilege IAM, and invocation logs. |

## Step 1: Deploy or Update Backend via AWS SAM

1. Install AWS CLI v2 and AWS SAM CLI (`sam --version`).
2. From `infra/aws/`:
   ```bash
   sam build
   ```
3. **First-time deploy:**
   ```bash
   sam deploy --guided
   ```
   Defaults now set `EnableBedrock=true` and `BedrockModelId=amazon.nova-micro-v1:0`.
4. **Updating an existing stack** (switches live stack from `fallback` to active **Amazon Bedrock** and deploys `POST /coach`):
   ```bash
   sam deploy --parameter-overrides EnableBedrock=true BedrockModelId=amazon.nova-micro-v1:0
   ```
5. Record the `ApiBaseUrl` stack output (e.g., `https://la6f4ninha.execute-api.us-east-1.amazonaws.com`).

## Step 2: Verify Live Endpoints

Using PowerShell:

```powershell
Invoke-RestMethod "https://<your-api-id>.execute-api.us-east-1.amazonaws.com/recipe"
Invoke-RestMethod "https://<your-api-id>.execute-api.us-east-1.amazonaws.com/leaderboard"
Invoke-RestMethod -Method Post -ContentType "application/json" `
  -Body '{"victory":true,"mode":"2P","difficulty":"NORMAL","timeRemaining":82.5,"tacosDelivered":6,"maxComboStreak":4,"laserCharge":100}' `
  "https://<your-api-id>.execute-api.us-east-1.amazonaws.com/coach"
```

Using `curl`:

```bash
curl -sS "https://<your-api-id>.execute-api.us-east-1.amazonaws.com/recipe"
curl -sS -X POST "https://<your-api-id>.execute-api.us-east-1.amazonaws.com/coach" \
  -H "Content-Type: application/json" \
  -d '{"victory":true,"mode":"2P","difficulty":"NORMAL","timeRemaining":82.5,"tacosDelivered":6,"maxComboStreak":4,"laserCharge":100}'
```

Look for `"source": "bedrock"` in both JSON responses.

## Step 3: Deploy Frontend via AWS Amplify Hosting

1. Connect the public `ChristianFrisancho/Rexsurvivor` GitHub repository in **AWS Amplify Hosting**.
2. Amplify automatically detects [`amplify.yml`](../../amplify.yml) (`npm ci` -> `npm run build` -> `dist/`).
3. Under **Environment variables**, set:
   - `VITE_AWS_API_URL` = `<your ApiBaseUrl>`
4. Push to `main` to trigger automatic HTTPS deployment (live URL: `https://rexsurvivor.amplify.app/`).

## Local Development Without AWS

Leaving `VITE_AWS_API_URL` unset (or empty in `.env`) keeps every feature playable locally using a seeded Top 5 `localStorage` leaderboard (`💾 LOCAL`) and telemetry-aware local recipes/coaching heuristics.
