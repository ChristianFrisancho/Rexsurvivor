import { buildMeteorChart, type Meteor } from './meteorRhythm';
import { songPulse, type GuidedSong } from './musicSongs';

const RELEASE_GAP = 0.16;

export function concertMinGap(bpm: number): number {
  return Math.max(0.23, Math.min(0.32, (60 / bpm) * 0.49));
}

function isBarDownbeat(song: GuidedSong, time: number): boolean {
  const beat = songPulse(song, time).beat - (song.audioSegments ? 0 : 1);
  return Math.abs(beat - Math.round(beat / 4) * 4) < 0.08;
}

function accent(song: GuidedSong, note: Meteor, prev?: Meteor): number {
  // Score the original attack, never snap it to a new time. Written melodies
  // start after one beat of count-in. Recorded parts have their own downbeats.
  const beat = songPulse(song, note.time).beat - (song.audioSegments ? 0 : 1);
  const tick = Math.round(beat * 4);
  const weight =
    tick % 16 === 0
      ? 8
      : tick % 8 === 0
        ? 5
        : tick % 4 === 0
          ? 3
          : tick % 2 === 0
            ? 1.8
            : 1;
  const pitchTurn = prev && note.midi !== prev.midi ? 0.8 : 0;
  return weight + (note.holdDuration > 0 ? 2 : 0) + pitchTurn;
}

// Choose the strongest compatible set of accents with tempo-aware spacing so
// concert hits feel authentically tied to the melody while staying comfortable.
export function arrangeConcert(song: GuidedSong): GuidedSong {
  const score = buildMeteorChart(song);
  const best = [0];
  const previous: number[] = [];
  for (const note of score) {
    const gap = concertMinGap(note.bpm);
    let compatible = note.id;
    while (compatible > 0 && score[compatible - 1].time > note.time - gap + 1e-6) {
      compatible--;
    }
    const prevSameSegment =
      compatible > 0 &&
      songPulse(song, score[compatible - 1].time).index ===
        songPulse(song, note.time).index
        ? score[compatible - 1]
        : undefined;
    const take = best[compatible] + accent(song, note, prevSameSegment);
    previous.push(take >= best[note.id] ? compatible : -1);
    best.push(Math.max(take, best[note.id]));
  }

  const dpSelected: Meteor[] = [];
  for (let i = score.length; i > 0; ) {
    const prev = previous[i - 1];
    if (prev >= 0) {
      dpSelected.push(score[i - 1]);
      i = prev;
    } else {
      i--;
    }
  }
  dpSelected.reverse();

  // Softly thin back-to-back fast passages unless crossing a segment boundary or downbeat.
  const selected: Meteor[] = [];
  let fastRun = 0;
  for (const note of dpSelected) {
    const prev = selected.at(-1);
    const segIdx = songPulse(song, note.time).index;
    const prevSegIdx = prev ? songPulse(song, prev.time).index : segIdx;
    const beatSec = 60 / note.bpm;
    const sameSegment = !!prev && prevSegIdx === segIdx;
    const isFast = sameSegment && note.time - prev.time < beatSec * 0.72;
    const downbeat = isBarDownbeat(song, note.time);

    if (isFast && fastRun >= 1 && !downbeat) {
      fastRun = 0;
      continue;
    }
    fastRun = isFast ? fastRun + 1 : 0;
    selected.push(note);
  }

  const notes = selected.map((note, i) => {
    const gap = (selected[i + 1]?.time ?? Infinity) - note.time;
    const hold = Math.min(note.holdDuration, gap - RELEASE_GAP);
    return {
      ...song.notes[note.id],
      atSec: note.time,
      lane: note.lane,
      holdBeats: hold >= 0.30 ? (hold * note.bpm) / 60 : 0,
    };
  });

  // Recorded music already contains all the in-between notes. For written
  // scores, keep them in the accompaniment at their exact original times.
  const played = new Set(selected);
  const accompaniment = song.audioSegments
    ? []
    : score
        .filter((note) => !played.has(note))
        .map((note) => ({ ...song.notes[note.id], atSec: note.time }));
  const seconds = song.notes.reduce(
    (sum, note) => sum + (note.beats * 60) / song.bpm,
    0,
  );
  return {
    ...song,
    notes,
    accompaniment,
    audioDurationSec: song.audioDurationSec ?? seconds + 60 / song.bpm,
    originNote: song.audioSegments
      ? `Banda sonora · ${notes.length} notas`
      : song.originNote,
  };
}
