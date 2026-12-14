import { describe, expect, it } from 'vitest';
import { EXTINCTION_THRESHOLD_SECONDS, GAME_CONFIG } from '../../src/config/gameConfig';
import {
  canPlayDinoVocalization,
  computeDinoVocalizationPitch,
  computeExtinctionShakeIntensity,
  computeNextAtmosphereOverlayState,
  createVocalCooldownTracker,
  isExtinctionWindowActive,
  recordDinoVocalization,
  type DinoVocalSpecies,
} from '../../src/domain/atmosphereAndAudioLogic';

describe('atmosphereAndAudioLogic', () => {
  it('computes species vocalization pitch within configured variation bounds', () => {
    const speciesList: DinoVocalSpecies[] = [
      'VELOCIRAPTOR',
      'TRICERATOPS',
      'PYRORAPTOR',
      'PTERODACTYL',
      'MINI_DINO',
    ];
    const ratio = GAME_CONFIG.audio.dinoVocalizations.pitchVariationRatio;

    for (const species of speciesList) {
      const base = GAME_CONFIG.audio.dinoVocalizations.speciesBasePitch[species];
      const low = computeDinoVocalizationPitch(species, 0);
      const mid = computeDinoVocalizationPitch(species, 0.5);
      const high = computeDinoVocalizationPitch(species, 1);

      expect(low).toBeCloseTo(base * (1 - ratio), 4);
      expect(mid).toBeCloseTo(base, 4);
      expect(high).toBeCloseTo(base * (1 + ratio), 4);
    }
  });

  it('enforces global and per-dino vocalization cooldowns unless bypassed', () => {
    const tracker = createVocalCooldownTracker();
    const globalMs = GAME_CONFIG.audio.dinoVocalizations.globalCooldownSeconds * 1000;
    const perDinoMs = GAME_CONFIG.audio.dinoVocalizations.perDinoCooldownSeconds * 1000;

    expect(canPlayDinoVocalization(tracker, 'dino_1', 1000)).toBe(true);
    recordDinoVocalization(tracker, 'dino_1', 1000);

    // Blocked globally for another dino before globalCooldownSeconds
    expect(canPlayDinoVocalization(tracker, 'dino_2', 1000 + globalMs - 100)).toBe(false);
    // Allowed for another dino after globalCooldownSeconds
    expect(canPlayDinoVocalization(tracker, 'dino_2', 1000 + globalMs + 50)).toBe(true);
    // Same dino still blocked until perDinoCooldownSeconds passes
    expect(canPlayDinoVocalization(tracker, 'dino_1', 1000 + globalMs + 50)).toBe(false);
    expect(canPlayDinoVocalization(tracker, 'dino_1', 1000 + perDinoMs + 10)).toBe(true);
    // Bypass ignores cooldowns
    expect(canPlayDinoVocalization(tracker, 'dino_1', 1100, true)).toBe(true);
  });

  it('activates extinction window only during the last 30 seconds of MISSION mode', () => {
    expect(EXTINCTION_THRESHOLD_SECONDS).toBe(30);
    expect(isExtinctionWindowActive('MISSION', 30.1)).toBe(false);
    expect(isExtinctionWindowActive('MISSION', 30)).toBe(true);
    expect(isExtinctionWindowActive('MISSION', 0.5)).toBe(true);
    expect(isExtinctionWindowActive('MISSION', 0)).toBe(false);
    expect(isExtinctionWindowActive('FREE_ROAM', 15)).toBe(false);
  });

  it('fades pterodactyl danger tint toward 0.16 and decays back to zero', () => {
    let alpha = 0;
    for (let i = 0; i < 60; i++) {
      const state = computeNextAtmosphereOverlayState(alpha, 0.05, i * 0.05, {
        isPterodactylDanger: true,
        isExtinction: false,
      });
      alpha = state.alpha;
      expect(state.colorHex).toBe(GAME_CONFIG.atmosphere.pterodactylDanger.tintColorHex);
      expect(state.isExtinction).toBe(false);
    }
    const danger = GAME_CONFIG.atmosphere.pterodactylDanger;
    expect(alpha).toBeGreaterThanOrEqual(danger.targetAlpha - danger.oscillationAmplitude - 0.005);
    expect(alpha).toBeLessThanOrEqual(danger.targetAlpha + danger.oscillationAmplitude + 0.005);

    for (let i = 0; i < 120; i++) {
      const state = computeNextAtmosphereOverlayState(alpha, 0.05, 3 + i * 0.05, {
        isPterodactylDanger: false,
        isExtinction: false,
      });
      alpha = state.alpha;
    }
    expect(alpha).toBe(0);
  });

  it('overrides pterodactyl tint with pulsing extinction vignette between 0.30 and 0.40', () => {
    let alpha: number = GAME_CONFIG.extinction.baseAlpha;
    const samples: number[] = [];

    for (let i = 0; i < 40; i++) {
      const t = i * 0.025;
      const state = computeNextAtmosphereOverlayState(alpha, 0.25, t, {
        isPterodactylDanger: true,
        isExtinction: true,
      });
      alpha = state.alpha;
      samples.push(alpha);
      expect(state.colorHex).toBe('#cc0000');
      expect(state.isExtinction).toBe(true);
      expect(alpha).toBeGreaterThanOrEqual(0.2999);
      expect(alpha).toBeLessThanOrEqual(0.4001);
    }

    expect(Math.min(...samples)).toBeLessThan(0.32);
    expect(Math.max(...samples)).toBeGreaterThan(0.38);
  });

  it('scales extinction camera micro-tremor progressively as countdown approaches zero', () => {
    expect(computeExtinctionShakeIntensity(32)).toBe(0);
    expect(computeExtinctionShakeIntensity(0)).toBe(0);
    const atThirty = computeExtinctionShakeIntensity(30);
    const atFifteen = computeExtinctionShakeIntensity(15);
    const atOne = computeExtinctionShakeIntensity(1);
    expect(atThirty).toBeGreaterThan(0);
    expect(atFifteen).toBeGreaterThan(atThirty);
    expect(atOne).toBeGreaterThan(atFifteen);
    expect(atOne).toBeLessThanOrEqual(GAME_CONFIG.extinction.cameraShakeIntensity);
  });
});
