# AWS Deployment Guide

RexSurvivor is structured for zero-friction serverless deployment on AWS while working completely offline/locally with automatic `localStorage` fallback.

## Architecture Overview

| Component | AWS Service | Responsibility |
| --- | --- | --- |
| Web Hosting | AWS Amplify | Builds Vite bundle from GitHub (`amplify.yml`) and serves `dist/` over HTTPS. |
| REST API | Amazon API Gateway (HTTP API) | Exposes `POST /scores`, `GET /leaderboard`, and `GET /recipe` with CORS. |
| Serverless Compute | AWS Lambda (Node.js 22) | Validates score payloads, queries DynamoDB, and optionally calls Bedrock. |
| Database | Amazon DynamoDB | `RexSurvivorScores` table (`PAY_PER_REQUEST`, `LeaderboardIndex` GSI). |
| Bonus AI (Optional) | Amazon Bedrock | Generates creative Spanish prehistoric taco names via `GET /recipe`. |

## Step 1: Deploy Backend via AWS SAM

1. Install AWS CLI and AWS SAM CLI (`sam --version`).
2. From `infra/aws/`:
   ```bash
   sam build
   sam deploy --guided
   ```
3. To enable Amazon Bedrock taco names, pass `--parameter-overrides EnableBedrock=true` (ensure model access is enabled in your target AWS region).
4. Record the `ApiBaseUrl` CloudFormation output (e.g., `https://abc123.execute-api.us-east-1.amazonaws.com`).

## Step 2: Deploy Frontend via AWS Amplify

1. Connect the `ChristianFrisancho/Rexsurvivor` GitHub repository in **AWS Amplify Hosting**.
2. Amplify automatically detects [`amplify.yml`](../../amplify.yml) (`npm ci` -> `npm run build` -> artifact `dist/`).
3. In Amplify **Environment variables**, add:
   - `VITE_AWS_API_URL` = `<your ApiBaseUrl>`
4. Trigger a build and launch the Amplify HTTPS URL.

## Local Development Without AWS

Leaving `VITE_AWS_API_URL` unset (or empty in `.env`) keeps the game 100% playable locally with a seeded Top 5 leaderboard stored in `localStorage` and curated prehistoric taco names.
