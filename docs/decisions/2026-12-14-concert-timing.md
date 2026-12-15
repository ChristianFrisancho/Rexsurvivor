# ADR 005 — Concert timing and stage alignment

Accepted on 2026-12-14.

## Context

The recorded tracks used repeating note patterns. The base recording has a 105 BPM pulse, but the chart used 106 BPM. The render clock also tolerated 120 ms of drift before resynchronizing. The blue performer and the raised platform used different coordinates.

## Decision

- Run `python3 scripts/transcribe_piano.py` (optionally `--audition <dir>` to render 44.1 kHz preview WAVs with `public/audio/keys/piano.ogg`) after changing the bundled PCM recordings. The script runs dual-resolution STFT (`8192` low / `4096` high bins at `10 ms` hop) + gentle median HPSS, sparse KL-NMF with broadband noise sinks blended with vectorized harmonic-sum salience, beat-level Viterbi bass + 7-template chord decoding (`maj`, `min`, `7`, `m7`, `maj7`, `dim7`, `sus4`), sustained-prominence (`0.72 * sustain + 0.28 * onset`) singing melody (`MIDI 60..84`) with measured acoustic durations (`durCs`), active-phrase legato gating, targeted melodic gap-bridging and dynamics (`velPct`), soft inner-groove fills preserving `>= 21 cs` pre-downbeat clearance, clean rest-gated voice-led `pianoBacking`, and balanced five-lane mapping. Review and commit the generated [charts](../../src/generated/concertCharts.ts) with the recordings.
- Use the playing media position plus the sample-derived lengths of prior segments for scoring, holds and visuals. Mute the output while the song advances. On pause, suspend playback. Use the monotonic game clock during the count-in, after the recording ends and when playback is unavailable.
- Rebuild the two-channel concert files with `python scripts/concert_channels.py` using NumPy, SoundFile and imageio-ffmpeg. A spectral mask separates sustained tones from the percussion and bass. The left and right channels store complementary signals. Route both to center through one media element and one clock. Browsers without Vorbis media support use the original WAV mix.
- A hit opens the tonal channel until the next note (`0.06` ducking floor between notes) and layers a pitch-accurate instrument attack for tactile responsiveness. An error briefly fades the entire mix for 145 ms, then returns the backing. A new hit can end the dip early. The 75 ms perfect window and 200 ms concert hit window (`2.52 s` travel time) are capped by same-lane spacing.
- Keep every attack for practice. The [concert arrangement](../../src/domain/concertArrangement.ts) uses tempo-aware weighted interval scheduling (`concertMinGap = 0.23–0.32s`, `160 ms` release gap) with a consecutive-fast-run breather (`maxFastRun = 1`) to favor bar starts, beats, melodic turns and sustained notes while preserving dense expressive phrases (`> 1.85` notes/s on Base, higher on Frentic). Keep the original timestamps and route unprompted written notes to the accompaniment. Recorded songs already contain those notes.
- Schedule bass and percussion for short arrangements up to 120 ms ahead. Use the [instrument banks](../../public/audio/keys/CREDITS.md) for concert backing and **all** Studio practice/previews (`▶ Escuchar` / `⏸ Pausar` with pause-position resume, rendering transcribed right-hand melody dynamics/durations alongside voice-led `pianoBacking` left-hand bass + chords, and rolling `harmonyMidis` chords on guided manual hits with `bassMidi` fallback rather than playing pre-recorded tracks). Anchor sampler note gains at `start` with a warmer `88 ms` piano damper release decay (`50 ms` on other melodic banks) and `72`-voice polyphony headroom so overlapping left-hand chord voicings and sustained leads never choke or clip abruptly. Cancel queued notes on manual input. Keyboard and pointer IDs release individual voices.
- Position the blue performer and the platform from one shared point. Measure the panel on viewport changes to frame the stage. Keep the dome hidden during song selection.

## Tradeoffs

Two-handed piano transcription blends harmonic-sum salience, KL-NMF separation, global/beat chord templates, and Viterbi smoothing to distill dense studio mixes into playable `Oct 4` leads plus rest-gated chord/bass accompaniment without fake booming during airy intros. The separated concert backing can still retain traces of the original melody. A browser may buffer between files. Reading media time keeps the chart aligned during buffering. Device latency can still affect perceived timing.

## Validation

Use `npm test` and `npm run build`. Test complete charts, transitions, mute and resume, sustained hand poses and podium position. In a browser, check the first three notes, then switch to a short arrangement and exit to the piano.

Checked the TypeScript 5.9.3 DOM declarations and MDN references for [media position](https://developer.mozilla.org/en-US/docs/Web/API/HTMLMediaElement/currentTime), [the audio clock](https://developer.mozilla.org/en-US/docs/Web/API/BaseAudioContext/currentTime) and [source scheduling](https://developer.mozilla.org/en-US/docs/Web/API/AudioScheduledSourceNode/start) on 2026-12-14.

## Affected documents

- [Game design](../../GDD.md)
- [Game modes and verification](../../README.md)
