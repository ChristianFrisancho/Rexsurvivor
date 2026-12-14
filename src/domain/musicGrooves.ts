export const MUSIC_GROOVES = [
  { label: 'Chill', bpm: 96, kicks: [0, 4, 5], snares: [2, 6], accents: [0, 4] },
  { label: 'Tropical', bpm: 112, kicks: [0, 3, 6], snares: [2, 5, 7], accents: [0, 3, 6] },
  { label: 'Doble pulso', bpm: 144, kicks: [0, 2, 4, 6], snares: [2, 6], accents: [0, 2, 4, 6] },
] as const satisfies readonly MusicGroove[];

export interface MusicGroove {
  label: string;
  bpm: number;
  kicks: readonly number[];
  snares: readonly number[];
  accents: readonly number[];
}
