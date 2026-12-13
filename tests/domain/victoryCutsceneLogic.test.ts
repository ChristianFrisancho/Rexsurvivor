import { describe, expect, it } from 'vitest';
import {
  evaluateVictoryCutscene,
  VICTORY_CUTSCENE_TIMINGS,
} from '../../src/domain/victoryCutsceneLogic';

describe('victoryCutsceneLogic', () => {
  it('progresses through CHARGE -> BEAM_STRIKE -> EXPLOSION -> TACO_RAIN cleanly', () => {
    const sCharge = evaluateVictoryCutscene(0.5);
    expect(sCharge.phase).toBe('CHARGE');
    expect(sCharge.beamScale).toBe(0);
    expect(sCharge.meteorVisible).toBe(true);
    expect(sCharge.tacoRainActive).toBe(false);
    expect(sCharge.shouldRevealEndModal).toBe(false);

    const sBeam = evaluateVictoryCutscene(2.0);
    expect(sBeam.phase).toBe('BEAM_STRIKE');
    expect(sBeam.beamScale).toBeGreaterThan(0.85);
    expect(sBeam.meteorVisible).toBe(true);
    expect(sBeam.meteorScale).toBeGreaterThan(1.85);
    expect(sBeam.meteorJitter).toBeGreaterThan(0.15);
    expect(sBeam.shouldRevealEndModal).toBe(false);

    const sExplode = evaluateVictoryCutscene(3.2);
    expect(sExplode.phase).toBe('EXPLOSION');
    expect(sExplode.meteorVisible).toBe(false);
    expect(sExplode.explosionProgress).toBeGreaterThan(0);
    expect(sExplode.tacoRainActive).toBe(true);
    expect(sExplode.shouldRevealEndModal).toBe(false);

    const sRain = evaluateVictoryCutscene(VICTORY_CUTSCENE_TIMINGS.modalRevealSec + 0.1);
    expect(sRain.phase).toBe('TACO_RAIN');
    expect(sRain.beamScale).toBe(0);
    expect(sRain.meteorVisible).toBe(false);
    expect(sRain.tacoRainActive).toBe(true);
    expect(sRain.shouldRevealEndModal).toBe(true);
  });

  it('ramps beam scale up rapidly and tapers cleanly after impact peak', () => {
    const startBeam = evaluateVictoryCutscene(VICTORY_CUTSCENE_TIMINGS.chargeEndSec + 0.05);
    expect(startBeam.beamScale).toBeGreaterThan(0);
    expect(startBeam.beamScale).toBeLessThan(0.5);

    const tapering = evaluateVictoryCutscene(VICTORY_CUTSCENE_TIMINGS.beamEndSec + 0.2);
    expect(tapering.beamScale).toBeGreaterThan(0);
    expect(tapering.beamScale).toBeLessThan(0.6);

    const doneBeam = evaluateVictoryCutscene(VICTORY_CUTSCENE_TIMINGS.beamEndSec + 0.5);
    expect(doneBeam.beamScale).toBe(0);
  });
});
