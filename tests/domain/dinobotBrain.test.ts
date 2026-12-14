import { describe, expect, it } from 'vitest';
import {
  computeNavigationTarget,
  decideDinobotAction,
  isInsideKitchen,
} from '../../src/domain/dinobotBrain';

describe('dinobotBrain', () => {
  it('detects kitchen bounds and routes across kitchen gates', () => {
    expect(isInsideKitchen({ x: 1000, y: 750 })).toBe(true);
    expect(isInsideKitchen({ x: 350, y: 750 })).toBe(false);

    const exitTarget = computeNavigationTarget({ x: 920, y: 750 }, { x: 250, y: 600 });
    expect(exitTarget).toEqual({ x: 675, y: 750 });

    const entryTarget = computeNavigationTarget({ x: 350, y: 650 }, { x: 895, y: 585 });
    expect(entryTarget).toEqual({ x: 675, y: 750 });
  });

  it('prioritizes lower stock ratio between chili and meat', () => {
    const decision = decideDinobotAction({
      pos: { x: 950, y: 750 },
      carriedItem: null,
      meatStock: 5,
      meatMax: 10,
      chiliStock: 1,
      chiliMax: 8,
      holdingPlate: false,
      readyNodes: [
        { id: 'meat_1', kind: 'MEAT', x: 300, y: 500 },
        { id: 'chili_1', kind: 'CHILI', x: 260, y: 800 },
      ],
    });

    expect(decision.state).toBe('MOVING_TO_RESOURCE');
    expect(decision.targetKind).toBe('CHILI');
    expect(decision.targetNodeId).toBe('chili_1');
  });

  it('returns to crate when carrying raw harvested chili or meat', () => {
    const decision = decideDinobotAction({
      pos: { x: 300, y: 600 },
      carriedItem: { type: 'MEAT', state: 'RAW' },
      meatStock: 4,
      meatMax: 10,
      chiliStock: 3,
      chiliMax: 8,
      holdingPlate: false,
      readyNodes: [],
    });

    expect(decision.state).toBe('RETURNING_TO_CRATE');
    expect(decision.targetKind).toBe('MEAT');
  });

  it('stays on pressure plate while holdingPlate is true', () => {
    const decision = decideDinobotAction({
      pos: { x: 1500, y: 880 },
      carriedItem: null,
      meatStock: 0,
      meatMax: 10,
      chiliStock: 0,
      chiliMax: 8,
      holdingPlate: true,
      readyNodes: [{ id: 'chili_1', kind: 'CHILI', x: 260, y: 800 }],
    });

    expect(decision.state).toBe('HOLDING_PLATE');
  });

  it('keeps a useful node despite a nearer node or a small stock change', () => {
    const input = {
      pos: { x: 950, y: 750 },
      carriedItem: null,
      meatStock: 3,
      meatMax: 8,
      chiliStock: 2,
      chiliMax: 6,
      holdingPlate: false,
      targetNodeId: 'meat_far',
      readyNodes: [
        { id: 'meat_near', kind: 'MEAT', x: 900, y: 750 },
        { id: 'meat_far', kind: 'MEAT', x: 825, y: 750 },
        { id: 'chili', kind: 'CHILI', x: 910, y: 750 },
      ] as const,
    };
    const readyNodes = [...input.readyNodes];
    expect(decideDinobotAction({ ...input, readyNodes }).targetNodeId).toBe('meat_far');
    expect(decideDinobotAction({ ...input, readyNodes, chiliStock: 0 }).targetNodeId).toBe('chili');
    expect(decideDinobotAction({ ...input, readyNodes: [readyNodes[0]] }).targetNodeId)
      .toBe('meat_near');
    expect(decideDinobotAction({ ...input, readyNodes, meatStock: 8 }).targetNodeId).toBe('chili');
  });

  it('retains a carried ingredient for later when its crate fills', () => {
    const input = {
      pos: { x: 950, y: 750 },
      carriedItem: { type: 'MEAT', state: 'RAW' } as const,
      meatStock: 8,
      meatMax: 8,
      chiliStock: 0,
      chiliMax: 6,
      holdingPlate: false,
      readyNodes: [],
    };
    expect(decideDinobotAction(input).state).toBe('IDLE');
    expect(decideDinobotAction({ ...input, meatStock: 7 }).state).toBe('RETURNING_TO_CRATE');
  });
});
