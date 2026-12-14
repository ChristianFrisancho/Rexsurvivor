export type InstrumentId = 'PIANO' | 'MARIMBA' | 'GUITAR' | 'SYNTH';

export const DUET_PARTNER: Readonly<Record<InstrumentId, InstrumentId>> = {
  PIANO: 'MARIMBA',
  MARIMBA: 'PIANO',
  GUITAR: 'SYNTH',
  SYNTH: 'GUITAR',
};

export interface PianoKeySpec {
  midi: number;
  noteName: string;
  spanishName: string;
  isBlack: boolean;
  whiteIndex: number;
  keyHint: string;
  keyCode: string;
}

const NOTE_NAMES_EN = [
  'C',
  'C#',
  'D',
  'D#',
  'E',
  'F',
  'F#',
  'G',
  'G#',
  'A',
  'A#',
  'B',
] as const;

const NOTE_NAMES_ES = [
  'Do',
  'Do#',
  'Re',
  'Re#',
  'Mi',
  'Fa',
  'Fa#',
  'Sol',
  'Sol#',
  'La',
  'La#',
  'Si',
] as const;

const BLACK_SEMITONES = new Set([1, 3, 6, 8, 10]);

// 25 chromatic keys (2 full octaves + top C): lower octave Z-row + sharps, upper octave Q-row + sharps + O
const KEYBOARD_BINDINGS: { keyHint: string; keyCode: string }[] = [
  { keyHint: 'Z', keyCode: 'KeyZ' },
  { keyHint: 'S', keyCode: 'KeyS' },
  { keyHint: 'X', keyCode: 'KeyX' },
  { keyHint: 'D', keyCode: 'KeyD' },
  { keyHint: 'C', keyCode: 'KeyC' },
  { keyHint: 'V', keyCode: 'KeyV' },
  { keyHint: 'G', keyCode: 'KeyG' },
  { keyHint: 'B', keyCode: 'KeyB' },
  { keyHint: 'H', keyCode: 'KeyH' },
  { keyHint: 'N', keyCode: 'KeyN' },
  { keyHint: 'J', keyCode: 'KeyJ' },
  { keyHint: 'M', keyCode: 'KeyM' },
  { keyHint: 'Q', keyCode: 'KeyQ' },
  { keyHint: '2', keyCode: 'Digit2' },
  { keyHint: 'W', keyCode: 'KeyW' },
  { keyHint: '3', keyCode: 'Digit3' },
  { keyHint: 'E', keyCode: 'KeyE' },
  { keyHint: 'R', keyCode: 'KeyR' },
  { keyHint: '5', keyCode: 'Digit5' },
  { keyHint: 'T', keyCode: 'KeyT' },
  { keyHint: '6', keyCode: 'Digit6' },
  { keyHint: 'Y', keyCode: 'KeyY' },
  { keyHint: '7', keyCode: 'Digit7' },
  { keyHint: 'U', keyCode: 'KeyU' },
  { keyHint: 'I', keyCode: 'KeyI' },
];

export function midiToFrequency(midi: number): number {
  return Number((440 * Math.pow(2, (midi - 69) / 12)).toFixed(3));
}

export function buildChromaticKeyboard(baseOctave = 4): PianoKeySpec[] {
  const clampedOctave = Math.max(2, Math.min(6, Math.round(baseOctave)));
  const startMidi = (clampedOctave + 1) * 12; // MIDI 60 = C4 when baseOctave = 4
  const keys: PianoKeySpec[] = [];
  let whiteIdx = 0;

  for (let i = 0; i < KEYBOARD_BINDINGS.length; i++) {
    const midi = startMidi + i;
    const semitone = midi % 12;
    const octave = Math.floor(midi / 12) - 1;
    const isBlack = BLACK_SEMITONES.has(semitone);
    const binding = KEYBOARD_BINDINGS[i];

    keys.push({
      midi,
      noteName: `${NOTE_NAMES_EN[semitone]}${octave}`,
      spanishName: `${NOTE_NAMES_ES[semitone]}${octave}`,
      isBlack,
      whiteIndex: isBlack ? whiteIdx - 1 : whiteIdx,
      keyHint: binding.keyHint,
      keyCode: binding.keyCode,
    });

    if (!isBlack) {
      whiteIdx += 1;
    }
  }
  return keys;
}

export function findKeyByCode(
  keys: readonly PianoKeySpec[],
  code: string,
): PianoKeySpec | null {
  return keys.find((k) => k.keyCode === code) ?? null;
}
