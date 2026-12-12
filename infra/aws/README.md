# RexSurvivor AWS Serverless Backend

AWS SAM template and Node.js 22 Lambda providing the live hackathon leaderboard and optional Amazon Bedrock prehistoric taco name generator.

## Resources Defined in [`template.yaml`](./template.yaml)

- **DynamoDB Table (`RexSurvivorScores`):** Stores global score entries (`id`, `timeRemaining`) with a `LeaderboardIndex` GSI (`board`, `timeRemaining`) for fast descending Top 5 queries.
- **HTTP API (`RexSurvivorApi`):** Exposes CORS-enabled `POST /scores`, `GET /leaderboard`, and `GET /recipe`.
- **Lambda (`ScoresFunction`):** Validates payloads (`lambdas/scores/index.mjs`), writes/queries DynamoDB, and optionally calls Amazon Bedrock when `EnableBedrock=true`.

## Deploy with AWS SAM

```bash
cd infra/aws
sam build
sam deploy --guided
```

After deployment finishes, copy the `ApiBaseUrl` stack output and set it as `VITE_AWS_API_URL` in AWS Amplify (or `.env` for local testing).

See [the full AWS Deployment Guide](../../docs/reference/aws-deployment-guide.md) for Amplify wiring and Bedrock configuration.
