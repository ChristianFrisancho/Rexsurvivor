import { describe, expect, it } from 'vitest';
import {
  COMBO_WINDOW_SECONDS,
  computeMatchSummary,
  computeNearestObjectiveCompass,
  createInitialComboState,
  createSpecialOrder,
  evaluateTacoDeliveryBonus,
  getDifficultyConfig,
  tickComboState,
  tickSpecialOrder,
} from '../../src/domain/gameplayModifiers';

describe('gameplayModifiers', () => {
  it('returns escalating timer and hazard scales per difficulty', () => {
    const normal = getDifficultyConfig('NORMAL');
    const volcanic = getDifficultyConfig('VOLCANIC');
    const extinction = getDifficultyConfig('EXTINCTION');

    expect(normal.timerSeconds).toBe(240);
    expect(volcanic.timerSeconds).toBeLessThan(normal.timerSeconds);
    expect(extinction.timerSeconds).toBeLessThan(volcanic.timerSeconds);
    expect(extinction.hazardCadenceScale).toBeLessThan(volcanic.hazardCadenceScale);
    expect(extinction.fireSpreadScale).toBeLessThan(normal.fireSpreadScale);
  });

  it('tracks delivery combos, window decay, and special order bonus rotation', () => {
    let combo = createInitialComboState();
    let order = createSpecialOrder(0); // order 0 starts with TACO_SPICY

    // First taco starts streak=1, fulfills TACO_SPICY special order (+8%)
    const res1 = evaluateTacoDeliveryBonus(combo, order, 'TACO_SPICY');
    expect(res1.nextCombo.streak).toBe(1);
    expect(res1.comboBonusCharge).toBe(0);
    expect(res1.orderFulfilled).toBe(true);
    expect(res1.orderBonusCharge).toBe(8);
    expect(res1.nextOrder.requiredType).toBe('TACO_CLASSIC');

    // Second taco within window grants streak=2 combo bonus (+3%) + fulfills TACO_CLASSIC (+8%)
    const res2 = evaluateTacoDeliveryBonus(
      res1.nextCombo,
      res1.nextOrder,
      'TACO_CLASSIC',
    );
    expect(res2.nextCombo.streak).toBe(2);
    expect(res2.comboBonusCharge).toBe(3);
    expect(res2.orderFulfilled).toBe(true);
    expect(res2.totalBonusCharge).toBe(11);

    // Letting combo expire resets streak to 0
    combo = tickComboState(res2.nextCombo, COMBO_WINDOW_SECONDS + 1);
    expect(combo.streak).toBe(0);
    expect(combo.maxStreak).toBe(2);

    // Special order rotates when timer expires
    order = tickSpecialOrder(res2.nextOrder, res2.nextOrder.totalDuration + 0.5);
    expect(order.orderIndex).toBe(res2.nextOrder.orderIndex + 1);
  });

  it('computes S-rank and earned medals on stellar Extinction run', () => {
    const summary = computeMatchSummary({
      victory: true,
      difficulty: 'EXTINCTION',
      timeRemaining: 75,
      initialTimerSeconds: 150,
      tacosDelivered: 6,
      maxComboStreak: 4,
      activeFiresAtEnd: 0,
      relicsCollected: 5,
      worldsConquered: 3,
    });

    expect(summary.rank).toBe('S');
    expect(summary.medals).toContain('🔥 Cocina Sin Incendios');
    expect(summary.medals).toContain('🌶️ Racha Maestra x3+');
    expect(summary.medals).toContain('🌍 Conquistador Dimensional');
    expect(summary.medals).toContain('🦴 Cazador de Reliquias');
    expect(summary.medals).toContain('⚡ Salvación Relámpago');
    expect(summary.medals).toContain('☄️ Superviviente Extinción');
  });

  it('computes 8-way directional compass arrows accurately', () => {
    const north = computeNearestObjectiveCompass(0, 0, [
      { x: 0, z: -20, label: 'Cristales', color: '#22d3ee' },
      { x: 40, z: 0, label: 'Sol', color: '#facc15' },
    ]);
    expect(north?.arrow).toBe('↑');
    expect(north?.distanceMeters).toBe(20);
    expect(north?.label).toBe('Cristales');

    const southEast = computeNearestObjectiveCompass(0, 0, [
      { x: 15, z: 15, label: 'Reliquia', color: '#facc15' },
    ]);
    expect(southEast?.arrow).toBe('↘');
    expect(southEast?.distanceMeters).toBe(21);
  });
});
