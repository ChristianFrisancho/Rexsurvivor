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

  it('returns Bedrock recipe when enabled and falls back cleanly otherwise', async () => {
    const fnOff = createHandler({ enableBedrock: false });
    const resOff = await fnOff({
      requestContext: { http: { method: 'GET' } },
      rawPath: '/recipe',
    });
    expect(resOff.statusCode).toBe(200);
    expect(JSON.parse(resOff.body).source).toBe('fallback');

    const invokeMock = vi.fn().mockResolvedValue({
      body: Buffer.from(
        JSON.stringify({ content: [{ text: 'Taco Magma de Triceratops' }] }),
      ),
    });
    const fnOn = createHandler({
      enableBedrock: true,
      bedrockClient: { invokeModel: invokeMock },
    });
    const resOn = await fnOn({
      requestContext: { http: { method: 'GET' } },
      rawPath: '/recipe',
    });
    expect(resOn.statusCode).toBe(200);
    expect(JSON.parse(resOn.body)).toEqual({
      recipeName: 'Taco Magma de Triceratops',
      source: 'bedrock',
    });
  });
});
