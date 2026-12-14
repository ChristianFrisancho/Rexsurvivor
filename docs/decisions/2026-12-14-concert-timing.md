# ADR 005 — Concert timing and stage alignment

Accepted on 2026-12-14.

## Context

The recorded tracks used repeating note patterns. The base recording has a 105 BPM pulse, but the chart used 106 BPM. The render clock also tolerated 120 ms of drift before resynchronizing. The blue performer and the raised platform used different coordinates.

## Decision

- Run `node scripts/chart-music.mjs` after changing the bundled PCM recordings. The script uses a dual-window radix-2 FFT (Harmonic-Sum salience, local spectral-floor subtraction, global chromagram weights, and Viterbi contour decoding) plus spectral-flux 16th-grid snapping (`+-30 ms`) to transcribe playable melody (`MIDI 60..84` directly on default `Oct 4`) and harmonic bass roots (`MIDI 41..59`), sustain detection, and five-lane quantile mapping. Review and commit the generated [charts](../../src/generated/concertCharts.ts) with the recordings.
- Use the playing media position plus the sample-derived lengths of prior segments for scoring, holds and visuals. Mute the output while the song advances. On pause, suspend playback. Use the monotonic game clock during the count-in, after the recording ends and when playback is unavailable.
- Rebuild the two-channel concert files with `python scripts/concert_channels.py` using NumPy, SoundFile and imageio-ffmpeg. A spectral mask separates sustained tones from the percussion and bass. The left and right channels store complementary signals. Route both to center through one media element and one clock. Browsers without Vorbis media support use the original WAV mix.
- A hit opens the tonal channel until the next note (`0.06` ducking floor between notes) and layers a pitch-accurate instrument attack for tactile responsiveness. An error briefly fades the entire mix for 145 ms, then returns the backing. A new hit can end the dip early. The 65 ms perfect window and 180 ms concert hit window are capped by same-lane spacing.
- Keep every attack for practice. The [concert arrangement](../../src/domain/concertArrangement.ts) uses tempo-aware weighted interval scheduling (`concertMinGap = 0.22–0.32s`, `160 ms` release gap) with a consecutive-fast-run breather (`maxFastRun = 1`) to favor bar starts, beats, melodic turns and sustained notes while preserving dense expressive phrases (`> 1.85` notes/s on Base, higher on Frentic). Keep the original timestamps and route unprompted written notes to the accompaniment. Recorded songs already contain those notes.
- Schedule bass and percussion for short arrangements up to 120 ms ahead. Use the [instrument banks](../../public/audio/keys/CREDITS.md) for concert backing and **all** Studio practice/previews (`▶ Escuchar` / `⏸ Pausar` with pause-position resume, layering transcribed left-hand `bassMidi` harmony on Piano/instruments rather than playing pre-recorded tracks). Cancel queued notes on manual input. Keyboard and pointer IDs release individual voices.
- Position the blue performer and the platform from one shared point. Measure the panel on viewport changes to frame the stage. Keep the dome hidden during song selection.

## Tradeoffs

Pitch extraction remains monophonic-plus-bass over a dense mix, though Harmonic-Sum + global chroma + Viterbi smoothing keeps transcribed OST notes strictly in-key and comfortable on `Oct 4`. The separated backing can retain some of the original melody. A browser may buffer between files. Reading media time keeps the chart aligned during buffering. Device latency can still affect perceived timing.

## Validation

Use `npm test` and `npm run build`. Test complete charts, transitions, mute and resume, sustained hand poses and podium position. In a browser, check the first three notes, then switch to a short arrangement and exit to the piano.

Checked the TypeScript 5.9.3 DOM declarations and MDN references for [media position](https://developer.mozilla.org/en-US/docs/Web/API/HTMLMediaElement/currentTime), [the audio clock](https://developer.mozilla.org/en-US/docs/Web/API/BaseAudioContext/currentTime) and [source scheduling](https://developer.mozilla.org/en-US/docs/Web/API/AudioScheduledSourceNode/start) on 2026-12-14.

## Affected documents

- [Game design](../../GDD.md)
- [Game modes and verification](../../README.md)
