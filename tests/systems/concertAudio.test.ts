import { afterEach, expect, it, vi } from 'vitest';
import { audioSystem } from '../../src/systems/AudioSystem';

class Recording {
  static tracks: Recording[] = [];
  currentTime = 0;
  paused = true;
  ended = false;
  volume = 1;
  onended: (() => void) | null = null;
  constructor(readonly src: string) {
    Recording.tracks.push(this);
  }
  play() {
    this.paused = false;
    return Promise.resolve();
  }
  pause() { this.paused = true; }
}

afterEach(() => {
  audioSystem.stopConcertTrack();
  audioSystem.setMuted(false);
  vi.unstubAllGlobals();
});

it('follows live media time across mute, pause, repeated files and playlist exit', () => {
  vi.stubGlobal('Audio', Recording);
  const part = { url: 'a.wav', durationSec: 12.5 };
  audioSystem.startConcertPlaylist([part, part, { url: 'b.wav', durationSec: 2 }]);
  const first = Recording.tracks[0];
  first.currentTime = 4.03;
  expect(audioSystem.getConcertTrackTime()).toBeCloseTo(4.03);
  audioSystem.setMuted(true);
  expect(first.paused).toBe(false);
  expect(first.volume).toBe(0);
  first.currentTime = 5.2;
  expect(audioSystem.getConcertTrackTime()).toBeCloseTo(5.2);
  audioSystem.pauseConcertTrack();
  expect(first.paused).toBe(true);
  expect(audioSystem.getConcertTrackTime()).toBeNull();
  audioSystem.resumeConcertTrack();
  expect(audioSystem.getConcertTrackTime()).toBeCloseTo(5.2);
  first.onended!();
  expect(audioSystem.getConcertTrackTime()).toBeCloseTo(12.5);
  first.onended!();
  const second = Recording.tracks[1];
  second.currentTime = 0.12;
  expect(audioSystem.getConcertTrackTime()).toBeCloseTo(25.12);
  expect(first.paused).toBe(true);
  audioSystem.stopConcertTrack();
  expect(second.paused).toBe(true);
  expect(audioSystem.getConcertTrackTime()).toBeNull();
});
