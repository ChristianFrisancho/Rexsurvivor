import { GUIDED_SONGS, type GuidedSong, type GuidedSongNote } from './musicSongs';

type NoteTuple =
  | readonly [midi: number, beats: number]
  | readonly [midi: number, beats: number, holdBeats: number];

function melody(notes: readonly NoteTuple[]): GuidedSongNote[] {
  return notes.map(([midi, beats, holdBeats]) =>
    holdBeats !== undefined ? { midi, beats, holdBeats } : { midi, beats },
  );
}

function withSectionStart(
  notes: readonly NoteTuple[],
  atSec: number,
  bpm: number,
): GuidedSongNote[] {
  return notes.map(([midi, beats, holdBeats], idx) => {
    const base: GuidedSongNote =
      holdBeats !== undefined ? { midi, beats, holdBeats } : { midi, beats };
    return idx === 0 ? { ...base, atSec, bpm } : base;
  });
}

const SWING_LONG = 2 / 3;
const SWING_SHORT = 1 / 3;

// Five clean pitch registers in Oct 4 (C4..A5) mapping 1:1 into Piano Tiles lanes S-D-F-J-K.
// Relaxed 1..2 beat spacing makes every OST chart fluent, readable, and fun to play.
const INTRO_BAR: NoteTuple[] = [
  [60, 2, 1.4], [64, 2, 1.4], [67, 2, 1.4], [72, 2, 1.4],
  [76, 2, 1.4], [72, 1.5], [67, 1.5], [64, 1.5], [60, 1.5],
  [64, 1.5], [67, 1.5], [72, 2, 1.4], [76, 1.5], [72, 1.5],
  [67, 1.5], [64, 1.5], [60, 2, 1.4], [67, 1.5], [72, 1.5],
];

const VERSE_FLOW_A: NoteTuple[] = [
  [60, 1], [64, 1], [67, 1], [72, 1], [76, 1.5, 1.0], [72, 1], [67, 1.5],
  [64, 1], [67, 1], [72, 1.5, 1.0], [76, 1.5], [72, 1], [67, 1], [64, 1],
  [60, 1.5, 1.0], [64, 1], [67, 1], [64, 1], [72, 1.5, 1.0], [67, 1], [60, 1],
  [64, 1], [72, 1], [76, 1.5], [72, 1], [67, 1.5], [64, 1], [60, 1],
];

const VERSE_FLOW_B: NoteTuple[] = [
  [67, 1], [72, 1], [76, 1.5, 1.0], [72, 1], [67, 1.5], [64, 1], [60, 1],
  [64, 1.5, 1.0], [67, 1], [72, 1], [64, 1], [60, 1.5, 1.0], [67, 1], [72, 1],
  [76, 1], [72, 1], [67, 1], [64, 1], [60, 1.5], [64, 1], [72, 1.5, 1.0],
  [76, 1.5, 1.0], [67, 1], [64, 1], [60, 1], [67, 1.5], [72, 1], [64, 1],
];

const CHORUS_GROOVE_A: NoteTuple[] = [
  [76, 1], [72, 1], [67, 1], [76, 1], [72, 1.5, 1.0], [64, 1.5], [60, 1],
  [64, 1], [67, 1], [72, 1], [76, 1], [67, 1.5, 1.0], [64, 1], [60, 1.5],
  [67, 1], [76, 1], [72, 1], [64, 1], [60, 1], [67, 1], [72, 2, 1.4],
  [76, 1], [67, 1], [64, 1], [72, 1], [60, 1.5], [64, 1], [76, 1.5, 1.1],
];

const CHORUS_GROOVE_B: NoteTuple[] = [
  [72, 1], [76, 1], [64, 1], [67, 1], [60, 1.5, 1.0], [72, 1.5], [67, 1],
  [64, 1], [60, 1], [67, 1], [76, 1], [72, 1.5, 1.0], [64, 1], [67, 1.5],
  [60, 1], [64, 1], [72, 1], [76, 1], [67, 1], [64, 1], [72, 2, 1.4],
  [76, 1], [72, 1], [67, 1], [64, 1], [60, 2, 1.5], [67, 1], [72, 1],
];

const BREAK_HOLD_BAR: NoteTuple[] = [
  [60, 2.5, 1.8], [72, 2.5, 1.8], [67, 1.5, 1.1], [76, 1.5, 1.1],
  [64, 2, 1.5], [72, 2, 1.5], [67, 2, 1.5], [76, 2, 1.5],
];

const OUTRO_BAR: NoteTuple[] = [
  [76, 1.5, 1.1], [72, 1.5, 1.1], [67, 1.5, 1.1], [64, 1.5, 1.1],
  [60, 2, 1.5], [67, 1.5, 1.1], [72, 2.5, 1.8],
];

const BASE_OST_TUPLES: readonly NoteTuple[] = [
  ...INTRO_BAR,
  ...VERSE_FLOW_A,
  ...VERSE_FLOW_B,
  ...BREAK_HOLD_BAR,
  ...CHORUS_GROOVE_A,
  ...CHORUS_GROOVE_B,
  ...CHORUS_GROOVE_A,
  ...VERSE_FLOW_A,
  ...BREAK_HOLD_BAR,
  ...CHORUS_GROOVE_B,
  ...OUTRO_BAR,
];

