import { beforeEach, describe, expect, it } from 'vitest';
import {
  DEFAULT_KEY_BINDINGS,
  formatKeyCodeLabel,
  getRhythmLaneKeys,
  getRhythmLaneLabels,
  KEYBINDINGS_STORAGE_KEY,
  loadKeyBindings,
  rebindControlAction,
  resetKeyBindings,
  saveKeyBindings,
} from '../../src/services/controlsConfig';

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key) {
      return store.get(key) ?? null;
    },
    key(index) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key) {
      store.delete(key);
    },
    setItem(key, value) {
      store.set(key, String(value));
    },
  };
}

describe('controlsConfig', () => {
  beforeEach(() => {
    Object.defineProperty(globalThis, 'localStorage', {
      value: createMemoryStorage(),
      configurable: true,
    });
  });

  it('formats common keyboard codes into clean user-facing labels', () => {
    expect(formatKeyCodeLabel('KeyW')).toBe('W');
    expect(formatKeyCodeLabel('Digit5')).toBe('5');
    expect(formatKeyCodeLabel('ArrowUp')).toBe('↑');
    expect(formatKeyCodeLabel('Space')).toBe('Espacio');
    expect(formatKeyCodeLabel('ShiftRight')).toBe('Shift Der');
    expect(formatKeyCodeLabel('Semicolon')).toBe(';');
  });

  it('swaps conflicting keys inside the same scope while leaving separate scopes independent', () => {
    const swappedP1 = rebindControlAction(DEFAULT_KEY_BINDINGS, 'p1Up', 'KeyE');
    expect(swappedP1.p1Up).toBe('KeyE');
    expect(swappedP1.p1Interact).toBe('KeyW');

    // Rebinding a rhythm lane to a key used by P1/overworld must NOT overwrite P1 controls.
    const reboundRhythm = rebindControlAction(DEFAULT_KEY_BINDINGS, 'rhythmLane0', 'KeyW');
    expect(reboundRhythm.rhythmLane0).toBe('KeyW');
    expect(reboundRhythm.p1Up).toBe('KeyW');

    // Rebinding two rhythm lanes inside RHYTHM scope swaps them cleanly.
    const swappedRhythm = rebindControlAction(reboundRhythm, 'rhythmLane1', 'KeyW');
    expect(swappedRhythm.rhythmLane1).toBe('KeyW');
    expect(swappedRhythm.rhythmLane0).toBe('KeyD');
  });

  it('persists, reloads, and resets custom bindings via localStorage', () => {
    expect(loadKeyBindings()).toEqual(DEFAULT_KEY_BINDINGS);

    let custom = rebindControlAction(DEFAULT_KEY_BINDINGS, 'rhythmLane0', 'KeyA');
    custom = rebindControlAction(custom, 'rhythmLane4', 'Semicolon');
    custom = rebindControlAction(custom, 'p1Interact', 'KeyR');
    saveKeyBindings(custom);

    const reloaded = loadKeyBindings();
    expect(reloaded).toEqual(custom);
    expect(getRhythmLaneKeys(reloaded)).toEqual(['KeyA', 'KeyD', 'KeyF', 'KeyJ', 'Semicolon']);
    expect(getRhythmLaneLabels(reloaded)).toEqual(['A', 'D', 'F', 'J', ';']);

    localStorage.setItem(KEYBINDINGS_STORAGE_KEY, '{broken-json');
    expect(loadKeyBindings()).toEqual(DEFAULT_KEY_BINDINGS);

    saveKeyBindings(custom);
    const reset = resetKeyBindings();
    expect(reset).toEqual(DEFAULT_KEY_BINDINGS);
    expect(loadKeyBindings()).toEqual(DEFAULT_KEY_BINDINGS);
  });
});
