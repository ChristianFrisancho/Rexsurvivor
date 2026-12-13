import type { InstrumentId } from './musicStudioLogic';

export interface GuidedSongNote {
  midi: number;
  beats: number;
}

export interface GuidedSong {
  id: string;
  title: string;
  originNote: string;
  bpm: number;
  instrument: InstrumentId;
  notes: GuidedSongNote[];
}

// All songs below use notes strictly within MIDI 60..84 (C4..C6) so players can
// play every note directly in default Oct 4 without shifting octaves.
export const GUIDED_SONGS: readonly GuidedSong[] = [
  {
    id: 'furia_jurasica',
    title: '🔥 Furia Jurásica',
    originNote: 'Original 100% libre de copyright',
    bpm: 136,
    instrument: 'PIANO',
    notes: [
      // "pim pim pim pim pim pum" staccato motif in D minor
      { midi: 74, beats: 0.5 }, // D5
      { midi: 74, beats: 0.5 }, // D5
      { midi: 74, beats: 0.5 }, // D5
      { midi: 74, beats: 0.5 }, // D5
      { midi: 74, beats: 0.5 }, // D5
      { midi: 72, beats: 0.5 }, // C5
      { midi: 74, beats: 0.5 }, // D5
      { midi: 76, beats: 0.5 }, // E5
      { midi: 74, beats: 1.0 }, // D5
      // Epic soaring answer
      { midi: 77, beats: 1.0 }, // F5
      { midi: 76, beats: 1.0 }, // E5
      { midi: 74, beats: 0.5 }, // D5
      { midi: 74, beats: 0.5 }, // D5
      { midi: 72, beats: 0.5 }, // C5
      { midi: 74, beats: 0.5 }, // D5
      { midi: 79, beats: 1.0 }, // G5
      { midi: 77, beats: 0.5 }, // F5
      { midi: 76, beats: 0.5 }, // E5
      { midi: 74, beats: 1.0 }, // D5
      // Climax cascade
      { midi: 81, beats: 0.5 }, // A5
      { midi: 79, beats: 0.5 }, // G5
      { midi: 77, beats: 0.5 }, // F5
      { midi: 76, beats: 0.5 }, // E5
      { midi: 74, beats: 1.5 }, // D5
    ],
  },
  {
    id: 'himno_meteorito',
    title: '🌋 Himno del Meteorito',
    originNote: 'Original 100% libre de copyright',
    bpm: 108,
    instrument: 'SYNTH',
    notes: [
      { midi: 69, beats: 1.0 }, // A4
      { midi: 72, beats: 1.0 }, // C5
      { midi: 76, beats: 1.5 }, // E5
      { midi: 74, beats: 0.5 }, // D5
      { midi: 72, beats: 1.0 }, // C5
      { midi: 71, beats: 1.0 }, // B4
      { midi: 69, beats: 1.5 }, // A4
      { midi: 67, beats: 0.5 }, // G4
      { midi: 69, beats: 1.0 }, // A4
      { midi: 72, beats: 1.0 }, // C5
      { midi: 77, beats: 1.5 }, // F5
      { midi: 76, beats: 0.5 }, // E5
      { midi: 74, beats: 1.0 }, // D5
      { midi: 72, beats: 1.0 }, // C5
      { midi: 76, beats: 2.0 }, // E5
      { midi: 81, beats: 2.0 }, // A5
    ],
  },
  {
    id: 'tocata_bach',
    title: '🏛️ Tocata en Re Menor',
    originNote: 'J.S. Bach (1704 · Dominio Público)',
    bpm: 120,
    instrument: 'PIANO',
    notes: [
      { midi: 81, beats: 0.4 }, // A5
      { midi: 79, beats: 0.4 }, // G5
      { midi: 81, beats: 1.2 }, // A5
      { midi: 79, beats: 0.45 }, // G5
      { midi: 77, beats: 0.45 }, // F5
      { midi: 76, beats: 0.45 }, // E5
      { midi: 74, beats: 0.45 }, // D5
      { midi: 73, beats: 0.8 }, // C#5
      { midi: 74, beats: 1.4 }, // D5
      { midi: 69, beats: 0.4 }, // A4
      { midi: 67, beats: 0.4 }, // G4
      { midi: 69, beats: 1.2 }, // A4
      { midi: 64, beats: 0.5 }, // E4
      { midi: 65, beats: 0.5 }, // F4
      { midi: 61, beats: 0.5 }, // C#4
      { midi: 62, beats: 1.5 }, // D4
    ],
  },
  {
    id: 'duelo_jefe_final',
    title: '🧠 Duelo de Jefe Final',
    originNote: 'Original 100% libre de copyright · Estilo Boss Arcade',
    bpm: 158,
    instrument: 'SYNTH',
    notes: [
      // Syncopated 158 BPM original arcade boss riff in D minor
      { midi: 62, beats: 0.5 }, // D4
      { midi: 69, beats: 0.5 }, // A4
      { midi: 74, beats: 0.75 }, // D5
      { midi: 72, beats: 0.25 }, // C5
      { midi: 70, beats: 0.5 }, // Bb4
      { midi: 69, beats: 0.5 }, // A4
      { midi: 67, beats: 0.5 }, // G4
      { midi: 69, beats: 0.5 }, // A4

      { midi: 65, beats: 0.5 }, // F4
      { midi: 69, beats: 0.5 }, // A4
      { midi: 74, beats: 0.75 }, // D5
      { midi: 76, beats: 0.25 }, // E5
      { midi: 77, beats: 0.5 }, // F5
      { midi: 76, beats: 0.5 }, // E5
      { midi: 74, beats: 0.5 }, // D5
      { midi: 73, beats: 0.5 }, // C#5

      // Rapid chromatic boss escalation
      { midi: 74, beats: 0.25 }, // D5
      { midi: 75, beats: 0.25 }, // D#5
      { midi: 76, beats: 0.25 }, // E5
      { midi: 77, beats: 0.25 }, // F5
      { midi: 79, beats: 0.75 }, // G5
      { midi: 77, beats: 0.25 }, // F5
      { midi: 76, beats: 0.5 }, // E5
      { midi: 74, beats: 0.5 }, // D5
      { midi: 72, beats: 0.5 }, // C5
      { midi: 74, beats: 0.5 }, // D5

      // Heroic high climax
      { midi: 81, beats: 0.75 }, // A5
      { midi: 79, beats: 0.25 }, // G5
      { midi: 77, beats: 0.5 }, // F5
      { midi: 76, beats: 0.5 }, // E5
      { midi: 74, beats: 0.5 }, // D5
      { midi: 76, beats: 0.5 }, // E5
      { midi: 77, beats: 0.5 }, // F5
      { midi: 81, beats: 0.5 }, // A5
      { midi: 84, beats: 1.5 }, // C6
    ],
  },
  {
    id: 'super_jefe_colosal',
    title: 'Música Épica',
    originNote: 'Original 100% libre de copyright · Batalla Épica 168 BPM',
    bpm: 168,
    instrument: 'SYNTH',
    notes: [
      // Phase 1: Driving C-harmonic-minor arcade boss ostinato
      { midi: 60, beats: 0.5 }, // C4
      { midi: 67, beats: 0.5 }, // G4
      { midi: 72, beats: 0.5 }, // C5
      { midi: 75, beats: 0.5 }, // Eb5
      { midi: 74, beats: 0.5 }, // D5
      { midi: 71, beats: 0.5 }, // B4
      { midi: 72, beats: 0.5 }, // C5
      { midi: 67, beats: 0.5 }, // G4

      { midi: 68, beats: 0.5 }, // Ab4
      { midi: 75, beats: 0.5 }, // Eb5
      { midi: 74, beats: 0.5 }, // D5
      { midi: 72, beats: 0.5 }, // C5
      { midi: 71, beats: 0.5 }, // B4
      { midi: 67, beats: 0.5 }, // G4
      { midi: 71, beats: 0.5 }, // B4
      { midi: 74, beats: 0.5 }, // D5

      // Phase 2: Frantic syncopated boss duel
      { midi: 72, beats: 0.75 }, // C5
      { midi: 75, beats: 0.25 }, // Eb5
      { midi: 79, beats: 0.5 }, // G5
      { midi: 80, beats: 0.5 }, // Ab5
      { midi: 79, beats: 0.5 }, // G5
      { midi: 77, beats: 0.5 }, // F5
      { midi: 75, beats: 0.5 }, // Eb5
      { midi: 74, beats: 0.5 }, // D5

      { midi: 75, beats: 0.75 }, // Eb5
      { midi: 74, beats: 0.25 }, // D5
      { midi: 72, beats: 0.5 }, // C5
      { midi: 71, beats: 0.5 }, // B4
      { midi: 72, beats: 0.5 }, // C5
      { midi: 74, beats: 0.5 }, // D5
      { midi: 75, beats: 0.5 }, // Eb5
      { midi: 79, beats: 0.5 }, // G5

      // Phase 3: Chromatic & diminished adrenaline overload
      { midi: 77, beats: 0.25 }, // F5
      { midi: 78, beats: 0.25 }, // F#5
      { midi: 79, beats: 0.25 }, // G5
      { midi: 80, beats: 0.25 }, // Ab5
      { midi: 79, beats: 0.5 }, // G5
      { midi: 77, beats: 0.5 }, // F5

      { midi: 75, beats: 0.25 }, // Eb5
      { midi: 76, beats: 0.25 }, // E5
      { midi: 77, beats: 0.25 }, // F5
      { midi: 79, beats: 0.25 }, // G5
      { midi: 77, beats: 0.5 }, // F5
      { midi: 75, beats: 0.5 }, // Eb5

      { midi: 74, beats: 0.5 }, // D5
      { midi: 77, beats: 0.5 }, // F5
      { midi: 80, beats: 0.5 }, // Ab5
      { midi: 83, beats: 0.5 }, // B5

      // Phase 4: Explosive Super-Boss Climax
      { midi: 84, beats: 0.75 }, // C6
      { midi: 83, beats: 0.25 }, // B5
      { midi: 84, beats: 0.5 }, // C6
      { midi: 79, beats: 0.5 }, // G5
      { midi: 80, beats: 0.5 }, // Ab5
      { midi: 79, beats: 0.5 }, // G5
      { midi: 77, beats: 0.5 }, // F5
      { midi: 75, beats: 0.5 }, // Eb5

      { midi: 74, beats: 0.5 }, // D5
      { midi: 79, beats: 0.5 }, // G5
      { midi: 83, beats: 0.5 }, // B5
      { midi: 74, beats: 0.5 }, // D5
      { midi: 72, beats: 0.5 }, // C5
      { midi: 79, beats: 0.5 }, // G5
      { midi: 84, beats: 1.5 }, // C6
    ],
  },
];

export function getGuidedSongById(id: string): GuidedSong | null {
  return GUIDED_SONGS.find((s) => s.id === id) ?? null;
}

export interface GuidedStepOutcome {
  matched: boolean;
  nextIndex: number;
  completed: boolean;
}

export function evaluateGuidedStep(
  song: GuidedSong,
  currentIndex: number,
  playedMidi: number,
): GuidedStepOutcome {
  if (song.notes.length === 0) {
    return { matched: false, nextIndex: 0, completed: false };
  }
  const safeIdx = Math.max(0, Math.min(song.notes.length - 1, currentIndex));
  const expected = song.notes[safeIdx].midi;
  if (playedMidi !== expected) {
    return { matched: false, nextIndex: safeIdx, completed: false };
  }
  const next = safeIdx + 1;
  if (next >= song.notes.length) {
    return { matched: true, nextIndex: 0, completed: true };
  }
  return { matched: true, nextIndex: next, completed: false };
}
