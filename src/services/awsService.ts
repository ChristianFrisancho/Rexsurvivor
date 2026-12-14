import {
  sortLeaderboardTopN,
  validateScoreSubmission,
} from '../domain/leaderboardValidation';
import {
  CoachApiResponseSchema,
  LeaderboardApiResponseSchema,
  RecipeApiResponseSchema,
} from '../domain/schemas';
import type {
  BedrockCoachResponse,
  BedrockRecipeResponse,
  GameEndPayload,
  LeaderboardResponse,
  ScoreEntry,
  ScoreSubmission,
} from '../types/gameTypes';

const STORAGE_KEY = 'rexsurvivor_leaderboard_v1';

const SEED_ENTRIES: ScoreEntry[] = [
  {
    id: 'seed-1',
    teamName: 'REX-SQUAD',
    timeRemaining: 118.5,
    tacosDelivered: 6,
    mode: '2P',
    createdAt: '2026-12-01T12:00:00Z',
  },
  {
    id: 'seed-2',
    teamName: 'TACO-BOTS',
    timeRemaining: 96.0,
    tacosDelivered: 5,
    mode: '1P',
    createdAt: '2026-12-01T12:05:00Z',
  },
  {
    id: 'seed-3',
    teamName: 'PYRO-CHEF',
    timeRemaining: 84.2,
    tacosDelivered: 6,
    mode: '1P',
    createdAt: '2026-12-01T12:10:00Z',
  },
  {
    id: 'seed-4',
    teamName: 'TRICERA-X',
    timeRemaining: 67.4,
    tacosDelivered: 7,
    mode: '2P',
    createdAt: '2026-12-01T12:15:00Z',
  },
  {
    id: 'seed-5',
    teamName: 'VELOCI-99',
    timeRemaining: 42.1,
    tacosDelivered: 6,
    mode: '1P',
    createdAt: '2026-12-01T12:20:00Z',
  },
];

const FALLBACK_RECIPES: ReadonlyArray<{ recipeName: string; tagline: string }> = [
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
];

function getApiBaseUrl(overrideUrl?: string): string {
  const envUrl =
    overrideUrl ??
    ((import.meta as unknown as { env?: Record<string, string | undefined> }).env
      ?.VITE_AWS_API_URL ??
      '');
  return envUrl.trim().replace(/\/+$/, '');
}

function readLocalEntries(storage?: Storage): ScoreEntry[] {
  const target =
    storage ?? (typeof localStorage !== 'undefined' ? localStorage : undefined);
  if (!target) {
    return [...SEED_ENTRIES];
  }
  try {
    const raw = target.getItem(STORAGE_KEY);
    if (!raw) {
      target.setItem(STORAGE_KEY, JSON.stringify(SEED_ENTRIES));
      return [...SEED_ENTRIES];
    }
    const parsed = JSON.parse(raw);
    const valid = LeaderboardApiResponseSchema.shape.entries.safeParse(parsed);
    if (!valid.success || valid.data.length === 0) {
      return [...SEED_ENTRIES];
    }
    return valid.data;
  } catch {
    return [...SEED_ENTRIES];
  }
}

function writeLocalEntries(entries: ScoreEntry[], storage?: Storage): void {
  const target =
    storage ?? (typeof localStorage !== 'undefined' ? localStorage : undefined);
  if (!target) return;
  try {
    target.setItem(STORAGE_KEY, JSON.stringify(entries));
  } catch {
    // Ignore storage quota errors
  }
}

async function fetchWithTimeout(
  url: string,
  init?: RequestInit,
  timeoutMs = 8000,
): Promise<Response> {
  const controller = new AbortController();
  const id = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(id);
  }
}

export interface AwsServiceOptions {
  apiBaseUrl?: string;
  storage?: Storage;
}

export async function fetchLeaderboard(
  options?: AwsServiceOptions,
): Promise<LeaderboardResponse> {
  const apiUrl = getApiBaseUrl(options?.apiBaseUrl);
  if (apiUrl) {
    try {
      const res = await fetchWithTimeout(`${apiUrl}/leaderboard`);
      if (res.ok) {
        const json = await res.json();
        const parsed = LeaderboardApiResponseSchema.safeParse(json);
        if (parsed.success) {
          return {
            entries: sortLeaderboardTopN(parsed.data.entries, 5),
            source: 'aws',
          };
        }
      }
    } catch {
      // Fall back seamlessly to local leaderboard
    }
  }

  return {
    entries: sortLeaderboardTopN(readLocalEntries(options?.storage), 5),
    source: 'local',
  };
}

