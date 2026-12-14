import { GUIDED_SONGS, type GuidedSong, type GuidedSongNote } from './musicSongs';

type NoteTuple =
  | readonly [midi: number, beats: number]
  | readonly [midi: number, beats: number, holdBeats: number];

function melody(notes: readonly NoteTuple[]): GuidedSongNote[] {
  return notes.map(([midi, beats, holdBeats]) =>
    holdBeats !== undefined ? { midi, beats, holdBeats } : { midi, beats },
  );
}

const SWING_LONG = 2 / 3;
const SWING_SHORT = 1 / 3;

// Five clean pitch registers in Oct 4 (C4..A5) mapping 1:1 into Piano Tiles lanes S-D-F-J-K.
const INTRO_BAR: NoteTuple[] = [
  [60, 2, 1.5], [64, 2, 1.5], [67, 2, 1.5], [72, 2, 1.5],
  [76, 1.5, 1.0], [72, 1], [67, 1.5, 1.0], [64, 2, 1.4],
  [60, 2, 1.5], [67, 2, 1.5], [64, 1.5], [72, 1], [76, 1.5, 1.1],
  [72, 1], [67, 1], [64, 1], [60, 1],
];

const VERSE_BAR_A: NoteTuple[] = [
  [64, 1], [67, 0.5], [72, 0.5], [76, 1], [72, 1],
  [67, 1], [64, 0.5], [60, 0.5], [64, 1], [67, 1],
  [72, 1.5, 1.1], [76, 0.5], [72, 1], [67, 1],
  [64, 1], [60, 1], [67, 1], [72, 1],
];

const VERSE_BAR_B: NoteTuple[] = [
  [60, 0.75], [64, 0.75], [67, 0.5], [72, 1], [76, 1],
  [72, 0.75], [67, 0.75], [64, 0.5], [60, 2, 1.4],
  [64, 0.75], [72, 0.75], [76, 0.5], [67, 1], [60, 1],
  [64, 1], [67, 1], [72, 1], [76, 1],
];

const CHORUS_BAR_A: NoteTuple[] = [
  [76, 0.5], [72, 0.5], [67, 0.5], [76, 0.5], [72, 1], [64, 1],
  [60, 0.5], [64, 0.5], [67, 0.5], [72, 0.5], [76, 1.5, 1.1], [67, 0.5],
  [72, 0.5], [64, 0.5], [60, 0.5], [67, 0.5], [76, 0.5], [72, 0.5], [64, 1],
  [60, 0.5], [67, 0.5], [72, 0.5], [76, 0.5], [72, 2, 1.5],
];

const CHORUS_BAR_B: NoteTuple[] = [
  [67, 0.5], [76, 0.5], [72, 0.5], [64, 0.5], [60, 1], [67, 1],
  [72, 0.5], [76, 0.5], [64, 0.5], [60, 0.5], [76, 1.5, 1.15], [72, 0.5],
  [67, 0.5], [64, 0.5], [60, 0.5], [67, 0.5], [72, 0.5], [76, 0.5], [67, 1],
  [64, 0.5], [72, 0.5], [76, 1], [60, 2, 1.5],
];

const BREAK_HOLD_BAR: NoteTuple[] = [
  [60, 2.5, 2.0], [72, 2.5, 2.0], [67, 1.5, 1.1], [76, 1.5, 1.1],
  [64, 2, 1.5], [72, 2, 1.5], [67, 2, 1.5], [76, 2, 1.5],
];

const OUTRO_BAR: NoteTuple[] = [
  [76, 1.5, 1.1], [72, 1.5, 1.1], [67, 1.5, 1.1], [64, 1.5, 1.1],
  [60, 2, 1.6], [67, 2, 1.6], [72, 4, 2.8],
];

