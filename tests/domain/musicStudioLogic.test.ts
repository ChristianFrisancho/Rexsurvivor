import { describe, expect, it } from 'vitest';
import {
  buildChromaticKeyboard,
  findKeyByCode,
  midiToFrequency,
} from '../../src/domain/musicStudioLogic';
import {
  evaluateGuidedStep,
  GUIDED_SONGS,
} from '../../src/domain/musicSongs';

describe('musicStudioLogic', () => {
  it('computes accurate equal-tempered frequencies for real musical notes', () => {
    expect(midiToFrequency(69)).toBeCloseTo(440, 3); // A4
    expect(midiToFrequency(60)).toBeCloseTo(261.626, 2); // C4
    expect(midiToFrequency(72)).toBeCloseTo(523.251, 2); // C5
    expect(midiToFrequency(81)).toBeCloseTo(880, 3); // A5 = 2 * A4
  });

  it('builds a 25-key 2-octave chromatic keyboard with 15 white and 10 black keys', () => {
    const keys = buildChromaticKeyboard(4);
    expect(keys).toHaveLength(25);
    expect(keys.filter((k) => !k.isBlack)).toHaveLength(15);
    expect(keys.filter((k) => k.isBlack)).toHaveLength(10);
    expect(keys[0].noteName).toBe('C4');
    expect(keys[0].spanishName).toBe('Do4');
    expect(keys[24].noteName).toBe('C6');
    expect(keys[24].spanishName).toBe('Do6');
  });

  it('maps physical keyboard codes cleanly to chromatic notes and supports octave shifting', () => {
    const oct3 = buildChromaticKeyboard(3);
    const keyZ = findKeyByCode(oct3, 'KeyZ');
    const keyS = findKeyByCode(oct3, 'KeyS');
    expect(keyZ?.noteName).toBe('C3');
    expect(keyS?.noteName).toBe('C#3');
    expect(keyS?.isBlack).toBe(true);
    expect(findKeyByCode(oct3, 'ArrowUp')).toBeNull();
  });

  it('keeps all copyright-free guided songs within Oct 4 keyboard range and advances steps cleanly', () => {
    for (const song of GUIDED_SONGS) {
      expect(song.notes.length).toBeGreaterThanOrEqual(10);
      for (const n of song.notes) {
        expect(n.midi).toBeGreaterThanOrEqual(60);
        expect(n.midi).toBeLessThanOrEqual(84);
      }
    }

    const epic = GUIDED_SONGS[0];
    const miss = evaluateGuidedStep(epic, 0, epic.notes[0].midi + 1);
    expect(miss).toEqual({ matched: false, nextIndex: 0, completed: false });

    const hit = evaluateGuidedStep(epic, 0, epic.notes[0].midi);
    expect(hit).toEqual({ matched: true, nextIndex: 1, completed: false });

    const lastIdx = epic.notes.length - 1;
    const finish = evaluateGuidedStep(epic, lastIdx, epic.notes[lastIdx].midi);
    expect(finish).toEqual({ matched: true, nextIndex: 0, completed: true });
  });
});
