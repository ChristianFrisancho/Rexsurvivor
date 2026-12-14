# ADR 005 — Concert timing and stage alignment

Accepted on 2026-12-14.

## Context

The recorded tracks used repeating note patterns. The base recording has a 105 BPM pulse, but the chart used 106 BPM. The render clock also tolerated 120 ms of drift before resynchronizing. The blue performer and the raised platform used different coordinates.

## Decision

- Run `node scripts/chart-music.mjs` after changing the bundled PCM recordings. The script uses a Hann-windowed FFT, spectral flux and a 10 ms hop to locate attacks near the measured beat grids. It estimates the dominant pitch after each attack, selects playable gaps and maps pitch ranks to five lanes. Review and commit the generated [charts](../../src/generated/concertCharts.ts) with the recordings.
- Use the playing media position plus the sample-derived lengths of prior segments for scoring, holds and visuals. Mute the output while the song advances. On pause, suspend playback. Use the monotonic game clock during the count-in, after the recording ends and when playback is unavailable.
- Use a short unpitched accent for recorded hits. For synthesized arrangements, schedule percussion and bass up to 120 ms ahead and play the scored melody with the selected instrument. Early hits sound on their target beat. Late hits sound immediately.
- Position the blue performer and the platform from one shared point. Measure the panel on viewport changes to frame the stage. Keep the dome hidden during song selection.

## Tradeoffs

The pitch estimate represents a prominent frequency in a mixed recording. It is not a transcription of every instrument. A browser may buffer between files. Reading media time keeps the chart aligned during buffering. Device latency can still affect perceived timing.

## Validation

Use `npm test` and `npm run build`. Test complete charts, transitions, mute and resume, sustained hand poses and podium position. In a browser, check the first three notes, then switch to a synthesized song and exit to the piano.

Checked the TypeScript 5.9.3 DOM declarations and MDN references for [media position](https://developer.mozilla.org/en-US/docs/Web/API/HTMLMediaElement/currentTime), [the audio clock](https://developer.mozilla.org/en-US/docs/Web/API/BaseAudioContext/currentTime) and [source scheduling](https://developer.mozilla.org/en-US/docs/Web/API/AudioScheduledSourceNode/start) on 2026-12-14.

## Affected documents

- [Game design](../../GDD.md)
- [Game modes and verification](../../README.md)
