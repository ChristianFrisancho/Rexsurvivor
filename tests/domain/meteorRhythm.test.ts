import { describe, expect, it } from 'vitest';
import { buildMeteorChart, MeteorRhythm } from '../../src/domain/meteorRhythm';
import { GUIDED_SONGS, type GuidedSong } from '../../src/domain/musicSongs';

const song: GuidedSong = {
  id: 'test',
  title: 'Test',
  originNote: '',
  bpm: 120,
  instrument: 'MARIMBA',
  notes: [60, 64, 67, 72, 67, 64].map((midi, index) => ({ midi, beats: index === 0 ? 0.5 : 1 })),
};

describe('MeteorRhythm', () => {
  it('keeps the original melody and note lengths across the four lanes', () => {
    const chart = buildMeteorChart(song);
    expect(chart.map(({ midi }) => midi)).toEqual(song.notes.map(({ midi }) => midi));
    expect(chart.map(({ lane }) => lane)).toEqual([0, 1, 2, 3, 2, 1]);
    expect(chart.map(({ time }) => time)).toEqual([0.5, 0.75, 1.25, 1.75, 2.25, 2.75]);
    for (const track of GUIDED_SONGS) {
      expect(buildMeteorChart(track).every(({ lane }) => lane >= 0 && lane < 4)).toBe(true);
    }
  });

  it('shows the countdown and brings the first meteor to the strike line on its beat', () => {
    const run = new MeteorRhythm(song);
    expect(run.frame().countdown).toBe(2);
    expect(run.strike(0)).toBeNull();
    expect(run.frame().feedback).toBe('ready');
    run.advance(0.5);
    expect(run.frame().tiles[0]).toMatchObject({ id: 0, lane: 0, progress: 1 });
    expect(run.strike(0)).toBe(60);
    expect(run.frame().tiles.some(({ id }) => id === 0)).toBe(false);
  });

  it('gasps on mistakes without consuming the pending note, and celebrates five consecutive hits', () => {
    const run = new MeteorRhythm(song);
    const chart = buildMeteorChart(song);
    run.advance(chart[0].time);
    expect(run.strike(3)).toBeNull();
    expect(run.frame().feedback).toBe('miss');
    expect(run.frame().feedbackLane).toBe(3);
    for (const note of chart.slice(0, 5)) {
      run.advance(note.time);
      expect(run.strike(note.lane)).toBe(note.midi);
    }
    expect(run.frame()).toMatchObject({ feedback: 'cheer', streak: 5, bestStreak: 5, score: 550 });
    expect(run.frame()).toMatchObject({ crowdCue: 'cheer', crowdCueId: 1 });
    run.advance(chart[5].time + 0.17);
    expect(run.frame()).toMatchObject({ feedback: 'miss', streak: 0, bestStreak: 5, hits: 5 });
    run.advance(chart[5].time + 1);
    expect(run.frame()).toMatchObject({ finished: true, feedback: 'finish', hits: 5, total: 6 });
    expect(run.strike(0)).toBeNull();
  });

  it('only makes the crowd gasp after three consecutive misses and resets on a hit', () => {
    const run = new MeteorRhythm(song);
    run.advance(0.5);
    run.strike(3);
    run.strike(3);
    expect(run.frame().crowdCueId).toBe(0);
    run.strike(0);
    run.advance(0.75);
    run.strike(3);
    run.strike(3);
    expect(run.frame().crowdCueId).toBe(0);
    run.strike(3);
    expect(run.frame()).toMatchObject({ crowdCue: 'gasp', crowdCueId: 1 });
  });

  it('expires all skipped meteors after a slow frame and grades a near hit below a perfect hit', () => {
    const run = new MeteorRhythm(song);
    run.advance(0.61);
    expect(run.strike(0)).toBe(60);
    expect(run.frame().score).toBe(70);
    run.advance(2);
    expect(run.frame()).toMatchObject({ feedback: 'miss', streak: 0, hits: 1 });
    expect(run.frame().tiles.map(({ id }) => id)).toEqual([4, 5]);
  });

  it('reports exactly where the laser hits, and emits no impact when the player misses', () => {
    const run = new MeteorRhythm(song);
    run.advance(0.39);
    const early = run.frame().tiles[0].progress;
    expect(run.strike(2)).toBeNull();
    expect(run.frame().impact).toBeNull();
    expect(run.strike(0)).toBe(60);
    expect(run.frame().impact).toEqual({ lane: 0, progress: early, perfect: false });
    expect(early).toBeLessThan(1);

    run.advance(0.80);
    const late = run.frame().tiles[0].progress;
    expect(run.strike(1)).toBe(64);
    expect(run.frame().impact).toEqual({ lane: 1, progress: late, perfect: true });
    expect(late).toBeGreaterThan(1);
  });

  it('allows the next fast note to be hit on time even if the previous note was skipped', () => {
    const fast: GuidedSong = { ...song, bpm: 150, notes: [{ midi: 60, beats: 0.25 }, { midi: 72, beats: 1 }] };
    const run = new MeteorRhythm(fast);
    run.advance(0.5);
    expect(run.frame().feedback).toBe('miss');
    expect(run.strike(2)).toBe(72);
    expect(run.frame()).toMatchObject({ hits: 1, streak: 1, impact: { lane: 2, perfect: true } });
  });
});
