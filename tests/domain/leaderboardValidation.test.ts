import { describe, expect, it } from 'vitest';
import {
  sanitizeTeamName,
  sortLeaderboardTopN,
  validateScoreSubmission,
} from '../../src/domain/leaderboardValidation';
import type { ScoreEntry } from '../../src/types/gameTypes';

describe('leaderboardValidation', () => {
  it('sanitizes and validates team names between 3 and 10 chars', () => {
    expect(sanitizeTeamName('  rex$team! ')).toBe('REXTEAM');

    const tooShort = validateScoreSubmission({
      teamName: 'AB',
      timeRemaining: 100,
      tacosDelivered: 6,
      mode: '1P',
    });
    expect(tooShort.valid).toBe(false);

    const tooLong = validateScoreSubmission({
      teamName: 'SUPERDINOSAUR',
      timeRemaining: 100,
      tacosDelivered: 6,
      mode: '1P',
    });
    expect(tooLong.valid).toBe(false);

    const valid = validateScoreSubmission({
      teamName: 'rex-squad',
      timeRemaining: 124.34,
      tacosDelivered: 7,
      mode: '2P',
    });
    expect(valid).toEqual({
      valid: true,
      data: {
        teamName: 'REX-SQUAD',
        timeRemaining: 124.3,
        tacosDelivered: 7,
        mode: '2P',
      },
    });
  });

  it('sorts leaderboard descending by timeRemaining then tacosDelivered and caps to top 5', () => {
    const entries: ScoreEntry[] = [
      { id: '1', teamName: 'A1', timeRemaining: 40, tacosDelivered: 8, mode: '1P', createdAt: '' },
      { id: '2', teamName: 'B2', timeRemaining: 110, tacosDelivered: 5, mode: '2P', createdAt: '' },
      { id: '3', teamName: 'C3', timeRemaining: 110, tacosDelivered: 9, mode: '1P', createdAt: '' },
      { id: '4', teamName: 'D4', timeRemaining: 95, tacosDelivered: 7, mode: '1P', createdAt: '' },
      { id: '5', teamName: 'E5', timeRemaining: 60, tacosDelivered: 6, mode: '2P', createdAt: '' },
      { id: '6', teamName: 'F6', timeRemaining: 20, tacosDelivered: 5, mode: '1P', createdAt: '' },
    ];

    const top5 = sortLeaderboardTopN(entries, 5);
    expect(top5).toHaveLength(5);
    expect(top5.map((e) => e.teamName)).toEqual(['C3', 'B2', 'D4', 'E5', 'A1']);
  });
});
