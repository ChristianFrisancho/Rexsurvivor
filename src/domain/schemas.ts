import { z } from 'zod';
import { GAME_CONFIG } from '../config/gameConfig';

export const GameModeSchema = z.enum(['1P', '2P']);

export function sanitizeTeamName(raw: string): string {
  return raw
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9 _-]/g, '')
    .replace(/\s+/g, ' ');
}

export const ScoreSubmissionSchema = z.object({
  teamName: z
    .string()
    .transform((val) => sanitizeTeamName(val))
    .refine((val) => val.length >= 3 && val.length <= 10, {
      message: 'El nombre debe tener entre 3 y 10 caracteres.',
    }),
  timeRemaining: z.coerce
    .number()
    .finite()
    .min(0, 'Tiempo restante fuera de rango.')
    .max(GAME_CONFIG.timers.meteorSeconds, 'Tiempo restante fuera de rango.')
    .transform((val) => Math.round(val * 10) / 10),
  tacosDelivered: z.coerce
    .number()
    .finite()
    .min(0, 'Cantidad de tacos inválida.')
    .transform((val) => Math.floor(val)),
  mode: GameModeSchema,
});

export const ScoreEntrySchema = ScoreSubmissionSchema.extend({
  id: z.string().min(1),
  createdAt: z.string().default(() => new Date().toISOString()),
});

export const LeaderboardApiResponseSchema = z.object({
  entries: z.array(ScoreEntrySchema),
});

export const RecipeApiResponseSchema = z.object({
  recipeName: z.string().trim().min(1),
  tagline: z.string().trim().optional(),
  source: z.enum(['bedrock', 'fallback']).optional(),
  modelId: z.string().trim().optional(),
});

export const CoachApiResponseSchema = z.object({
  feedback: z.string().trim().min(1),
  focusSkill: z.string().trim().optional(),
  source: z.enum(['bedrock', 'fallback']).optional(),
  modelId: z.string().trim().optional(),
});
