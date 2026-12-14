import { describe, expect, it } from 'vitest';
import { buildMeteorChart, RHYTHM_KEYS } from '../../src/domain/meteorRhythm';
import {
  GAME_OST_SONGS,
  getMeteorSongById,
  METEOR_SONGS,
  ORIGINAL_METEOR_SONGS,
} from '../../src/domain/meteorSongs';
import { getSongAudioSegments, GUIDED_SONGS } from '../../src/domain/musicSongs';
import { DUET_PARTNER } from '../../src/domain/musicStudioLogic';

describe('Meteoritos & Full OST song catalog', () => {
  it('places Combined, Base OST, and 1-min Frentic OST first, removes old songs, and resolves IDs', () => {
    expect(GAME_OST_SONGS).toHaveLength(3);
    expect(GAME_OST_SONGS.map((s) => s.id)).toEqual([
      'ost_taqueria_frenetica',
      'ost_base_music',
      'ost_frentic_music',
    ]);
    expect(getSongAudioSegments(GAME_OST_SONGS[0]).map((s) => s.url)).toEqual([
      '/audio/Base_Music.wav',
      '/audio/Frentic_Music.wav',
      '/audio/Frentic_Music.wav',
    ]);
    expect(GAME_OST_SONGS[0].audioDurationSec).toBeCloseTo(236.06, 1);
    expect(getSongAudioSegments(GAME_OST_SONGS[1]).map((s) => s.url)).toEqual([
      '/audio/Base_Music.wav',
    ]);
    expect(getSongAudioSegments(GAME_OST_SONGS[2]).map((s) => s.url)).toEqual([
      '/audio/Frentic_Music.wav',
      '/audio/Frentic_Music.wav',
    ]);
    expect(GAME_OST_SONGS[2].audioDurationSec).toBeCloseTo(63.54, 1);

    expect(
      METEOR_SONGS.some((s) => s.id === 'furia_jurasica' || s.id === 'tocata_bach'),
    ).toBe(false);
    expect(
      GUIDED_SONGS.some((s) => s.id === 'furia_jurasica' || s.id === 'tocata_bach'),
    ).toBe(false);

    expect(METEOR_SONGS.slice(0, GAME_OST_SONGS.length)).toEqual(GAME_OST_SONGS);
    expect(
      METEOR_SONGS.slice(GAME_OST_SONGS.length, GAME_OST_SONGS.length + GUIDED_SONGS.length),
    ).toEqual(GUIDED_SONGS);

    expect(new Set(METEOR_SONGS.map(({ id }) => id)).size).toBe(METEOR_SONGS.length);
    for (const song of METEOR_SONGS) {
      expect(getMeteorSongById(song.id)).toBe(song);
    }
    expect(getMeteorSongById('missing_song')).toBeNull();
  });

  it('charts all full-length OST tracks across 5 balanced lanes with accessible spacing and holds', () => {
    for (const song of GAME_OST_SONGS) {
      const chart = buildMeteorChart(song);
      expect(chart.length).toBeGreaterThanOrEqual(40);
      expect(chart.some((m) => m.holdDuration > 0)).toBe(true);
      const lastEnd = Math.max(...chart.map((m) => m.endTime));
      expect(lastEnd).toBeGreaterThan((song.audioDurationSec ?? 0) * 0.92);

      for (let i = 1; i < chart.length; i++) {
        expect(chart[i].time - chart[i - 1].time).toBeGreaterThanOrEqual(0.25);
      }

      const lanes = chart.map(({ lane }) => lane);
      for (const lane of RHYTHM_KEYS.keys()) {
        const share = lanes.filter((l) => l === lane).length / lanes.length;
        expect(share).toBeGreaterThanOrEqual(0.12);
        expect(share).toBeLessThanOrEqual(0.32);
      }
      expect(lanes.join('')).not.toMatch(/(.)\1{3}/);
    }
  });

  it('retains five original charts with distinct tempos and rhythms across all instruments', () => {
    expect(ORIGINAL_METEOR_SONGS).toHaveLength(5);
    expect(new Set(ORIGINAL_METEOR_SONGS.map(({ bpm }) => bpm)).size).toBe(
      ORIGINAL_METEOR_SONGS.length,
    );
    expect(new Set(ORIGINAL_METEOR_SONGS.map(({ instrument }) => instrument))).toEqual(
      new Set(Object.keys(DUET_PARTNER)),
    );
    const rhythms = ORIGINAL_METEOR_SONGS.map(({ notes }) =>
      notes.map(({ beats }) => beats).join(','),
    );
    expect(new Set(rhythms).size).toBe(ORIGINAL_METEOR_SONGS.length);
  });

  for (const song of ORIGINAL_METEOR_SONGS) {
    it(`${song.title} has two distinct four-bar phrases and uses all 5 lanes`, () => {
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
        expect(share).toBeGreaterThanOrEqual(0.05);
        expect(share).toBeLessThanOrEqual(0.36);
      }
      expect(lanes.join('')).not.toMatch(/(.)\1{3}/);
    });
  }
});
