import { describe, expect, it, vi } from 'vitest';
import { createHandler } from '../../infra/aws/lambdas/scores/index.mjs';

describe('scores Lambda handler', () => {
  it('handles CORS preflight OPTIONS requests', async () => {
    const fn = createHandler();
    const res = await fn({ requestContext: { http: { method: 'OPTIONS' } }, rawPath: '/scores' });
    expect(res.statusCode).toBe(204);
    expect(res.headers['Access-Control-Allow-Origin']).toBe('*');
  });

  it('validates and persists POST /scores to DynamoDB', async () => {
    const putMock = vi.fn().mockResolvedValue({});
    const fn = createHandler({
      tableName: 'TestTable',
      docClient: { put: putMock, query: vi.fn() },
    });

    const bad = await fn({
      requestContext: { http: { method: 'POST' } },
      rawPath: '/scores',
      body: JSON.stringify({ teamName: 'X', timeRemaining: 100, tacosDelivered: 5, mode: '1P' }),
    });
    expect(bad.statusCode).toBe(400);
    expect(putMock).not.toHaveBeenCalled();

    const good = await fn({
      requestContext: { http: { method: 'POST' } },
      rawPath: '/scores',
      body: JSON.stringify({
        teamName: 'rex-team',
        timeRemaining: 142.38,
        tacosDelivered: 7,
        mode: '2P',
      }),
    });
    expect(good.statusCode).toBe(201);
    expect(putMock).toHaveBeenCalledWith({
      TableName: 'TestTable',
      Item: expect.objectContaining({
        board: 'GLOBAL',
        teamName: 'REX-TEAM',
        timeRemaining: 142.4,
        tacosDelivered: 7,
        mode: '2P',
      }),
    });
  });

  it('queries Top 5 scores from LeaderboardIndex on GET /leaderboard', async () => {
    const queryMock = vi.fn().mockResolvedValue({
      Items: [{ id: '1', teamName: 'REX-SQUAD', timeRemaining: 120, tacosDelivered: 6, mode: '1P' }],
    });
    const fn = createHandler({
      tableName: 'TestTable',
      docClient: { put: vi.fn(), query: queryMock },
    });

    const res = await fn({
      requestContext: { http: { method: 'GET' } },
      rawPath: '/leaderboard',
    });
    expect(res.statusCode).toBe(200);
    expect(queryMock).toHaveBeenCalledWith(
      expect.objectContaining({
        TableName: 'TestTable',
        IndexName: 'LeaderboardIndex',
        ScanIndexForward: false,
        Limit: 5,
      }),
    );
    const body = JSON.parse(res.body);
    expect(body.entries).toHaveLength(1);
  });

  it('returns Bedrock recipe via Converse API when enabled and falls back cleanly otherwise', async () => {
    const fnOff = createHandler({ enableBedrock: false });
    const resOff = await fnOff({
      requestContext: { http: { method: 'GET' } },
      rawPath: '/recipe',
    });
    expect(resOff.statusCode).toBe(200);
    const bodyOff = JSON.parse(resOff.body);
    expect(bodyOff.source).toBe('fallback');
    expect(bodyOff.recipeName.length).toBeGreaterThan(5);
    expect(bodyOff.tagline.length).toBeGreaterThan(5);

    const converseMock = vi.fn().mockResolvedValue({
      output: {
        message: {
          content: [
            {
              text: JSON.stringify({
                recipeName: 'Taco Magma de Triceratops',
                tagline: 'Cocido sobre lava activa con chile dorado jurásico.',
              }),
            },
          ],
        },
      },
    });
    const fnOn = createHandler({
      enableBedrock: true,
      bedrockModelId: 'amazon.nova-micro-v1:0',
      bedrockClient: { converse: converseMock },
    });
    const resOn = await fnOn({
      requestContext: { http: { method: 'GET' } },
      rawPath: '/recipe',
    });
    expect(resOn.statusCode).toBe(200);
    expect(converseMock).toHaveBeenCalledTimes(1);
    expect(JSON.parse(resOn.body)).toEqual({
      recipeName: 'Taco Magma de Triceratops',
      tagline: 'Cocido sobre lava activa con chile dorado jurásico.',
      source: 'bedrock',
      modelId: 'amazon.nova-micro-v1:0',
    });

    const legacyInvokeMock = vi.fn().mockResolvedValue({
      body: Buffer.from(
        JSON.stringify({ content: [{ text: 'Taco Legacy Estelar' }] }),
      ),
    });
    const fnLegacy = createHandler({
      enableBedrock: true,
      bedrockClient: { invokeModel: legacyInvokeMock },
    });
    const resLegacy = await fnLegacy({
      requestContext: { http: { method: 'GET' } },
      rawPath: '/recipe',
    });
    expect(resLegacy.statusCode).toBe(200);
    expect(JSON.parse(resLegacy.body).recipeName).toBe('Taco Legacy Estelar');
    expect(JSON.parse(resLegacy.body).source).toBe('bedrock');
  });

  it('validates POST /coach telemetry and returns Bedrock team-building coaching', async () => {
    const fnOff = createHandler({ enableBedrock: false });
    const bad = await fnOff({
      requestContext: { http: { method: 'POST' } },
      rawPath: '/coach',
      body: JSON.stringify({ mode: '1P' }),
    });
    expect(bad.statusCode).toBe(400);

    const fallbackRes = await fnOff({
      requestContext: { http: { method: 'POST' } },
      rawPath: '/coach',
      body: JSON.stringify({
        victory: true,
        mode: '2P',
        difficulty: 'VOLCANIC',
        timeRemaining: 75.4,
        tacosDelivered: 6,
        maxComboStreak: 4,
        laserCharge: 100,
      }),
    });
    expect(fallbackRes.statusCode).toBe(200);
    const fallbackJson = JSON.parse(fallbackRes.body);
    expect(fallbackJson.source).toBe('fallback');
    expect(fallbackJson.focusSkill.length).toBeGreaterThan(3);
    expect(fallbackJson.feedback).toContain('x4');

    const converseMock = vi.fn().mockResolvedValue({
      output: {
        message: {
          content: [
            {
              text: '```json\n{"focusSkill":"Liderazgo Compartido","feedback":"Excelente relevo del sombrero entre la cocina y los portales."}\n```',
            },
          ],
        },
      },
    });
    const fnOn = createHandler({
      enableBedrock: true,
      bedrockModelId: 'amazon.nova-micro-v1:0',
      bedrockClient: { converse: converseMock },
    });
    const liveRes = await fnOn({
      requestContext: { http: { method: 'POST' } },
      rawPath: '/coach',
      body: JSON.stringify({
        victory: false,
        mode: '1P',
        difficulty: 'EXTINCTION',
        timeRemaining: 0,
        tacosDelivered: 4,
        maxComboStreak: 2,
        worldsConquered: 1,
        relicsCollected: 3,
        laserCharge: 80,
      }),
    });
    expect(liveRes.statusCode).toBe(200);
    expect(JSON.parse(liveRes.body)).toEqual({
      focusSkill: 'Liderazgo Compartido',
      feedback: 'Excelente relevo del sombrero entre la cocina y los portales.',
      source: 'bedrock',
      modelId: 'amazon.nova-micro-v1:0',
    });
  });
});