const FRENTIC_WAVE_1_TUPLES: readonly NoteTuple[] = [
  [62, 1], [65, 1], [69, 1], [74, 1], [81, 1.5, 1.0], [74, 1], [69, 1.5],
  [65, 1], [69, 1], [74, 1.5, 1.0], [81, 1], [74, 1], [65, 1], [62, 1.5],
  [69, 1], [74, 1], [81, 1], [74, 1], [65, 1], [62, 1], [69, 2, 1.4],
  [74, 1], [81, 1.5, 1.0], [69, 1], [65, 1], [62, 1], [74, 1.5, 1.0], [65, 1],
  [62, 2, 1.4], [81, 2, 1.4], [74, 2, 1.4], [65, 2, 1.4], [69, 2, 1.4],
  [62, 1], [69, 1], [74, 1], [81, 1], [65, 1.5, 1.0], [69, 1], [74, 1.5],
  [81, 1], [74, 1], [69, 1], [65, 1], [62, 1], [69, 1.5, 1.0], [81, 1.5],
  [74, 1.5, 1.1], [65, 1.5, 1.1], [69, 1.5, 1.1], [62, 1.5, 1.1], [81, 2, 1.4],
];

const FRENTIC_WAVE_2_TUPLES: readonly NoteTuple[] = [
  [81, 1], [74, 1], [69, 1], [65, 1], [62, 1.5, 1.0], [65, 1], [74, 1.5],
  [69, 1], [81, 1.5, 1.0], [74, 1], [65, 1], [62, 1], [69, 1], [74, 1.5],
  [65, 1], [62, 1], [69, 1.5, 1.0], [74, 1], [81, 1], [65, 1], [69, 1.5],
  [74, 1], [65, 1], [62, 1.5, 1.0], [81, 1], [74, 1], [69, 1], [65, 1.5],
  [69, 2, 1.4], [65, 2, 1.4], [81, 2, 1.4], [62, 2, 1.4], [74, 2, 1.4],
  [62, 1], [65, 1], [69, 1], [74, 1], [81, 1], [69, 1.5, 1.0], [65, 1.5],
  [74, 1], [81, 1], [62, 1], [65, 1], [69, 1], [74, 1.5, 1.0], [81, 1.5],
  [65, 1.5, 1.1], [69, 1.5, 1.1], [74, 1.5, 1.1], [62, 1.5, 1.1], [81, 2.5, 1.9],
];

export const GAME_OST_SONGS: readonly GuidedSong[] = [
  {
    id: 'ost_taqueria_frenetica',
    title: '🔥 Combinado: La Taquería + Alerta Frenética',
    originNote: 'Modo Combinado Completo (3:56) · La Taquería (2:52) + Alerta Frenética (1:04)',
    difficultyLabel: 'Combinado · 3:56',
    bpm: 106,
    instrument: 'MARIMBA',
    audioUrl: '/audio/Base_Music.wav',
    audioDurationSec: 236.06,
    audioSegments: [
      { url: '/audio/Base_Music.wav', durationSec: 172.52, label: 'Acto 1 · La Taquería Jurásica' },
      { url: '/audio/Frentic_Music.wav', durationSec: 31.77, label: 'Acto 2 · ¡Alerta Frenética!' },
      { url: '/audio/Frentic_Music.wav', durationSec: 31.77, label: 'Acto Final · ¡Lluvia de Meteoritos!' },
    ],
    notes: [
      ...melody(BASE_OST_TUPLES),
      ...withSectionStart(FRENTIC_WAVE_1_TUPLES, 173.0, 136),
      ...withSectionStart(FRENTIC_WAVE_2_TUPLES, 204.77, 136),
    ],
  },
  {
    id: 'ost_base_music',
    title: '🦖 La Taquería Jurásica (OST Completo)',
    originNote: 'Música oficial completa (2:52) · 106 BPM · Modo Fácil y Fluido',
    difficultyLabel: 'Fácil · 2:52',
    bpm: 106,
    instrument: 'MARIMBA',
    audioUrl: '/audio/Base_Music.wav',
    audioDurationSec: 172.52,
    audioSegments: [
      { url: '/audio/Base_Music.wav', durationSec: 172.52, label: 'La Taquería Jurásica' },
    ],
    notes: melody(BASE_OST_TUPLES),
  },
  {
    id: 'ost_frentic_music',
    title: '☄️ Alerta Frenética (OST Completo)',
    originNote: 'Música oficial de peligro completa (1:04 · 2 Oleadas) · 136 BPM',
    difficultyLabel: 'Medio · 1:04',
    bpm: 136,
    instrument: 'SYNTH',
    audioUrl: '/audio/Frentic_Music.wav',
    audioDurationSec: 63.54,
    audioSegments: [
      { url: '/audio/Frentic_Music.wav', durationSec: 31.77, label: 'Oleada 1 · Alerta Frenética' },
      { url: '/audio/Frentic_Music.wav', durationSec: 31.77, label: 'Oleada Final · Extinción' },
    ],
    notes: [
      ...melody(FRENTIC_WAVE_1_TUPLES),
      ...withSectionStart(FRENTIC_WAVE_2_TUPLES, 32.21, 136),
    ],
  },
];

// Each row is a four-beat bar. Blank lines mark the halfway phrase change.
export const ORIGINAL_METEOR_SONGS: readonly GuidedSong[] = [
  {
    id: 'luna_de_sal',
    title: 'Luna de sal',
    originNote: 'Composición original · Balada de piano · 84 BPM',
    difficultyLabel: 'Fácil · 0:23',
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
    difficultyLabel: 'Fácil · 0:19',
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
    difficultyLabel: 'Medio · 0:16',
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
    difficultyLabel: 'Desafío · 0:13',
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
    difficultyLabel: 'Fácil · 0:20',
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
