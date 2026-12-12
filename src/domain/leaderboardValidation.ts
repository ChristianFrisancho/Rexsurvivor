import { sanitizeTeamName, ScoreSubmissionSchema } from './schemas';
import type { ScoreEntry, ScoreSubmission } from '../types/gameTypes';

export { sanitizeTeamName };

export type ValidationResult =
  | { valid: true; data: ScoreSubmission }
  | { valid: false; error: string };

export function validateScoreSubmission(input: {
  teamName?: unknown;
  timeRemaining?: unknown;
  tacosDelivered?: unknown;
  mode?: unknown;
}): ValidationResult {
  const parsed = ScoreSubmissionSchema.safeParse(input);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0];
    return {
      valid: false,
      error: firstIssue?.message ?? 'Datos de puntaje inválidos.',
    };
  }
  return {
    valid: true,
    data: parsed.data,
  };
}

export function sortLeaderboardTopN(
  entries: ScoreEntry[],
  limit = 5,
): ScoreEntry[] {
  return [...entries]
    .sort((a, b) => {
      if (b.timeRemaining !== a.timeRemaining) {
        return b.timeRemaining - a.timeRemaining;
      }
      return b.tacosDelivered - a.tacosDelivered;
    })
    .slice(0, limit);
}
