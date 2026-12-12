import { describe, expect, it } from 'vitest';
import {
  clearOpenWorldSave,
  loadOpenWorldSave,
  OPEN_WORLD_STORAGE_KEY,
  saveOpenWorldSave,
} from '../../src/services/openWorldSave';

function createMemoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    getItem(key: string) {
      return map.get(key) ?? null;
    },
    key(index: number) {
      return Array.from(map.keys())[index] ?? null;
    },
    removeItem(key: string) {
      map.delete(key);
    },
    setItem(key: string, value: string) {
      map.set(key, value);
    },
  };
}

describe('openWorldSave', () => {
  it('saves, loads, and clears Open World progress cleanly', () => {
    const storage = createMemoryStorage();
    expect(loadOpenWorldSave(storage)).toEqual({
      collectedRelicIds: [],
      brokenBoulderIds: [],
      conqueredRealms: [],
      totalTacosCooked: 0,
    });

    saveOpenWorldSave(
      {
        collectedRelicIds: ['relic_w_lava', 'relic_e_pyramid'],
        brokenBoulderIds: ['boulder_nw'],
        conqueredRealms: ['MAGMA_SANCTUARY', 'CRYSTAL_CAVERN'],
        totalTacosCooked: 9,
      },
      storage,
    );

    expect(loadOpenWorldSave(storage)).toEqual({
      collectedRelicIds: ['relic_w_lava', 'relic_e_pyramid'],
      brokenBoulderIds: ['boulder_nw'],
      conqueredRealms: ['MAGMA_SANCTUARY', 'CRYSTAL_CAVERN'],
      totalTacosCooked: 9,
    });

    clearOpenWorldSave(storage);
    expect(loadOpenWorldSave(storage).collectedRelicIds).toEqual([]);
  });

  it('recovers safely when stored JSON is corrupted or invalid', () => {
    const storage = createMemoryStorage();
    storage.setItem(OPEN_WORLD_STORAGE_KEY, '{invalid-json');
    expect(loadOpenWorldSave(storage).conqueredRealms).toEqual([]);

    storage.setItem(
      OPEN_WORLD_STORAGE_KEY,
      JSON.stringify({ conqueredRealms: ['UNKNOWN_REALM'] }),
    );
    expect(loadOpenWorldSave(storage).conqueredRealms).toEqual([]);
  });
});
