import crypto from 'node:crypto';

const CORS_HEADERS = {
  'Content-Type': 'application/json',
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

const FALLBACK_RECIPES = [
  'Taco Meteoro al Pastor Jurásico',
  'Taco Volcánico de Chile Dorado',
  'Taco Extinción Súper Picante',
  'Taco Triásico de Carnitas Flameadas',
  'Taco Cretácico de Habanero Brava',
];

function jsonResponse(statusCode, payload) {
  return {
    statusCode,
    headers: CORS_HEADERS,
    body: JSON.stringify(payload),
  };
}

export function sanitizeTeamName(raw) {
  if (typeof raw !== 'string') return '';
  return raw
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9 _-]/g, '')
    .replace(/\s+/g, ' ');
}

export function validatePayload(body) {
  const teamName = sanitizeTeamName(body?.teamName);
  if (teamName.length < 3 || teamName.length > 10) {
    return { valid: false, error: 'teamName must be 3-10 characters.' };
  }

  const timeRemaining = Number(body?.timeRemaining);
  if (!Number.isFinite(timeRemaining) || timeRemaining < 0 || timeRemaining > 240) {
    return { valid: false, error: 'timeRemaining must be between 0 and 240.' };
  }

  const tacosDelivered = Number(body?.tacosDelivered);
  if (!Number.isFinite(tacosDelivered) || tacosDelivered < 0) {
    return { valid: false, error: 'tacosDelivered must be >= 0.' };
  }

  const mode = body?.mode;
  if (mode !== '1P' && mode !== '2P') {
    return { valid: false, error: 'mode must be 1P or 2P.' };
  }

  return {
    valid: true,
    data: {
      teamName,
      timeRemaining: Math.round(timeRemaining * 10) / 10,
      tacosDelivered: Math.floor(tacosDelivered),
      mode,
    },
  };
}

export function createHandler(deps = {}) {
  const tableName = deps.tableName ?? process.env.TABLE_NAME ?? 'RexSurvivorScores';
  const enableBedrock =
    deps.enableBedrock ?? process.env.ENABLE_BEDROCK === 'true';
  const bedrockModelId =
    deps.bedrockModelId ??
    process.env.BEDROCK_MODEL_ID ??
    'anthropic.claude-3-5-haiku-20241022-v1:0';

  return async (event) => {
    const method =
      event?.requestContext?.http?.method ?? event?.httpMethod ?? 'GET';
    const path = event?.rawPath ?? event?.path ?? '/';

    if (method === 'OPTIONS') {
      return { statusCode: 204, headers: CORS_HEADERS, body: '' };
    }

    try {
      if (method === 'POST' && path.endsWith('/scores')) {
        let parsedBody;
        try {
          parsedBody =
            typeof event.body === 'string'
              ? JSON.parse(event.body)
              : (event.body ?? {});
        } catch {
          return jsonResponse(400, { error: 'Invalid JSON body.' });
        }

        const checked = validatePayload(parsedBody);
        if (!checked.valid) {
          return jsonResponse(400, { error: checked.error });
        }

        const item = {
          id: crypto.randomUUID(),
          board: 'GLOBAL',
          ...checked.data,
          createdAt: new Date().toISOString(),
        };

        const docClient = deps.docClient ?? (await getDefaultDocClient());
        await docClient.put({ TableName: tableName, Item: item });
        return jsonResponse(201, { entry: item });
      }

      if (method === 'GET' && path.endsWith('/leaderboard')) {
        const docClient = deps.docClient ?? (await getDefaultDocClient());
        const result = await docClient.query({
          TableName: tableName,
          IndexName: 'LeaderboardIndex',
          KeyConditionExpression: 'board = :board',
          ExpressionAttributeValues: { ':board': 'GLOBAL' },
          ScanIndexForward: false,
          Limit: 5,
        });

        return jsonResponse(200, {
          entries: result?.Items ?? [],
        });
      }

      if (method === 'GET' && path.endsWith('/recipe')) {
        if (enableBedrock) {
          const bedrockClient =
            deps.bedrockClient ?? (await getDefaultBedrockClient());
          const recipeName = await invokeBedrockRecipe(
            bedrockClient,
            bedrockModelId,
          );
          if (recipeName) {
            return jsonResponse(200, { recipeName, source: 'bedrock' });
          }
        }

        const fallback =
          FALLBACK_RECIPES[Math.floor(Math.random() * FALLBACK_RECIPES.length)];
        return jsonResponse(200, { recipeName: fallback, source: 'fallback' });
      }

      return jsonResponse(404, { error: 'Route not found.' });
    } catch (err) {
      return jsonResponse(500, {
        error: err instanceof Error ? err.message : 'Internal server error',
      });
    }
  };
}

async function invokeBedrockRecipe(bedrockClient, modelId) {
  try {
    const prompt =
      'Inventa 1 nombre corto y divertido en español (máximo 6 palabras, sin comillas) para un taco prehistórico picante servido por dinosaurios.';
    const payload = JSON.stringify({
      anthropic_version: 'bedrock-2023-05-31',
      max_tokens: 40,
      messages: [{ role: 'user', content: prompt }],
    });
    const out = await bedrockClient.invokeModel({
      modelId,
      contentType: 'application/json',
      accept: 'application/json',
      body: Buffer.from(payload),
    });
    const decoded = JSON.parse(Buffer.from(out.body).toString('utf8'));
    const text = decoded?.content?.[0]?.text?.trim();
    return text || null;
  } catch {
    return null;
  }
}

let cachedDocClient;
async function getDefaultDocClient() {
  if (cachedDocClient) return cachedDocClient;
  const { DynamoDBClient } = await import('@aws-sdk/client-dynamodb');
  const { DynamoDBDocument } = await import('@aws-sdk/lib-dynamodb');
  cachedDocClient = DynamoDBDocument.from(new DynamoDBClient({}));
  return cachedDocClient;
}

let cachedBedrockClient;
async function getDefaultBedrockClient() {
  if (cachedBedrockClient) return cachedBedrockClient;
  const { BedrockRuntimeClient } = await import(
    '@aws-sdk/client-bedrock-runtime'
  );
  const raw = new BedrockRuntimeClient({});
  cachedBedrockClient = {
    invokeModel: async (params) => {
      const { InvokeModelCommand } = await import(
        '@aws-sdk/client-bedrock-runtime'
      );
      return raw.send(new InvokeModelCommand(params));
    },
  };
  return cachedBedrockClient;
}

export const handler = createHandler();
