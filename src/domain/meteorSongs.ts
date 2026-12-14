import { GUIDED_SONGS, type GuidedSong, type GuidedSongNote } from './musicSongs';

type Note = readonly [midi: number, beats: number];

function melody(notes: readonly Note[]): GuidedSongNote[] {
  return notes.map(([midi, beats]) => ({ midi, beats }));
}

const SWING_LONG = 2 / 3;
const SWING_SHORT = 1 / 3;

// Each row is a four-beat bar. Blank lines mark the halfway phrase change.
const ORIGINAL_METEOR_SONGS: readonly GuidedSong[] = [
  {
    id: 'luna_de_sal',
    title: 'Luna de sal',
    originNote: 'Composición original · Balada de piano · 84 BPM',
    bpm: 84,
    instrument: 'PIANO',
    notes: melody([
      [65, 1.5], [69, 0.5], [72, 1], [74, 1],
      [77, 1.5], [74, 0.5], [72, 1], [69, 1],
      [70, 1], [67, 1.5], [65, 0.5], [62, 1],
      [60, 1], [67, 1], [72, 1.5], [74, 0.5],

      [77, 2], [72, 1], [70, 0.5], [69, 0.5],
      [67, 1.5], [62, 0.5], [65, 1], [69, 1],
      [74, 1], [70, 0.5], [72, 0.5], [67, 1], [60, 1],
      [69, 1], [67, 0.5], [62, 0.5], [65, 2],
    ]),
  },
  {
    id: 'sendero_de_piedra',
    title: 'Sendero de piedra',
    originNote: 'Composición original · Rumba de guitarra · 104 BPM',
    bpm: 104,
    instrument: 'GUITAR',
    notes: melody([
      [62, 0.75], [69, 0.75], [74, 0.5], [72, 0.75], [69, 0.75], [65, 0.5],
      [67, 0.75], [71, 0.75], [76, 0.5], [74, 1], [64, 0.5], [67, 0.5],
      [65, 0.75], [72, 0.75], [76, 0.5], [74, 0.75], [72, 0.75], [69, 0.5],
      [67, 0.75], [64, 0.75], [62, 1.5], [65, 0.5], [67, 0.5],

      [71, 0.5], [74, 0.75], [76, 0.75], [71, 0.5], [69, 0.5], [64, 1],
      [72, 0.75], [69, 0.75], [65, 0.5], [67, 1], [71, 0.5], [74, 0.5],
      [76, 0.75], [72, 0.75], [67, 0.5], [65, 0.75], [64, 0.75], [69, 0.5],
      [74, 1], [71, 0.5], [67, 0.5], [65, 0.5], [64, 0.5], [62, 1],
    ]),
  },
  {
    id: 'chispa_de_mangle',
    title: 'Chispa de mangle',
    originNote: 'Composición original · Calipso de marimba · 120 BPM',
    bpm: 120,
    instrument: 'MARIMBA',
    notes: melody([
      [60, 0.5], [64, 1], [67, 0.5], [72, 0.5], [69, 1], [67, 0.5],
      [65, 0.5], [69, 0.5], [72, 1], [74, 0.5], [72, 0.5], [69, 1],
      [62, 0.5], [65, 1], [69, 0.5], [74, 0.5], [71, 1], [65, 0.5],
      [67, 0.5], [71, 0.5], [74, 0.5], [76, 1], [74, 0.5], [71, 0.5], [67, 0.5],

      [72, 1], [76, 0.5], [74, 1], [69, 0.5], [67, 0.5], [64, 0.5],
      [65, 0.5], [64, 0.5], [62, 1], [69, 0.5], [72, 0.5], [65, 1],
      [62, 0.5], [67, 1], [71, 0.5], [74, 0.5], [76, 0.5], [74, 0.5], [71, 0.5],
      [67, 0.5], [64, 0.5], [69, 0.5], [72, 1], [67, 0.5], [60, 1],
    ]),
  },
  {
    id: 'orbita_de_cobre',
    title: 'Órbita de cobre',
    originNote: 'Composición original · Electro arcade con semicorcheas · 146 BPM',
    bpm: 146,
    instrument: 'SYNTH',
    notes: melody([
      [66, 0.5], [73, 0.5], [69, 0.25], [71, 0.25], [73, 0.5], [78, 1], [76, 0.5], [78, 0.5],
      [64, 0.75], [68, 0.25], [71, 0.5], [76, 0.5], [71, 0.5], [68, 0.5], [64, 1],
      [69, 0.5], [76, 0.5], [81, 0.5], [78, 0.25], [76, 0.25], [73, 0.5], [69, 0.75], [66, 0.75],
      [68, 0.5], [73, 0.5], [71, 0.25], [68, 0.25], [66, 0.5], [64, 0.5], [61, 1.5],

      [78, 0.75], [76, 0.25], [73, 0.5], [69, 0.5], [66, 0.5], [69, 0.25], [73, 0.25], [81, 1],
      [76, 0.5], [71, 0.5], [68, 0.5], [64, 0.5], [68, 0.75], [71, 0.25], [78, 1],
      [81, 0.5], [78, 0.25], [73, 0.25], [71, 0.5], [69, 0.5], [64, 0.75], [66, 0.25], [68, 1],
      [73, 0.5], [78, 0.5], [76, 0.5], [71, 0.25], [68, 0.25], [61, 0.5], [66, 1.5],
    ]),
  },
  {
    id: 'sombras_del_canon',
    title: 'Sombras del cañón',
    originNote: 'Composición original · Blues de guitarra con swing · 96 BPM',
    bpm: 96,
    instrument: 'GUITAR',
    notes: melody([
      [69, SWING_LONG], [72, SWING_SHORT], [76, 1], [72, SWING_LONG], [69, SWING_SHORT], [67, 1],
      [64, 1], [63, SWING_LONG], [67, SWING_SHORT], [60, SWING_LONG], [62, SWING_SHORT], [64, 1],
      [67, SWING_LONG], [69, SWING_SHORT], [72, 1], [75, SWING_LONG], [74, SWING_SHORT], [72, 1],
      [69, 1], [67, SWING_LONG], [64, SWING_SHORT], [62, 1], [60, 1],

      [76, 1], [75, SWING_LONG], [74, SWING_SHORT], [72, SWING_LONG], [75, SWING_SHORT], [76, 1],
      [74, SWING_LONG], [72, SWING_SHORT], [67, 1], [69, SWING_LONG], [67, SWING_SHORT], [64, 1],
      [60, SWING_LONG], [62, SWING_SHORT], [63, SWING_LONG], [64, SWING_SHORT], [67, 1], [72, 1],
      [75, SWING_LONG], [74, SWING_SHORT], [72, SWING_LONG], [67, SWING_SHORT], [69, 2],
    ]),
  },
];

export const METEOR_SONGS: readonly GuidedSong[] = [...GUIDED_SONGS, ...ORIGINAL_METEOR_SONGS];

export function getMeteorSongById(id: string): GuidedSong | null {
  return METEOR_SONGS.find((song) => song.id === id) ?? null;
}
