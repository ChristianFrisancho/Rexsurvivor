import crypto from 'node:crypto';

const CORS_HEADERS = {
  'Content-Type': 'application/json',
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

const FALLBACK_RECIPES = [
  {
    recipeName: 'Taco Meteoro al Pastor Jurásico',
    tagline: 'Ahumado en cráter activo con piña fosilizada y salsa brava.',
  },
  {
    recipeName: 'Taco Volcánico de Chile Dorado',
    tagline: 'Doble chile picado y carne sellada al instante por Pyroraptor.',
  },
  {
    recipeName: 'Taco Extinción Súper Picante',
    tagline: 'Recarga térmica extrema para enfriar con el Cubo Glacial S3.',
  },
  {
    recipeName: 'Taco Triásico de Carnitas Flameadas',
    tagline: 'Cocción exprés entre pterodáctilos y placas de presión.',
  },
  {
    recipeName: 'Taco Cretácico de Habanero Brava',
    tagline: 'Especialidad de La Taquería para salvar la Tierra antes del impacto.',
  },
];

const CULINARY_THEMES = [
  'volcánico',
  'glacial',
  'solar',
  'meteórico',
  'cretácico',
  'ahumado',
  'habanero',
  'triásico',
];

const DEFAULT_BEDROCK_MODEL_ID = 'amazon.nova-micro-v1:0';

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

export function validateCoachPayload(body) {
  if (!body || typeof body !== 'object') {
    return { valid: false, error: 'Body must be a JSON object.' };
  }

  if (typeof body.victory !== 'boolean') {
    return { valid: false, error: 'victory must be a boolean.' };
  }

  const mode = body.mode;
  if (mode !== '1P' && mode !== '2P') {
    return { valid: false, error: 'mode must be 1P or 2P.' };
  }

  const difficulty = body.difficulty ?? 'NORMAL';
  if (
    difficulty !== 'NORMAL' &&
    difficulty !== 'VOLCANIC' &&
    difficulty !== 'EXTINCTION'
  ) {
    return { valid: false, error: 'difficulty must be NORMAL, VOLCANIC, or EXTINCTION.' };
  }

  const timeRemaining = Number(body.timeRemaining ?? 0);
  if (!Number.isFinite(timeRemaining) || timeRemaining < 0 || timeRemaining > 240) {
    return { valid: false, error: 'timeRemaining must be between 0 and 240.' };
  }

  const tacosDelivered = Number(body.tacosDelivered);
  if (!Number.isFinite(tacosDelivered) || tacosDelivered < 0) {
    return { valid: false, error: 'tacosDelivered must be >= 0.' };
  }

  const laserCharge = Number(body.laserCharge);
  if (!Number.isFinite(laserCharge) || laserCharge < 0 || laserCharge > 100) {
    return { valid: false, error: 'laserCharge must be between 0 and 100.' };
  }

  const maxComboStreak = Math.max(0, Math.floor(Number(body.maxComboStreak ?? 0) || 0));
  const worldsConquered = Math.max(0, Math.floor(Number(body.worldsConquered ?? 0) || 0));
  const relicsCollected = Math.max(0, Math.floor(Number(body.relicsCollected ?? 0) || 0));

  return {
    valid: true,
    data: {
      victory: body.victory,
      mode,
      difficulty,
      timeRemaining: Math.round(timeRemaining * 10) / 10,
      tacosDelivered: Math.floor(tacosDelivered),
      maxComboStreak,
      worldsConquered,
      relicsCollected,
      laserCharge: Math.round(laserCharge),
    },
  };
}

export function extractJsonObject(rawText) {
  if (typeof rawText !== 'string') return null;
  const cleaned = rawText
    .replace(/```(?:json)?/gi, '')
    .replace(/```/g, '')
    .trim();
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start === -1 || end <= start) return null;
  try {
    const parsed = JSON.parse(cleaned.slice(start, end + 1));
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

function buildFallbackCoach(stats) {
  if (stats.victory) {
    if (stats.maxComboStreak >= 3) {
      return {
        focusSkill: 'Sincronización Bajo Presión',
        feedback: `¡Gran coordinación en modo ${stats.mode}! Sostener una racha x${stats.maxComboStreak} con ${stats.tacosDelivered} tacos demuestra una excelente división de roles y ritmo operativo bajo cuenta regresiva.`,
      };
    }
    return {
      focusSkill: 'División de Roles y Priorización',
      feedback: `Misión cumplida con ${stats.timeRemaining.toFixed(1)}s de margen y ${stats.tacosDelivered} tacos entregados. Para optimizar el tiempo aún más, combinen recolección continua del Dinobot o compañero mientras otro ensambla pedidos prioritarios.`,
    };
  }
  return {
    focusSkill: 'Resiliencia y Comunicación en Crisis',
    feedback: `El láser alcanzó ${stats.laserCharge}% tras entregar ${stats.tacosDelivered} tacos; estuvieron muy cerca de estabilizar la emergencia. Practiquen delegar los focos de incendio y chiles al segundo dinosaurio antes de pasar el sombrero de chef.`,
  };
}

export function createHandler(deps = {}) {
  const tableName = deps.tableName ?? process.env.TABLE_NAME ?? 'RexSurvivorScores';
  const enableBedrock =
    deps.enableBedrock ?? process.env.ENABLE_BEDROCK === 'true';
  const bedrockModelId =
    deps.bedrockModelId ??
    process.env.BEDROCK_MODEL_ID ??
    DEFAULT_BEDROCK_MODEL_ID;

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
          const generated = await invokeBedrockRecipe(
            bedrockClient,
            bedrockModelId,
          );
          if (generated) {
            return jsonResponse(200, {
              ...generated,
              source: 'bedrock',
              modelId: bedrockModelId,
            });
          }
        }

        const fallback =
          FALLBACK_RECIPES[Math.floor(Math.random() * FALLBACK_RECIPES.length)];
        return jsonResponse(200, {
          ...fallback,
          source: 'fallback',
          modelId: bedrockModelId,
        });
      }

      if (method === 'POST' && path.endsWith('/coach')) {
        let parsedBody;
        try {
          parsedBody =
            typeof event.body === 'string'
              ? JSON.parse(event.body)
              : (event.body ?? {});
        } catch {
          return jsonResponse(400, { error: 'Invalid JSON body.' });
        }

        const checked = validateCoachPayload(parsedBody);
        if (!checked.valid) {
          return jsonResponse(400, { error: checked.error });
        }

        if (enableBedrock) {
          const bedrockClient =
            deps.bedrockClient ?? (await getDefaultBedrockClient());
          const coachResult = await invokeBedrockCoach(
            bedrockClient,
            bedrockModelId,
            checked.data,
          );
          if (coachResult) {
            return jsonResponse(200, {
              ...coachResult,
              source: 'bedrock',
              modelId: bedrockModelId,
            });
          }
        }

        const fallbackCoach = buildFallbackCoach(checked.data);
        return jsonResponse(200, {
          ...fallbackCoach,
          source: 'fallback',
          modelId: bedrockModelId,
        });
      }

      return jsonResponse(404, { error: 'Route not found.' });
    } catch (err) {
      return jsonResponse(500, {
        error: err instanceof Error ? err.message : 'Internal server error',
      });
    }
  };
}

