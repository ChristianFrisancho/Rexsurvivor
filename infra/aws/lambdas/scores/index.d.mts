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
    invokeModel: (params: unknown) => Promise<{ body: Uint8Array | Buffer }>;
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

export function createHandler(
  deps?: LambdaDependencies,
): (event: unknown) => Promise<LambdaResponse>;

export const handler: (event: unknown) => Promise<LambdaResponse>;
