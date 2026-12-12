import { describe, expect, it } from 'vitest';
import {
  advanceGrillState,
  applyAssemblyItem,
  canAcceptAssemblyItem,
  createEmptyAssemblySlots,
  getAssemblyResult,
  getChopDuration,
  getCookDuration,
  getLaserChargeForItem,
  instantCookGrill,
  startGrillCooking,
} from '../../src/domain/recipeLogic';

describe('recipeLogic', () => {
  it('computes Triceratops 2.2x faster chopping speed', () => {
    const rawChili = { type: 'CHILI', state: 'RAW' } as const;
    const veloChop = getChopDuration(rawChili, 'VELOCIRAPTOR');
    const triChop = getChopDuration(rawChili, 'TRICERATOPS');

    expect(veloChop).not.toBeNull();
    expect(triChop).not.toBeNull();
    expect(veloChop! / triChop!).toBeCloseTo(2.2, 2);
    expect(getChopDuration({ type: 'CHILI', state: 'CHOPPED' }, 'TRICERATOPS')).toBeNull();
    expect(getChopDuration({ type: 'TORTILLA', state: 'RAW' }, 'VELOCIRAPTOR')).toBeNull();
  });

  it('cooks chopped meat faster than raw meat and burns after 4s grace', () => {
    expect(getCookDuration({ type: 'MEAT', state: 'RAW' })).toBe(4.5);
    expect(getCookDuration({ type: 'MEAT', state: 'CHOPPED' })).toBe(2.5);
    expect(getCookDuration({ type: 'MEAT', state: 'COOKED' })).toBeNull();

    const start = startGrillCooking({ type: 'MEAT', state: 'CHOPPED' })!;
    const cookedTick = advanceGrillState(start, 2.5);
    expect(cookedTick.justCooked).toBe(true);
    expect(cookedTick.nextState.phase).toBe('COOKED');
    expect(cookedTick.shouldIgniteFire).toBe(false);

    const graceTick = advanceGrillState(cookedTick.nextState, 2.0);
    expect(graceTick.nextState.phase).toBe('COOKED');
    expect(graceTick.shouldIgniteFire).toBe(false);

    const burnTick = advanceGrillState(graceTick.nextState, 2.1);
    expect(burnTick.justBurned).toBe(true);
    expect(burnTick.shouldIgniteFire).toBe(true);
    expect(burnTick.nextState.phase).toBe('BURNED');
    expect(burnTick.nextState.item).toEqual({ type: 'MEAT', state: 'BURNED' });
  });

  it('supports instant cooking for Pyroraptor flame cone', () => {
    const start = startGrillCooking({ type: 'MEAT', state: 'RAW' })!;
    const cooked = instantCookGrill(start);
    expect(cooked.phase).toBe('COOKED');
    expect(cooked.item).toEqual({ type: 'MEAT', state: 'COOKED' });
    expect(cooked.burnGraceElapsed).toBe(0);
  });

  it('assembles classic taco (1 chili) and spicy taco (2 chilies)', () => {
    let slots = createEmptyAssemblySlots();
    expect(getAssemblyResult(slots)).toBeNull();

    slots = applyAssemblyItem(slots, { type: 'TORTILLA', state: 'RAW' })!;
    slots = applyAssemblyItem(slots, { type: 'MEAT', state: 'COOKED' })!;
    expect(getAssemblyResult(slots)).toBeNull();

    slots = applyAssemblyItem(slots, { type: 'CHILI', state: 'CHOPPED' })!;
    expect(getAssemblyResult(slots)).toBe('TACO_CLASSIC');
    expect(canAcceptAssemblyItem(slots, { type: 'CHILI', state: 'CHOPPED' })).toBe(true);

    slots = applyAssemblyItem(slots, { type: 'CHILI', state: 'CHOPPED' })!;
    expect(getAssemblyResult(slots)).toBe('TACO_SPICY');
    expect(canAcceptAssemblyItem(slots, { type: 'CHILI', state: 'CHOPPED' })).toBe(false);
  });

  it('returns correct laser charges for finished tacos and golden chili', () => {
    expect(getLaserChargeForItem({ type: 'TACO_CLASSIC', state: 'READY' })).toBe(15);
    expect(getLaserChargeForItem({ type: 'TACO_SPICY', state: 'READY' })).toBe(25);
    expect(getLaserChargeForItem({ type: 'GOLDEN_CHILI', state: 'READY' })).toBe(35);
    expect(getLaserChargeForItem({ type: 'MEAT', state: 'COOKED' })).toBe(0);
  });
});