export async function submitScore(
  submission: ScoreSubmission,
  options?: AwsServiceOptions,
): Promise<LeaderboardResponse> {
  const checked = validateScoreSubmission(submission);
  if (!checked.valid) {
    throw new Error(checked.error);
  }

  const newEntry: ScoreEntry = {
    id: `score-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    ...checked.data,
    createdAt: new Date().toISOString(),
  };

  const updatedLocal = sortLeaderboardTopN(
    [...readLocalEntries(options?.storage), newEntry],
    20,
  );
  writeLocalEntries(updatedLocal, options?.storage);

  const apiUrl = getApiBaseUrl(options?.apiBaseUrl);
  if (apiUrl) {
    try {
      const res = await fetchWithTimeout(`${apiUrl}/scores`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(checked.data),
      });
      if (res.ok) {
        return fetchLeaderboard(options);
      }
    } catch {
      // Fall back to local entries
    }
  }

  return {
    entries: sortLeaderboardTopN(updatedLocal, 5),
    source: 'local',
  };
}

export async function fetchPrehistoricRecipe(
  options?: AwsServiceOptions,
): Promise<BedrockRecipeResponse> {
  const apiUrl = getApiBaseUrl(options?.apiBaseUrl);
  if (apiUrl) {
    try {
      const res = await fetchWithTimeout(`${apiUrl}/recipe`, undefined, 8000);
      if (res.ok) {
        const json = await res.json();
        const parsed = RecipeApiResponseSchema.safeParse(json);
        if (parsed.success) {
          return {
            recipeName: parsed.data.recipeName,
            tagline:
              parsed.data.tagline ??
              'Especial prehistórico servido desde AWS API Gateway + Lambda.',
            source: parsed.data.source ?? 'bedrock',
            modelId: parsed.data.modelId,
          };
        }
      }
    } catch {
      // Fall back to deterministic local prehistoric recipe
    }
  }

  const idx = Math.floor(Math.random() * FALLBACK_RECIPES.length);
  const picked = FALLBACK_RECIPES[idx];
  return {
    recipeName: picked.recipeName,
    tagline: picked.tagline,
    source: 'local',
  };
}

export async function fetchPrehistoricRecipeName(
  options?: AwsServiceOptions,
): Promise<string> {
  const recipe = await fetchPrehistoricRecipe(options);
  return recipe.recipeName;
}

function buildLocalTeamCoach(payload: GameEndPayload): BedrockCoachResponse {
  if (payload.victory) {
    const streak = payload.maxComboStreak ?? 0;
    if (streak >= 3) {
      return {
        focusSkill: 'Sincronización Bajo Presión',
        feedback: `Gran trabajo en equipo (${payload.mode}): sostener una racha x${streak} y entregar ${payload.tacosDelivered} tacos demuestra comunicación fluida y roles claros frente al reloj.`,
        source: 'local',
      };
    }
    return {
      focusSkill: 'División de Roles',
      feedback: `Victoria sólida con ${payload.timeRemaining.toFixed(1)}s restantes y ${payload.tacosDelivered} tacos entregados. Sigan delegando la cosecha al Dinobot o compañero mientras otro arma pedidos especiales.`,
      source: 'local',
    };
  }

  return {
    focusSkill: 'Gestión de Crisis',
    feedback: `El láser llegó al ${Math.round(payload.laserCharge)}% con ${payload.tacosDelivered} tacos entregados. Prioricen apagar incendios y pasar el sombrero en los últimos 45s para sostener la producción.`,
    source: 'local',
  };
}

export async function fetchBedrockMatchCoach(
  payload: GameEndPayload,
  options?: AwsServiceOptions,
): Promise<BedrockCoachResponse> {
  const apiUrl = getApiBaseUrl(options?.apiBaseUrl);
  if (apiUrl) {
    try {
      const res = await fetchWithTimeout(
        `${apiUrl}/coach`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            victory: payload.victory,
            mode: payload.mode,
            difficulty: payload.difficulty ?? 'NORMAL',
            timeRemaining: payload.timeRemaining,
            tacosDelivered: payload.tacosDelivered,
            maxComboStreak: payload.maxComboStreak ?? 0,
            worldsConquered: payload.worldsConquered ?? 0,
            relicsCollected: payload.relicsCollected ?? 0,
            laserCharge: payload.laserCharge,
          }),
        },
        9000,
      );
      if (res.ok) {
        const json = await res.json();
        const parsed = CoachApiResponseSchema.safeParse(json);
        if (parsed.success) {
          return {
            feedback: parsed.data.feedback,
            focusSkill: parsed.data.focusSkill ?? 'Coordinación en Equipo',
            source: parsed.data.source ?? 'bedrock',
            modelId: parsed.data.modelId,
          };
        }
      }
    } catch {
      // Fall back to local telemetry-aware coaching
    }
  }

  return buildLocalTeamCoach(payload);
}
