import { describe, expect, it } from 'vitest';
import {
  buildMeteorChart,
  MAX_RHYTHM_HEALTH,
  MeteorRhythm,
  RHYTHM_KEYS,
} from '../../src/domain/meteorRhythm';
import { GUIDED_SONGS, type GuidedSong } from '../../src/domain/musicSongs';

const song: GuidedSong = {
  id: 'test',
  title: 'Test',
  originNote: '',
  bpm: 120,
  instrument: 'MARIMBA',
  notes: [
    { midi: 60, beats: 0.5 },
    { midi: 64, beats: 1 },
    { midi: 67, beats: 1 },
    { midi: 71, beats: 1 },
    { midi: 72, beats: 1 },
    { midi: 64, beats: 1 },
  ],
};

describe('MeteorRhythm (5-lane Piano Tiles + Hold + 9-HP)', () => {
  it('maps notes across all five Piano Tiles lanes and supports all guided songs', () => {
    expect(RHYTHM_KEYS).toEqual(['KeyS', 'KeyD', 'KeyF', 'KeyJ', 'KeyK']);
    const chart = buildMeteorChart(song);
    expect(chart.map(({ midi }) => midi)).toEqual(song.notes.map(({ midi }) => midi));
    expect(chart.map(({ lane }) => lane)).toEqual([0, 1, 2, 3, 4, 1]);
    expect(chart.map(({ time }) => time)).toEqual([0.5, 0.75, 1.25, 1.75, 2.25, 2.75]);
    for (const track of GUIDED_SONGS) {
      expect(
        buildMeteorChart(track).every(({ lane }) => lane >= 0 && lane < RHYTHM_KEYS.length),
      ).toBe(true);
    }
  });

  it('shows countdown, spawns tiles cleanly, and starts with 9 meteorite shield HP', () => {
    const run = new MeteorRhythm(song);
    expect(run.frame().countdown).toBe(2);
    expect(run.frame().health).toBe(MAX_RHYTHM_HEALTH);
    expect(run.frame().maxHealth).toBe(9);
    expect(run.strike(0)).toBeNull();
    expect(run.frame().feedback).toBe('ready');

    run.advance(0.5);
    expect(run.frame().tiles[0]).toMatchObject({ id: 0, lane: 0, progress: 1, isHold: false });
    expect(run.strike(0)).toMatchObject({ midi: 60, isHold: false, perfect: true, meteorId: 0 });
    expect(run.frame().tiles.some(({ id }) => id === 0)).toBe(false);
  });

  it('tracks sustained hold notes, accepts >=65% release, and penalizes very short release', () => {
    const holdSong: GuidedSong = {
      ...song,
      bpm: 120,
      notes: [
        { midi: 60, beats: 2, holdBeats: 1.5 }, // t=0.5s, endTime=1.25s (holdDuration=0.75s)
        { midi: 72, beats: 1 }, // t=1.5s
      ],
    };
    const run = new MeteorRhythm(holdSong);
    run.advance(0.5);
    const hit = run.strike(0);
    expect(hit).toEqual({ midi: 60, isHold: true, perfect: true, meteorId: 0 });
    expect(run.frame().activeHoldLanes).toEqual([0]);
    expect(run.frame().feedback).toBe('hold');
    expect(run.frame().tiles[0]).toMatchObject({ id: 0, isHold: true, holding: true });

    // Hold halfway and gain hold tick points
    run.advance(0.9);
    expect(run.frame().score).toBeGreaterThan(100);
    expect(run.frame().tiles[0].holdRatio).toBeGreaterThan(0.4);

    // Complete hold past tail end
    run.advance(1.22);
    expect(run.frame().activeHoldLanes).toEqual([]);
    expect(run.frame().score).toBeGreaterThanOrEqual(210);
    expect(run.frame().feedback).toBe('hit');

    // Holding >= 65% completes gracefully on release
    const runGenerous = new MeteorRhythm(holdSong);
    runGenerous.advance(0.5);
    runGenerous.strike(0);
    runGenerous.advance(1.0); // 0.5 / 0.75 = 66.7%
    runGenerous.release(0);
    expect(runGenerous.frame().streak).toBe(1);
    expect(runGenerous.frame().feedback).toBe('hit');

    // Very early release (<25%) resets streak without losing HP
    const runEarly = new MeteorRhythm(holdSong);
    runEarly.advance(0.5);
    runEarly.strike(0);
    runEarly.advance(0.65);
    runEarly.release(0);
    expect(runEarly.frame().activeHoldLanes).toEqual([]);
    expect(runEarly.frame().streak).toBe(0);
    expect(runEarly.frame().health).toBe(9);
  });

  it('loses 1 HP per meteorite crash and defeats at 9 meteorite impacts while wrong taps spare HP', () => {
    const ninePlusOneSong: GuidedSong = {
      ...song,
      bpm: 120,
      notes: Array.from({ length: 10 }, (_, idx) => ({
        midi: 60 + (idx % 5) * 3,
        beats: 1,
      })),
    };
    const run = new MeteorRhythm(ninePlusOneSong);
    run.advance(0.5);

    // Tapping empty lane resets streak without losing HP
    run.strike(4);
    expect(run.frame().feedback).toBe('miss');
    expect(run.frame().health).toBe(9);

    // Missing first 8 falling notes leaves 1 HP alive (HIT_WINDOW is 0.30, lane nearest is 0.5*5/2 = 1.25s)
    for (let i = 0; i < 8; i++) {
      run.advance(0.5 + i * 0.5 + 0.35);
    }
    expect(run.frame()).toMatchObject({
      health: 1,
      meteorsCrashed: 8,
      defeated: false,
      finished: false,
      feedback: 'crash',
    });

    // Missing the 9th meteorite triggers defeat
    run.advance(0.5 + 8 * 0.5 + 0.35);
    expect(run.frame()).toMatchObject({
      health: 0,
      meteorsCrashed: 9,
      defeated: true,
      finished: true,
      feedback: 'defeat',
    });
    expect(run.strike(4)).toBeNull();
  });

  it('tracks multi-segment phase labels and mid-song BPM switches accurately', () => {
    const combined: GuidedSong = {
      id: 'combined_test',
      title: 'Combined Test',
      originNote: '',
      bpm: 100,
      instrument: 'MARIMBA',
      audioDurationSec: 20,
      audioSegments: [
        { url: '/audio/Base_Music.wav', durationSec: 10, label: 'Acto 1' },
        { url: '/audio/Frentic_Music.wav', durationSec: 10, label: 'Acto 2' },
      ],
      notes: [
        { midi: 60, beats: 1 },
        { midi: 67, beats: 1, atSec: 10.5, bpm: 140 },
      ],
    };
    const chart = buildMeteorChart(combined);
    expect(chart[0]).toMatchObject({ time: 0.6, bpm: 100 });
    expect(chart[1]).toMatchObject({ time: 10.5, bpm: 140 });

    const run = new MeteorRhythm(combined);
    run.advance(1.0);
    expect(run.frame()).toMatchObject({ phaseIndex: 0, phaseLabel: 'Acto 1', activeBpm: 100 });
    run.advance(10.6);
    expect(run.frame()).toMatchObject({ phaseIndex: 1, phaseLabel: 'Acto 2', activeBpm: 140 });
  });

  it('celebrates five consecutive hits and respects audioDurationSec before finishing', () => {
    const timedSong: GuidedSong = {
      ...song,
      audioUrl: '/audio/Test.wav',
      audioDurationSec: 5.0,
    };
    const run = new MeteorRhythm(timedSong);
    const chart = buildMeteorChart(timedSong);
    for (const note of chart) {
      run.advance(note.time);
      expect(run.strike(note.lane)).toMatchObject({ midi: note.midi });
    }
    expect(run.frame()).toMatchObject({
      hits: 6,
      streak: 6,
      bestStreak: 6,
      feedback: 'hit',
      finished: false,
    });
    // Still holds until full song duration finishes
    run.advance(4.2);
    expect(run.frame().finished).toBe(false);
    run.advance(5.05);
    expect(run.frame()).toMatchObject({ finished: true, defeated: false, feedback: 'finish' });
  });
});
