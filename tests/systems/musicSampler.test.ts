import { afterEach, expect, it, vi } from 'vitest';
import { MusicSampler } from '../../src/systems/MusicSampler';

function setup() {
  const node = () => ({ connect: vi.fn(), disconnect: vi.fn() });
  const gain = () => ({
    ...node(),
    gain: { value: 1, linearRampToValueAtTime: vi.fn(), setValueAtTime: vi.fn(), setTargetAtTime: vi.fn(), cancelScheduledValues: vi.fn() },
  });
  const source = () => ({ ...node(), playbackRate: { value: 1 }, start: vi.fn(), stop: vi.fn() });
  const ctx = {
    currentTime: 5, destination: node(),
    createGain: vi.fn(gain), createBufferSource: vi.fn(source),
    decodeAudioData: vi.fn(async () => ({})),
    createMediaElementSource: vi.fn(node), createChannelSplitter: vi.fn(node),
  };
  const fetch = vi.fn(async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(1) }));
  vi.stubGlobal('fetch', fetch);
  const sampler = new MusicSampler(ctx as unknown as AudioContext);
  return { ctx, sampler, fetch };
}

afterEach(() => vi.unstubAllGlobals());

it('plays a chord from a single decoded bank and damps only the released key', async () => {
  const { ctx, fetch, sampler } = setup();
  sampler.play('PIANO', 60, 0.8, 0, 'KeyZ');
  sampler.play('PIANO', 64, 0.8, 0, 'pointer-1');
  await vi.waitFor(() => expect(ctx.createBufferSource).toHaveBeenCalledTimes(2));
  expect(fetch).toHaveBeenCalledOnce();
  expect(fetch).toHaveBeenCalledWith('/audio/keys/piano.ogg');
  const [c, e] = ctx.createBufferSource.mock.results.map(result => result.value);
  expect(c.start).toHaveBeenCalledWith(5, 40, 4.99);
  expect(e.start).toHaveBeenCalledWith(5, 45, 4.99);
  expect(e.playbackRate.value).toBeCloseTo(2 ** (1 / 12));
  sampler.release('KeyZ');
  expect(c.stop).toHaveBeenCalledOnce();
  expect(e.stop).not.toHaveBeenCalled();
  sampler.stop();
  expect(e.stop).toHaveBeenCalledOnce();
  // Once decoded, a manual tap must start even when released in the same task.
  sampler.play('PIANO', 60, 0.8, 0, 'KeyZ');
  sampler.release('KeyZ');
  expect(ctx.createBufferSource).toHaveBeenCalledTimes(3);
  expect(fetch).toHaveBeenCalledOnce();
});

it('discards released notes and old requests while samples decode', async () => {
  const { sampler, ctx } = setup();
  sampler.play('MARIMBA', 60, 1, 0.1);
  sampler.stop();
  sampler.play('PIANO', 60, 1, 0, 'KeyZ');
  sampler.release('KeyZ');
  sampler.play('GUITAR', 64, 1);
  await vi.waitFor(() => expect(ctx.createBufferSource).toHaveBeenCalledOnce());
  expect(ctx.createBufferSource.mock.results[0].value.start).toHaveBeenCalledWith(5, 28, 3.99);
});

it('stops a broken hold and cancels queued attacks when leaving a song', async () => {
  const { ctx, sampler } = setup();
  sampler.play('SYNTH', 72, 0.85, 0, undefined, 1);
  sampler.play('DRUMS', 1, 0.5, 0.1);
  await vi.waitFor(() => expect(ctx.createBufferSource).toHaveBeenCalledTimes(2));
  const [lead, drum] = ctx.createBufferSource.mock.results.map(result => result.value);
  sampler.interrupt();
  expect(lead.stop).toHaveBeenLastCalledWith(5.24);
  expect(drum.stop).not.toHaveBeenCalled();
  sampler.stop();
  expect(drum.stop).toHaveBeenCalledWith(5);
});

it('cuts both channels on a miss and restores the actual melody on the next hit without seeking', () => {
  const { sampler, ctx } = setup();
  const track = { currentTime: 10, pause: vi.fn() };
  sampler.connectTrack(track as unknown as HTMLAudioElement);
  const [gate, melody] = ctx.createGain.mock.results.map(result => result.value);
  const split = ctx.createChannelSplitter.mock.results[0].value;
  expect(split.connect).toHaveBeenCalledWith(gate, 0);
  expect(split.connect).toHaveBeenCalledWith(melody, 1);
  expect(melody.connect).toHaveBeenCalledWith(gate);
  sampler.interrupt();
  expect(gate.gain.setTargetAtTime).toHaveBeenCalledWith(0, 5, 0.005);
  expect(gate.gain.setTargetAtTime).toHaveBeenCalledWith(1, 5.145, 0.014);
  sampler.hit(0.08, 0.4);
  expect(gate.gain.cancelScheduledValues).toHaveBeenCalledWith(5.08);
  expect(melody.gain.setTargetAtTime).toHaveBeenCalledWith(1, 5.08, 0.006);
  expect(track.currentTime).toBe(10);
  expect(track.pause).not.toHaveBeenCalled();
  expect(ctx.createBufferSource).not.toHaveBeenCalled();
});

it('uses the recorded melodic channel and restarts local offsets on a repeated part', async () => {
  const { ctx, sampler, fetch } = setup();
  const part = { url: 'track.wav', guideUrl: 'melody.ogg', channelsUrl: 'channels.ogg', durationSec: 10 };
  const parts = [part, part];
  expect(sampler.playGuide(parts, 0, 20)).toBe(false);
  expect(await sampler.prepareGuide(parts)).toBe(true);
  expect(fetch).toHaveBeenCalledOnce();
  expect(fetch).toHaveBeenCalledWith('melody.ogg');
  expect(ctx.decodeAudioData).toHaveBeenCalledOnce();
  expect(sampler.playGuide(parts, 0, 20)).toBe(true);
  const [first, second] = ctx.createBufferSource.mock.results.map(result => result.value);
  expect(first.start).toHaveBeenCalledWith(5, 0, 10);
  expect(second.start).toHaveBeenCalledWith(15, 0, 10);
  sampler.playGuide(parts, 10.5, 0.25, 'KeyB');
  const tap = ctx.createBufferSource.mock.results[2].value;
  expect(first.stop).toHaveBeenCalledOnce();
  expect(second.stop).toHaveBeenCalledWith(5);
  expect(tap.start).toHaveBeenCalledWith(5, 0.5, 0.25);
  expect(tap.playbackRate.value).toBe(1);
  sampler.release('KeyB');
  expect(tap.stop).toHaveBeenCalledOnce();
});

it('anchors piano gain and uses an 88 ms damper release decay without clipping tails', async () => {
  const { ctx, sampler } = setup();
  sampler.play('PIANO', 60, 0.8, 0, undefined, 0.3);
  await vi.waitFor(() => expect(ctx.createBufferSource).toHaveBeenCalledOnce());
  const gain = ctx.createGain.mock.results.at(-1)!.value.gain;
  const src = ctx.createBufferSource.mock.results[0].value;
  expect(gain.setValueAtTime).toHaveBeenCalledWith(0.8, 5);
  expect(gain.setTargetAtTime).toHaveBeenCalledWith(0, 5.3, 0.088);
  expect(src.stop).toHaveBeenCalledWith(5.3 + 0.088 * 4.5);
});
