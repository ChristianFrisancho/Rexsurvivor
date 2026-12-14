import { describe, expect, it, vi } from 'vitest';
import {
  fetchBedrockMatchCoach,
  fetchLeaderboard,
  fetchPrehistoricRecipe,
  fetchPrehistoricRecipeName,
  submitScore,
} from '../../src/services/awsService';

function createMemoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear: () => map.clear(),
    getItem: (k: string) => map.get(k) ?? null,
    key: (i: number) => Array.from(map.keys())[i] ?? null,
    removeItem: (k: string) => {
      map.delete(k);
    },
    setItem: (k: string, v: string) => {
      map.set(k, v);
    },
  };
}

describe('awsService', () => {
  it('returns seeded local Top 5 when VITE_AWS_API_URL is unset', async () => {
    const storage = createMemoryStorage();
    const board = await fetchLeaderboard({ apiBaseUrl: '', storage });
    expect(board.source).toBe('local');
    expect(board.entries).toHaveLength(5);
    expect(board.entries[0].teamName).toBe('REX-SQUAD');
  });

  it('persists valid local score and ranks it in Top 5', async () => {
    const storage = createMemoryStorage();
    const res = await submitScore(
      {
        teamName: 'mega-rex',
        timeRemaining: 210.4,
        tacosDelivered: 8,
        mode: '1P',
      },
      { apiBaseUrl: '', storage },
    );

    expect(res.source).toBe('local');
    expect(res.entries[0].teamName).toBe('MEGA-REX');
    expect(res.entries[0].timeRemaining).toBe(210.4);
  });

  it('uses remote AWS API when configured and reachable', async () => {
    const storage = createMemoryStorage();
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        entries: [
          {
            id: 'aws-1',
            teamName: 'CLOUD-DINO',
            timeRemaining: 195,
            tacosDelivered: 7,
            mode: '2P',
            createdAt: '2026-12-12T00:00:00Z',
          },
        ],
      }),
    });
    vi.stubGlobal('fetch', fetchMock);

    const res = await fetchLeaderboard({
      apiBaseUrl: 'https://example.execute-api.us-east-1.amazonaws.com/',
      storage,
    });
    expect(fetchMock).toHaveBeenCalledWith(
      'https://example.execute-api.us-east-1.amazonaws.com/leaderboard',
      expect.any(Object),
    );
    expect(res.source).toBe('aws');
    expect(res.entries[0].teamName).toBe('CLOUD-DINO');

    vi.unstubAllGlobals();
  });

  it('returns prehistoric recipes and team coach locally when API URL is unset', async () => {
    const name = await fetchPrehistoricRecipeName({ apiBaseUrl: '' });
    expect(name.length).toBeGreaterThan(5);

    const recipe = await fetchPrehistoricRecipe({ apiBaseUrl: '' });
    expect(recipe.source).toBe('local');
    expect(recipe.tagline.length).toBeGreaterThan(10);

    const coach = await fetchBedrockMatchCoach(
      {
        victory: true,
        timeRemaining: 95.5,
        tacosDelivered: 6,
        mode: '2P',
        maxComboStreak: 4,
        laserCharge: 100,
      },
      { apiBaseUrl: '' },
    );
    expect(coach.source).toBe('local');
    expect(coach.focusSkill.length).toBeGreaterThan(3);
    expect(coach.feedback).toContain('x4');
  });

  it('parses remote Bedrock /recipe and /coach responses cleanly', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          recipeName: 'Taco Nova Estelar',
          tagline: 'Salsa cósmica de chiles incandescentes.',
          source: 'bedrock',
          modelId: 'amazon.nova-micro-v1:0',
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          focusSkill: 'Coordinación Ágil',
          feedback: 'Excelente comunicación al priorizar pedidos calientes.',
          source: 'bedrock',
          modelId: 'amazon.nova-micro-v1:0',
        }),
      });
    vi.stubGlobal('fetch', fetchMock);

    const recipe = await fetchPrehistoricRecipe({
      apiBaseUrl: 'https://example.execute-api.us-east-1.amazonaws.com',
    });
    expect(recipe).toEqual({
      recipeName: 'Taco Nova Estelar',
      tagline: 'Salsa cósmica de chiles incandescentes.',
      source: 'bedrock',
      modelId: 'amazon.nova-micro-v1:0',
    });

    const coach = await fetchBedrockMatchCoach(
      {
        victory: true,
        timeRemaining: 120,
        tacosDelivered: 7,
        mode: '1P',
        laserCharge: 100,
      },
      { apiBaseUrl: 'https://example.execute-api.us-east-1.amazonaws.com' },
    );
    expect(coach).toEqual({
      focusSkill: 'Coordinación Ágil',
      feedback: 'Excelente comunicación al priorizar pedidos calientes.',
      source: 'bedrock',
      modelId: 'amazon.nova-micro-v1:0',
    });

    vi.unstubAllGlobals();
  });
});
