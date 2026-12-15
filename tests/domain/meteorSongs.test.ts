import { describe, expect, it } from 'vitest';
import { concertMinGap } from '../../src/domain/concertArrangement';
import { buildMeteorChart, MeteorRhythm, RHYTHM_KEYS } from '../../src/domain/meteorRhythm';
import {
  GAME_OST_SONGS,
  getMeteorSongById,
  METEOR_SONGS,
  ORIGINAL_METEOR_SONGS,
  STUDIO_SONGS,
} from '../../src/domain/meteorSongs';
import { getSongAudioSegments, GUIDED_SONGS, songPulse } from '../../src/domain/musicSongs';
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

    expect(STUDIO_SONGS.slice(0, GAME_OST_SONGS.length)).toEqual(GAME_OST_SONGS);
    expect(
      STUDIO_SONGS.slice(GAME_OST_SONGS.length, GAME_OST_SONGS.length + GUIDED_SONGS.length),
    ).toEqual(GUIDED_SONGS);

    expect(new Set(METEOR_SONGS.map(({ id }) => id)).size).toBe(METEOR_SONGS.length);
    for (const song of METEOR_SONGS) {
      expect(getMeteorSongById(song.id)).toBe(song);
    }
    expect(getMeteorSongById('missing_song')).toBeNull();
  });

  it('keeps the original attacks, downbeats and accompaniment with tempo-aware musical spacing', () => {
    for (const song of METEOR_SONGS) {
      const studio = STUDIO_SONGS.find(full => full.id === song.id)!;
      const original = buildMeteorChart(studio);
      const simplified = buildMeteorChart(song);
      expect(simplified.length).toBeLessThanOrEqual(original.length);
      expect(simplified.length).toBeGreaterThanOrEqual(original.length * 0.20);
      const attacks = new Map(original.map(n => [n.time, n]));
      const selected = new Set(simplified.map(n => n.time));
      for (const [i, note] of simplified.entries()) {
        const source = attacks.get(note.time)!;
        expect(note.midi).toBe(source.midi);
        expect(note.lane).toBe(source.lane);
        if (i > 0) {
          expect(note.time - simplified[i - 1].time).toBeGreaterThanOrEqual(concertMinGap(note.bpm) - 0.0001);
          expect(note.time - simplified[i - 1].endTime).toBeGreaterThanOrEqual(0.1599);
        }
      }
      const downbeats = original.filter(note => {
        const beat = songPulse(song, note.time).beat - (song.audioSegments ? 0 : 1);
        return Math.abs(beat - Math.round(beat / 4) * 4) < 0.08;
      });
      expect(downbeats.every(note => selected.has(note.time))).toBe(true);
      if (song.audioSegments) {
        expect(song.audioDurationSec).toBe(studio.audioDurationSec);
        expect(simplified.length).toBeGreaterThanOrEqual(original.length * 0.55);
        expect(simplified.length).toBeLessThan(original.length * 0.85);
      } else {
        const backing = song.accompaniment!.map(note => note.atSec);
        expect([...selected, ...backing].sort((a, b) => a - b)).toEqual(original.map(n => n.time));
      }
    }

    const baseConcert = METEOR_SONGS.find(s => s.id === 'ost_base_music')!;
    const alertConcert = METEOR_SONGS.find(s => s.id === 'ost_frentic_music')!;
    const baseNps = baseConcert.notes.length / baseConcert.audioDurationSec!;
    const alertNps = alertConcert.notes.length / alertConcert.audioDurationSec!;
    expect(baseNps).toBeGreaterThan(1.85);
    expect(alertNps).toBeGreaterThan(baseNps);

    for (const ost of GAME_OST_SONGS) {
      expect(ost.instrument).toBe('PIANO');
      for (const note of ost.notes) {
        expect(note.midi).toBeGreaterThanOrEqual(60);
        expect(note.midi).toBeLessThanOrEqual(84);
        expect(note.bassMidi).toBeGreaterThanOrEqual(41);
        expect(note.bassMidi).toBeLessThanOrEqual(59);
      }
    }
  });

  it('keeps the same reduced notes in every act and accepts a slightly late hit', () => {
    const [mix, base, alert] = METEOR_SONGS;
    const times = (song: typeof mix) => song.notes.map(n => n.atSec!);
    const all = times(mix);
    expect(all.slice(0, base.notes.length)).toEqual(times(base));
    expect(all).toHaveLength(base.notes.length + alert.notes.length);
    times(alert).forEach((time, i) => {
      expect(all[base.notes.length + i]).toBeCloseTo(time + base.audioDurationSec!, 6);
    });
    const run = new MeteorRhythm(mix);
    const first = run.chart[0];
    run.advance(first.time + 0.17);
    expect(run.strike(first.lane)).toMatchObject({ perfect: false });
  });

  it('charts all full-length OST tracks across 5 balanced lanes with accessible spacing and holds', () => {
    for (const song of GAME_OST_SONGS) {
      const chart = buildMeteorChart(song);
      expect(chart.length / song.audioDurationSec!).toBeGreaterThan(2.8);
      expect(chart.some((m) => m.holdDuration > 0)).toBe(true);
      const lastEnd = Math.max(...chart.map((m) => m.endTime));
      expect(lastEnd).toBeGreaterThan((song.audioDurationSec ?? 0) * 0.92);

      for (let i = 1; i < chart.length; i++) {
        expect(chart[i].time - chart[i - 1].time).toBeGreaterThanOrEqual(0.1299);
        if (chart[i].lane === chart[i - 1].lane) {
          expect(chart[i].time - chart[i - 1].time).toBeGreaterThanOrEqual(0.2599);
        }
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

  it('keeps the same attacks, lanes and hold lengths at every playlist boundary', () => {
    const [mix, base, alert] = GAME_OST_SONGS;
    const first = buildMeteorChart(base);
    const second = buildMeteorChart(alert);
    const all = buildMeteorChart(mix);
    expect(all.slice(0, first.length)).toEqual(first);
    expect(all).toHaveLength(first.length + second.length);
    for (const [i, note] of second.entries()) {
      const combined = all[i + first.length];
      expect(combined.time - base.audioDurationSec!).toBeCloseTo(note.time, 6);
      expect(combined.lane).toBe(note.lane);
      expect(combined.holdDuration).toBe(note.holdDuration);
    }
    for (const [i, song] of [base, alert].entries()) {
      const sixteenth = 15 / song.bpm;
      const part = song.audioSegments![0];
      for (const note of buildMeteorChart(song)) {
        const t = note.time % part.durationSec - part.beatOffsetSec!;
        expect(Math.abs(t - Math.round(t / sixteenth) * sixteenth)).toBeLessThan(0.036);
        expect(note.endTime).toBeLessThanOrEqual(song.audioDurationSec!);
      }
      expect(song.bpm).toBe([105, 136][i]);
    }
  });

  it('restarts the dance and lighting pulse on the recorded downbeat of each act', () => {
    const mix = GAME_OST_SONGS[0];
    let start = 0;
    for (const [index, segment] of mix.audioSegments!.entries()) {
      const downbeat = start + segment.beatOffsetSec!;
      const pulse = songPulse(mix, downbeat);
      expect(pulse.index).toBe(index);
      expect(pulse.beat).toBeCloseTo(0, 8);
      expect(songPulse(mix, downbeat + 60 / segment.bpm!).beat).toBeCloseTo(1, 8);
      start += segment.durationSec;
    }
  });

  it('can finish all songs at their intended times, including repeated notes and releases', () => {
    for (const song of METEOR_SONGS) {
      const run = new MeteorRhythm(song);
      for (const note of run.chart) {
        run.advance(note.time);
        const hit = run.strike(note.lane);
        expect(hit, `${song.id} note ${note.id}`).toMatchObject({
          perfect: true, midi: note.midi, time: note.time,
        });
        run.advance(note.endTime);
        run.release(note.lane);
      }
      run.advance(Math.max(song.audioDurationSec ?? 0, run.chart.at(-1)!.endTime) + 1);
      expect(run.frame()).toMatchObject({ hits: song.notes.length, health: 9, finished: true });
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

  it('GAME_OST_SONGS include polyphonic pianoBacking, dynamics, acoustic durations, and consonant harmonyMidis', () => {
    for (const song of GAME_OST_SONGS) {
      const backing = song.pianoBacking ?? [];
      expect(backing.length).toBeGreaterThan(250);
      const maxEnd = (song.audioDurationSec ?? 0) + 0.05;

      for (let i = 0; i < backing.length; i++) {
        const b = backing[i];
        expect(b.midi).toBeGreaterThanOrEqual(36);
        expect(b.midi).toBeLessThanOrEqual(84);
        expect(b.durationSec).toBeGreaterThanOrEqual(0.10);
        expect(b.durationSec).toBeLessThanOrEqual(2.25);
        expect(b.velocity).toBeGreaterThanOrEqual(0.20);
        expect(b.velocity).toBeLessThanOrEqual(0.95);
        expect(b.atSec + b.durationSec).toBeLessThanOrEqual(maxEnd);
        if (i > 0) {
          expect(b.atSec).toBeGreaterThanOrEqual(backing[i - 1].atSec);
        }
      }

      for (const note of song.notes) {
        expect(note.velocity).toBeGreaterThanOrEqual(0.40);
        expect(note.velocity).toBeLessThanOrEqual(0.95);
        expect(note.playDurationSec).toBeGreaterThanOrEqual(0.12);
        expect(note.playDurationSec).toBeLessThanOrEqual(2.25);
        if (note.harmonyMidis) {
          expect(note.harmonyMidis.length).toBeGreaterThan(0);
          expect(note.harmonyMidis.length).toBeLessThanOrEqual(3);
          for (let h = 0; h < note.harmonyMidis.length; h++) {
            const hm = note.harmonyMidis[h];
            expect(hm).toBeGreaterThanOrEqual(36);
            expect(hm).toBeLessThan(note.midi - 1);
            if (h > 0) {
              expect(hm).toBeGreaterThan(note.harmonyMidis[h - 1]);
            }
          }
        }
      }
    }
  });

  it('preserves lighter intro register on La taquería jurásica and concatenated medley backing', () => {
    const base = GAME_OST_SONGS.find((song) => song.id === 'ost_base_music')!;
    const alert = GAME_OST_SONGS.find((song) => song.id === 'ost_frentic_music')!;
    const medley = GAME_OST_SONGS.find((song) => song.id === 'ost_taqueria_frenetica')!;

    const backing = base.pianoBacking ?? [];
    expect(backing.length).toBeGreaterThan(0);
    // Airy intro (first 5 s) stays in a lighter register (no deep sub-bass < MIDI 46),
    // whereas full chorus comping (60..70 s) engages lower-octave bass (< MIDI 46).
    const introSubBass = backing.filter((b) => b.atSec < 5.0 && b.midi < 46);
    const chorusSubBass = backing.filter((b) => b.atSec >= 60.0 && b.atSec < 70.0 && b.midi < 46);
    expect(introSubBass).toEqual([]);
    expect(chorusSubBass.length).toBeGreaterThanOrEqual(4);

    // ost_frentic_music contains [meteor, finale] (2x alert segments); medley contains [taqueria, meteor, finale]
    const medleyBacking = medley.pianoBacking ?? [];
    expect(medleyBacking.length).toBe(backing.length + (alert.pianoBacking?.length ?? 0));
    expect(medleyBacking.slice(0, backing.length)).toEqual(backing);
    expect(medleyBacking[backing.length]?.atSec).toBeGreaterThanOrEqual(
      base.audioDurationSec ?? Number.POSITIVE_INFINITY,
    );
  });

  it('keeps Alerta de impacto slightly eased in concert while eliminating melodic auto-play cuts', () => {
    const baseConcert = METEOR_SONGS.find((song) => song.id === 'ost_base_music')!;
    const alertConcert = METEOR_SONGS.find((song) => song.id === 'ost_frentic_music')!;
    expect(alertConcert.notes.length).toBeLessThanOrEqual(156);
    expect(alertConcert.notes.length / alertConcert.audioDurationSec!).toBeGreaterThan(
      baseConcert.notes.length / baseConcert.audioDurationSec!,
    );

    const alertStudio = GAME_OST_SONGS.find((song) => song.id === 'ost_frentic_music')!;
    const melodicEvents = [
      ...alertStudio.notes.map((n) => ({
        atSec: n.atSec ?? 0,
        dur: n.playDurationSec ?? 0.25,
      })),
      ...(alertStudio.pianoBacking ?? [])
        .filter((b) => b.midi >= 60)
        .map((b) => ({ atSec: b.atSec, dur: b.durationSec })),
    ].sort((a, b) => a.atSec - b.atSec);

    let maxSilenceGap = 0;
    for (let i = 0; i < melodicEvents.length - 1; i++) {
      const silence = melodicEvents[i + 1].atSec - (melodicEvents[i].atSec + melodicEvents[i].dur);
      maxSilenceGap = Math.max(maxSilenceGap, silence);
    }
    expect(maxSilenceGap).toBeLessThan(0.25);
    expect(melodicEvents.some((e) => e.atSec > 14.25 && e.atSec < 14.85)).toBe(true);
    const climbEvents = melodicEvents.filter((e) => e.atSec >= 24.3 && e.atSec <= 26.6);
    for (let i = 0; i < climbEvents.length - 1; i++) {
      expect(climbEvents[i + 1].atSec - (climbEvents[i].atSec + climbEvents[i].dur)).toBeLessThan(0.15);
    }
  });
});

