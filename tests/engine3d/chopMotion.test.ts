import { expect, it } from 'vitest';
import { chopStroke, sampleChop } from '../../src/engine3d/chopMotion';

it('uses a faster lateral slice for chili and a heavier two-arm press for meat', () => {
  expect(chopStroke('CHILI').seconds).toBeLessThan(chopStroke('MEAT').seconds);
  expect(sampleChop('CHILI', 0.25).sweep).toBeGreaterThan(sampleChop('MEAT', 0.25).sweep);
  const meat = sampleChop('MEAT', 0.7);
  const chili = sampleChop('CHILI', 0.7);
  expect(meat.support).toBeGreaterThan(chili.support);
  expect(meat.impact).toBeGreaterThan(chili.impact);
});

it('returns both ingredients to rest after a stroke', () => {
  for (const type of ['MEAT', 'CHILI'] as const) {
    for (const t of [0, 1]) {
      for (const value of Object.values(sampleChop(type, t))) {
        expect(value).toBeCloseTo(0);
      }
    }
  }
});
