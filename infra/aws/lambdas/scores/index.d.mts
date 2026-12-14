export interface LambdaResponse {
  statusCode: number;
  headers: Record<string, string>;
  body: string;
}

export interface LambdaDependencies {
  tableName?: string;
  enableBedrock?: boolean;
  bedrockModelId?: string;
  docClient?: {
    put: (params: unknown) => Promise<unknown>;
    query: (params: unknown) => Promise<{ Items?: unknown[] }>;
  };
  bedrockClient?: {
    converse?: (params: unknown) => Promise<{
      output?: { message?: { content?: Array<{ text?: string }> } };
    }>;
    invokeModel?: (params: unknown) => Promise<{ body: Uint8Array | Buffer }>;
  };
}

export function sanitizeTeamName(raw: unknown): string;

export function validatePayload(body: unknown):
  | {
      valid: true;
      data: {
        teamName: string;
        timeRemaining: number;
        tacosDelivered: number;
        mode: '1P' | '2P';
      };
    }
  | { valid: false; error: string };

export function validateCoachPayload(body: unknown):
  | {
      valid: true;
      data: {
        victory: boolean;
        mode: '1P' | '2P';
        difficulty: 'NORMAL' | 'VOLCANIC' | 'EXTINCTION';
        timeRemaining: number;
        tacosDelivered: number;
        maxComboStreak: number;
        worldsConquered: number;
        relicsCollected: number;
        laserCharge: number;
      };
    }
  | { valid: false; error: string };

export function extractJsonObject(rawText: unknown): Record<string, unknown> | null;

export function createHandler(
  deps?: LambdaDependencies,
): (event: unknown) => Promise<LambdaResponse>;

export const handler: (event: unknown) => Promise<LambdaResponse>;