async function invokeBedrockText(
  bedrockClient,
  modelId,
  { systemPrompt, userPrompt, maxTokens = 120, temperature = 0.85 },
) {
  try {
    if (typeof bedrockClient?.converse === 'function') {
      const out = await bedrockClient.converse({
        modelId,
        system: [{ text: systemPrompt }],
        messages: [{ role: 'user', content: [{ text: userPrompt }] }],
        inferenceConfig: { maxTokens, temperature },
      });
      const blocks = out?.output?.message?.content;
      if (Array.isArray(blocks)) {
        const joined = blocks
          .map((block) => (typeof block?.text === 'string' ? block.text : ''))
          .join('')
          .trim();
        return joined || null;
      }
      return null;
    }

    if (typeof bedrockClient?.invokeModel === 'function') {
      const payload = JSON.stringify({
        anthropic_version: 'bedrock-2023-05-31',
        max_tokens: maxTokens,
        temperature,
        system: systemPrompt,
        messages: [{ role: 'user', content: userPrompt }],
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
    }

    return null;
  } catch (err) {
    console.error('[Bedrock invoke error]', {
      modelId,
      name: err instanceof Error ? err.name : 'UnknownError',
      message: err instanceof Error ? err.message : String(err),
    });
    return null;
  }
}

async function invokeBedrockRecipe(bedrockClient, modelId) {
  const theme =
    CULINARY_THEMES[Math.floor(Math.random() * CULINARY_THEMES.length)];
  const raw = await invokeBedrockText(bedrockClient, modelId, {
    systemPrompt:
      'Eres el chef prehistórico de La Taquería de RexSurvivor. Responde únicamente con un objeto JSON válido sin texto adicional.',
    userPrompt:
      `Crea una receta especial de taco jurásico con temática "${theme}". Responde SOLO con JSON exacto: {"recipeName":"máximo 6 palabras en español sin comillas","tagline":"descripción breve y divertida de máximo 14 palabras en español"}.`,
    maxTokens: 110,
    temperature: 0.9,
  });

  if (!raw) return null;

  const parsed = extractJsonObject(raw);
  const parsedName =
    typeof parsed?.recipeName === 'string'
      ? parsed.recipeName.replace(/^["']|["']$/g, '').trim()
      : '';
  if (parsedName) {
    const parsedTagline =
      typeof parsed?.tagline === 'string' ? parsed.tagline.trim() : '';
    return {
      recipeName: parsedName,
      tagline:
        parsedTagline ||
        'Especial prehistórico recién horneado para cargar el Láser Gigante.',
    };
  }

  const firstLine = raw
    .split('\n')[0]
    .replace(/^["'{}\s]+|["'{}\s]+$/g, '')
    .trim();
  if (!firstLine) return null;
  return {
    recipeName: firstLine.slice(0, 80),
    tagline: 'Receta generada en vivo por Amazon Bedrock para La Taquería.',
  };
}

async function invokeBedrockCoach(bedrockClient, modelId, stats) {
  const raw = await invokeBedrockText(bedrockClient, modelId, {
    systemPrompt:
      'Eres un coach experto en trabajo en equipo, comunicación bajo presión y capacitación gamificada dentro de RexSurvivor 3D. Responde únicamente con JSON válido.',
    userPrompt:
      `Analiza esta partida de RexSurvivor 3D y da retroalimentación accionable en español con tono dinámico de cocina jurásica:\n` +
      `- Resultado: ${stats.victory ? 'Victoria (meteorito destruido)' : 'Derrota'}\n` +
      `- Modo: ${stats.mode} (${stats.difficulty})\n` +
      `- Tiempo restante: ${stats.timeRemaining}s\n` +
      `- Tacos entregados: ${stats.tacosDelivered}\n` +
      `- Racha máxima de combo: x${stats.maxComboStreak}\n` +
      `- Carga del láser: ${stats.laserCharge}%\n` +
      `- Reinos conquistados: ${stats.worldsConquered} | Reliquias: ${stats.relicsCollected}\n` +
      `Responde SOLO con JSON exacto: {"focusSkill":"habilidad blanda o estratégica clave de 2-4 palabras","feedback":"máximo 2 oraciones claras conectando las cifras reales con división de roles, comunicación o gestión de crisis"}.`,
    maxTokens: 160,
    temperature: 0.6,
  });

  if (!raw) return null;

  const parsed = extractJsonObject(raw);
  const feedback =
    typeof parsed?.feedback === 'string' ? parsed.feedback.trim() : '';
  if (feedback) {
    const focusSkill =
      typeof parsed?.focusSkill === 'string' ? parsed.focusSkill.trim() : '';
    return {
      focusSkill: focusSkill || 'Coordinación Bajo Presión',
      feedback,
    };
  }

  const cleanPlain = raw.replace(/```[\s\S]*?```/g, '').trim();
  if (!cleanPlain) return null;
  return {
    focusSkill: 'Coordinación Bajo Presión',
    feedback: cleanPlain.slice(0, 320),
  };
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
  const { BedrockRuntimeClient, ConverseCommand } = await import(
    '@aws-sdk/client-bedrock-runtime'
  );
  const raw = new BedrockRuntimeClient({});
  cachedBedrockClient = {
    converse: (params) => raw.send(new ConverseCommand(params)),
  };
  return cachedBedrockClient;
}

export const handler = createHandler();
