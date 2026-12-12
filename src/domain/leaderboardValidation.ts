import { GAME_CONFIG } from '../config/gameConfig';
import type { GameMode, ScoreEntry, ScoreSubmission } from '../types/gameTypes';

export function sanitizeTeamName(raw: string): string {
  return raw
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9 _-]/g, '')
    .replace(/\s+/g, ' ');
}

export type ValidationResult =
  | { valid: true; data: ScoreSubmission }
  | { valid: false; error: string };

export function validateScoreSubmission(input: {
  teamName?: unknown;
  timeRemaining?: unknown;
  tacosDelivered?: unknown;
  mode?: unknown;
}): ValidationResult {
  if (typeof input.teamName !== 'string') {
    return { valid: false, error: 'Nombre de equipo inválido.' };
  }
  const teamName = sanitizeTeamName(input.teamName);
  if (teamName.length < 3 || teamName.length > 10) {
    return {
      valid: false,
      error: 'El nombre debe tener entre 3 y 10 caracteres.',
    };
  }

  const timeRemaining = Number(input.timeRemaining);
  if (
    !Number.isFinite(timeRemaining) ||
    timeRemaining < 0 ||
    timeRemaining > GAME_CONFIG.timers.meteorSeconds
  ) {
    return { valid: false, error: 'Tiempo restante fuera de rango.' };
  }

  const tacosDelivered = Number(input.tacosDelivered);
  if (!Number.isFinite(tacosDelivered) || tacosDelivered < 0) {
    return { valid: false, error: 'Cantidad de tacos inválida.' };
  }

  const mode = input.mode as GameMode;
  if (mode !== '1P' && mode !== '2P') {
    return { valid: false, error: 'Modo de juego inválido.' };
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
