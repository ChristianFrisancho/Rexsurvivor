import type { IngredientType } from '../types/gameTypes';

// A quick rocking slice for chili, a slower two-handed press for meat.
const strokes = {
  CHILI: { seconds: 0.24, lift: 0.52, force: 0.58, sway: 0.35, brace: 0.08 },
  MEAT: { seconds: 0.4, lift: 0.88, force: 1.0, sway: 0.06, brace: 0.88 },
} as const;

export function chopStroke(type: IngredientType) {
  return type === 'CHILI' ? strokes.CHILI : strokes.MEAT;
}

export function sampleChop(type: IngredientType, progress: number) {
  const stroke = chopStroke(type);
  const t = Math.min(1, Math.max(0, progress));
  const lift = Math.sin(Math.PI * Math.min(1, t / 0.56)) ** 2 * stroke.lift;
  const impact = Math.sin(Math.PI * Math.max(0, (t - 0.4) / 0.6)) ** 2 * stroke.force;
  const swing = impact - lift;
  return {
    impact,
    swing,
    support: swing * stroke.brace,
    sweep: Math.sin(2 * Math.PI * t) * Math.sin(Math.PI * t) * stroke.sway,
  };
}
