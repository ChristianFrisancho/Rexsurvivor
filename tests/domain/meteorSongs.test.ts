import { describe, expect, it } from 'vitest';
import { buildMeteorChart, RHYTHM_KEYS } from '../../src/domain/meteorRhythm';
import { getMeteorSongById, METEOR_SONGS } from '../../src/domain/meteorSongs';
import { GUIDED_SONGS } from '../../src/domain/musicSongs';
import { DUET_PARTNER } from '../../src/domain/musicStudioLogic';

const originalSongs = METEOR_SONGS.slice(GUIDED_SONGS.length);

describe('Meteoritos song catalog', () => {
  it('keeps all guided songs and resolves every chart by its unique ID', () => {
    expect(METEOR_SONGS.slice(0, GUIDED_SONGS.length)).toEqual(GUIDED_SONGS);
    expect(new Set(METEOR_SONGS.map(({ id }) => id)).size).toBe(METEOR_SONGS.length);
    for (const song of METEOR_SONGS) {
      expect(getMeteorSongById(song.id)).toBe(song);
    }
    expect(getMeteorSongById('missing_song')).toBeNull();
  });

  it('adds five charts with different tempos and rhythms across all instruments', () => {
    expect(originalSongs).toHaveLength(5);
    expect(new Set(originalSongs.map(({ bpm }) => bpm)).size).toBe(originalSongs.length);
    expect(new Set(originalSongs.map(({ instrument }) => instrument))).toEqual(
      new Set(Object.keys(DUET_PARTNER)),
    );
    const rhythms = originalSongs.map(({ notes }) => notes.map(({ beats }) => beats).join(','));
    expect(new Set(rhythms).size).toBe(originalSongs.length);
  });

  for (const song of originalSongs) {
    it(`${song.title} has two distinct four-bar phrases and uses all lanes`, () => {
      let beatsElapsed = 0;
      let secondPhraseIndex = -1;
      const chart = buildMeteorChart(song);
      for (const [index, { midi, beats }] of song.notes.entries()) {
        expect(Number.isInteger(midi)).toBe(true);
        expect(midi).toBeGreaterThanOrEqual(60);
        expect(midi).toBeLessThanOrEqual(84);
        expect(Number.isFinite(beats)).toBe(true);
        expect(beats).toBeGreaterThan(0);
        if (Math.abs(beatsElapsed - 16) < 1e-6) secondPhraseIndex = index;
        beatsElapsed += beats;
      }
      expect(beatsElapsed).toBeCloseTo(32);
      expect(secondPhraseIndex).toBeGreaterThan(0);

      const lanes = chart.map(({ lane }) => lane);
      expect(lanes.slice(0, secondPhraseIndex)).not.toEqual(lanes.slice(secondPhraseIndex));
      for (const lane of RHYTHM_KEYS.keys()) {
        const share = lanes.filter((hitLane) => hitLane === lane).length / lanes.length;
        expect(share).toBeGreaterThanOrEqual(0.12);
        expect(share).toBeLessThanOrEqual(0.4);
      }
      expect(lanes.join('')).not.toMatch(/(.)\1{3}/);
    });
  }
});
