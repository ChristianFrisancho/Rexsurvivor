import { z } from 'zod';

export const OpenWorldSaveSchema = z.object({
  collectedRelicIds: z.array(z.string()).default([]),
  brokenBoulderIds: z.array(z.string()).default([]),
  conqueredRealms: z
    .array(z.enum(['MAGMA_SANCTUARY', 'SUN_TEMPLE', 'CRYSTAL_CAVERN']))
    .default([]),
  totalTacosCooked: z.number().int().min(0).default(0),
});

export type OpenWorldSaveData = z.infer<typeof OpenWorldSaveSchema>;

export const OPEN_WORLD_STORAGE_KEY = 'rexsurvivor_openworld_v1';

export function createEmptyOpenWorldSave(): OpenWorldSaveData {
  return {
    collectedRelicIds: [],
    brokenBoulderIds: [],
    conqueredRealms: [],
    totalTacosCooked: 0,
  };
}

function resolveStorage(storage?: Storage): Storage | undefined {
  if (storage) return storage;
  return typeof localStorage !== 'undefined' ? localStorage : undefined;
}

export function loadOpenWorldSave(storage?: Storage): OpenWorldSaveData {
  const target = resolveStorage(storage);
  if (!target) {
    return createEmptyOpenWorldSave();
  }
  try {
    const raw = target.getItem(OPEN_WORLD_STORAGE_KEY);
    if (!raw) {
      return createEmptyOpenWorldSave();
    }
    const parsed = OpenWorldSaveSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : createEmptyOpenWorldSave();
  } catch {
    return createEmptyOpenWorldSave();
  }
}

export function saveOpenWorldSave(
  data: OpenWorldSaveData,
  storage?: Storage,
): void {
  const target = resolveStorage(storage);
  if (!target) return;
  try {
    const valid = OpenWorldSaveSchema.parse(data);
    target.setItem(OPEN_WORLD_STORAGE_KEY, JSON.stringify(valid));
  } catch {
    // Ignore storage quota or serialization errors cleanly
  }
}

export function clearOpenWorldSave(storage?: Storage): void {
  const target = resolveStorage(storage);
  if (!target) return;
  try {
    target.removeItem(OPEN_WORLD_STORAGE_KEY);
  } catch {
    // Ignore storage errors cleanly
  }
}
