import { describe, expect, it } from 'vitest';
import { GAME_CONFIG } from '../../src/config/gameConfig';
import {
  coolLaserOverheat,
  createInitialLaserOverheatState,
  recordLaserTacoDelivery,
  selectCryoHuntSpots,
  tickLaserMeltdown,
} from '../../src/domain/laserOverheatLogic';

describe('laserOverheatLogic', () => {
  it('heats only for spicy tacos and starts a 25s timed critical meltdown at the limit', () => {
    expect(GAME_CONFIG.laser.meltdownDurationSeconds).toBe(25);
    expect(GAME_CONFIG.laser.cryoMarkerCount).toBe(3);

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
      meltdownRemaining: 25,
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

  it('resets overheat cleanly on S3 cooling and supports repeatable overheat cycles', () => {
    let state = createInitialLaserOverheatState();
    for (let i = 0; i < 3; i++) {
      state = recordLaserTacoDelivery(state, 'TACO_SPICY');
    }
    expect(state.isCriticalOverheat).toBe(true);

    state = coolLaserOverheat();
    expect(state).toEqual(createInitialLaserOverheatState());

    for (let i = 0; i < 3; i++) {
      state = recordLaserTacoDelivery(state, 'TACO_SPICY');
    }
    expect(state.isCriticalOverheat).toBe(true);
    expect(state.meltdownRemaining).toBe(25);
  });

  it('picks 3 distinct markers with strictly 1 real S3 bucket and 2 decoys', () => {
    const candidates = [
      { id: 'w1', wx: -25, wz: -14 },
      { id: 'w2', wx: -44, wz: 6 },
      { id: 'e1', wx: 26, wz: -14 },
      { id: 'e2', wx: 42, wz: 12 },
      { id: 'n1', wx: -6, wz: -32 },
      { id: 's1', wx: 5, wz: 34 },
    ];
    let step = 0.23;
    const detRng = () => {
      step = (step * 73 + 0.19) % 1;
      return step;
    };

    const chosen = selectCryoHuntSpots(candidates, 3, detRng);
    expect(chosen).toHaveLength(3);
    expect(new Set(chosen.map((c) => c.id)).size).toBe(3);
    expect(chosen.filter((c) => c.isReal)).toHaveLength(1);
    expect(chosen.filter((c) => !c.isReal)).toHaveLength(2);
  });
});