export const GAME_OST_SONGS: readonly GuidedSong[] = [
  {
    id: 'ost_base_music',
    title: '🦖 La Taquería Jurásica (OST Completo)',
    originNote: 'Música oficial completa (2:52) · 106 BPM · Piano Tiles + Hold',
    bpm: 106,
    instrument: 'MARIMBA',
    audioUrl: '/audio/Base_Music.wav',
    audioDurationSec: 172.52,
    notes: melody([
      // 0s..15s Soft Intro (26 beats)
      ...INTRO_BAR,
      // 15s..33s Verse 1 Groove (32 beats)
      ...VERSE_BAR_A,
      ...VERSE_BAR_B,
      // 33s..51s Chorus 1 (32 beats)
      ...CHORUS_BAR_A,
      ...CHORUS_BAR_B,
      // 51s..60s Tension Drop Break (16 beats)
      ...BREAK_HOLD_BAR,
      // 60s..96s Peak Drop Double Chorus (64 beats)
      ...CHORUS_BAR_A,
      ...CHORUS_BAR_B,
      ...CHORUS_BAR_A,
      ...CHORUS_BAR_B,
      // 96s..123s Atmospheric Mid Bridge (48 beats)
      ...VERSE_BAR_A,
      ...VERSE_BAR_B,
      ...VERSE_BAR_A,
      // 123s..141s Rising Pre-Finale Build (32 beats)
      ...BREAK_HOLD_BAR,
      ...VERSE_BAR_B,
      // 141s..160s Grand Finale Chorus (32 beats)
      ...CHORUS_BAR_A,
      ...CHORUS_BAR_B,
      // 160s..172.5s Outro Fade (14 beats -> 296 beats total ~ 170s)
      ...OUTRO_BAR,
    ]),
  },
  {
    id: 'ost_frentic_music',
    title: '☄️ Alerta Frenética 30s (OST Completo)',
    originNote: 'Música oficial de peligro completa (0:32) · 136 BPM · Piano Tiles + Hold',
    bpm: 136,
    instrument: 'SYNTH',
    audioUrl: '/audio/Frentic_Music.wav',
    audioDurationSec: 31.77,
    notes: melody([
      // 0s..11s Opening Assault (24 beats)
      [62, 0.5], [69, 0.5], [74, 0.5], [81, 0.5], [77, 1], [74, 0.5], [69, 0.5],
      [62, 0.5], [65, 0.5], [74, 0.5], [81, 0.5], [77, 1.5, 1.15], [65, 0.5],
      [69, 0.5], [74, 0.5], [81, 0.5], [77, 0.5], [65, 0.5], [62, 0.5], [69, 0.5], [74, 0.5],
      [81, 0.5], [77, 0.5], [69, 0.5], [65, 0.5], [62, 2, 1.5],
      [74, 1], [65, 1], [81, 1], [69, 1], [77, 1], [62, 1],
      [74, 0.5], [77, 0.5], [81, 1], [69, 1], [65, 1],

      // 11s..16s Dramatic Half-Time Plasma Hold (10 beats)
      [74, 1.5, 1.1], [81, 1.5, 1.1], [69, 1], [65, 1], [77, 1.5, 1.1], [62, 1.5, 1.1], [69, 2, 1.4],

      // 16s..24s Second Assault Surge (18 beats)
      [62, 0.5], [74, 0.5], [81, 0.5], [77, 0.5], [69, 0.5], [65, 0.5], [74, 0.5], [81, 0.5],
      [65, 0.5], [69, 0.5], [77, 0.5], [81, 0.5], [74, 1.5, 1.15], [69, 0.5],
      [62, 0.5], [65, 0.5], [69, 0.5], [74, 0.5], [77, 0.5], [81, 0.5], [74, 1],
      [65, 1], [69, 1], [77, 1.5, 1.1], [62, 1],

      // 24s..31.7s Final Climax Cascade & Impact Resolution (16 beats)
      [81, 0.5], [77, 0.5], [74, 0.5], [69, 0.5], [65, 0.5], [62, 0.5], [69, 0.5], [74, 0.5],
      [77, 0.5], [81, 0.5], [74, 0.5], [65, 0.5], [69, 1], [62, 1],
      [74, 1.5, 1.1], [77, 1.5, 1.1], [65, 1.5, 1.1], [81, 3.5, 2.2],
    ]),
  },
];

// Each row is a four-beat bar. Blank lines mark the halfway phrase change.
export const ORIGINAL_METEOR_SONGS: readonly GuidedSong[] = [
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

export const METEOR_SONGS: readonly GuidedSong[] = [
  ...GAME_OST_SONGS,
  ...GUIDED_SONGS,
  ...ORIGINAL_METEOR_SONGS,
];

export function getMeteorSongById(id: string): GuidedSong | null {
  return METEOR_SONGS.find((song) => song.id === id) ?? null;
}
