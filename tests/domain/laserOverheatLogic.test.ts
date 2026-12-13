import { describe, expect, it } from 'vitest';
import { GAME_CONFIG } from '../../src/config/gameConfig';
import {
  createInitialLaserOverheatState,
  recordLaserTacoDelivery,
  tickLaserMeltdown,
} from '../../src/domain/laserOverheatLogic';

describe('laserOverheatLogic', () => {
  it('heats only for spicy tacos and starts a timed critical meltdown at the limit', () => {
    let state = createInitialLaserOverheatState();

    state = recordLaserTacoDelivery(state, 'TACO_CLASSIC');
    expect(state.spicyHeatLevel).toBe(0);

    state = recordLaserTacoDelivery(state, 'TACO_SPICY');
    state = recordLaserTacoDelivery(state, 'TACO_SPICY');
    expect(state.isCriticalOverheat).toBe(false);
    expect(state.spicyHeatLevel).toBe(2);

    state = recordLaserTacoDelivery(state, 'TACO_SPICY');
    expect(state).toEqual({
      spicyHeatLevel: GAME_CONFIG.laser.maxSpicyOverheat,
      isCriticalOverheat: true,
      meltdownRemaining: GAME_CONFIG.laser.meltdownDurationSeconds,
    });
    expect(recordLaserTacoDelivery(state, 'TACO_SPICY')).toBe(state);
  });

  it('signals the meltdown once when the countdown expires', () => {
    const critical = {
      spicyHeatLevel: GAME_CONFIG.laser.maxSpicyOverheat,
      isCriticalOverheat: true,
      meltdownRemaining: GAME_CONFIG.laser.meltdownDurationSeconds,
    };

    const expired = tickLaserMeltdown(critical, GAME_CONFIG.laser.meltdownDurationSeconds);
    expect(expired.exploded).toBe(true);
    expect(expired.state.meltdownRemaining).toBe(0);
    expect(tickLaserMeltdown(expired.state, 1).exploded).toBe(false);
  });
});
