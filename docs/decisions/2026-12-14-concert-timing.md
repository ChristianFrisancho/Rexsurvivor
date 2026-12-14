# ADR 005 — Concert timing and stage alignment

Accepted on 2026-12-14.

## Context

The recorded tracks used repeating note patterns. The base recording has a 105 BPM pulse, but the chart used 106 BPM. The render clock also tolerated 120 ms of drift before resynchronizing. The blue performer and the raised platform used different coordinates.

## Decision

- Run `node scripts/chart-music.mjs` after changing the bundled PCM recordings. The script uses a Hann-windowed FFT, spectral flux and a 10 ms hop to locate attacks within 30 ms of the nearest rounded sixteenth on the measured beat grids. It estimates the dominant pitch after each attack, selects playable gaps and maps pitch ranks to five lanes. Review and commit the generated [charts](../../src/generated/concertCharts.ts) with the recordings.
- Use the playing media position plus the sample-derived lengths of prior segments for scoring, holds and visuals. Mute the output while the song advances. On pause, suspend playback. Use the monotonic game clock during the count-in, after the recording ends and when playback is unavailable.
- Rebuild the two-channel concert files and mono practice guides with `python scripts/concert_channels.py` using NumPy, SoundFile and imageio-ffmpeg. A spectral mask separates sustained tones from the percussion and bass. The left and right channels store complementary signals. Route both to center through one media element and one clock. Browsers without Vorbis media support use the original WAV mix.
- A hit opens the tonal channel until the next note. An error briefly fades the entire mix for 145 ms, then returns the backing. A new hit can end the dip early. The 65 ms perfect window and 190 ms concert hit window are capped by same-lane spacing.
- Keep every attack for practice. The [concert arrangement](../../src/domain/concertArrangement.ts) uses weighted interval scheduling to favor bar starts, beats and sustained notes. Leave at least 500 ms between presses and 240 ms after a hold. Keep the original timestamps and route unprompted written notes to the accompaniment. Recorded songs already contain those notes.
- Schedule bass and percussion for short arrangements up to 120 ms ahead. Use the [instrument banks](../../public/audio/keys/CREDITS.md) for their lead and for the studio. For soundtrack practice, export the melodic channel as a mono 22.05 kHz Vorbis file and decode it once per unique part on entering the studio. If the player requests a preview during decoding, stream the same melody while the keyboard continues using instrument samples. This avoids decoding the full stereo mix in the studio. Play it continuously for the preview and limit each correct manual strike to its own segment. An instrument selection switches to the full written guide on the audio clock. Cancel queued notes on manual input. Keyboard and pointer IDs release individual voices.
- Position the blue performer and the platform from one shared point. Measure the panel on viewport changes to frame the stage. Keep the dome hidden during song selection.

## Tradeoffs

The pitch estimate represents a prominent frequency in a mixed recording. The separated backing can retain some of the original melody. A browser may buffer between files. Reading media time keeps the chart aligned during buffering. Device latency can still affect perceived timing.

## Validation

Use `npm test` and `npm run build`. Test complete charts, transitions, mute and resume, sustained hand poses and podium position. In a browser, check the first three notes, then switch to a short arrangement and exit to the piano.

Checked the TypeScript 5.9.3 DOM declarations and MDN references for [media position](https://developer.mozilla.org/en-US/docs/Web/API/HTMLMediaElement/currentTime), [the audio clock](https://developer.mozilla.org/en-US/docs/Web/API/BaseAudioContext/currentTime) and [source scheduling](https://developer.mozilla.org/en-US/docs/Web/API/AudioScheduledSourceNode/start) on 2026-12-14.

## Affected documents

- [Game design](../../GDD.md)
- [Game modes and verification](../../README.md)
