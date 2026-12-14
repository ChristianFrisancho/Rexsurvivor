import { buildMeteorChart, type Meteor } from './meteorRhythm';
import { songPulse, type GuidedSong } from './musicSongs';

const MIN_GAP = 0.50;
const RELEASE_GAP = 0.24;

function accent(song: GuidedSong, note: Meteor): number {
  // Score the original attack, never snap it to a new time. Written melodies
  // start after one beat of count-in. Recorded parts have their own downbeats.
  const beat = songPulse(song, note.time).beat - (song.audioSegments ? 0 : 1);
  const tick = Math.round(beat * 4);
  const weight = tick % 16 === 0 ? 8 : tick % 8 === 0 ? 5 : tick % 4 === 0 ? 3 : tick % 2 === 0 ? 1.5 : 1;
  return weight + (note.holdDuration > 0 ? 2 : 0);
}

// Choose the strongest compatible set of accents. A pickup cannot displace a
// stronger downbeat just because it appears first in the score.
export function arrangeConcert(song: GuidedSong): GuidedSong {
  const score = buildMeteorChart(song);
  const best = [0];
  const previous: number[] = [];
  let compatible = 0;
  for (const note of score) {
    while (compatible < note.id && score[compatible].time <= note.time - MIN_GAP + 1e-6) compatible++;
    const take = best[compatible] + accent(song, note);
    previous.push(take >= best[note.id] ? compatible : -1);
    best.push(Math.max(take, best[note.id]));
  }

  const selected: Meteor[] = [];
  for (let i = score.length; i > 0;) {
    const prev = previous[i - 1];
    if (prev >= 0) {
      selected.push(score[i - 1]);
      i = prev;
    } else i--;
  }
  selected.reverse();

  const notes = selected.map((note, i) => {
    const gap = (selected[i + 1]?.time ?? Infinity) - note.time;
    const hold = Math.min(note.holdDuration, gap - RELEASE_GAP);
    return {
      ...song.notes[note.id], atSec: note.time, lane: note.lane,
      holdBeats: hold >= 0.35 ? hold * note.bpm / 60 : 0,
    };
  });

  // Recorded music already contains all the in-between notes. For written
  // scores, keep them in the accompaniment at their exact original times.
  const played = new Set(selected);
  const accompaniment = song.audioSegments ? [] : score.filter(note => !played.has(note))
    .map(note => ({ ...song.notes[note.id], atSec: note.time }));
  const seconds = song.notes.reduce((sum, note) => sum + note.beats * 60 / song.bpm, 0);
  return {
    ...song, notes, accompaniment,
    audioDurationSec: song.audioDurationSec ?? seconds + 60 / song.bpm,
    originNote: song.audioSegments ? `Banda sonora · ${notes.length} notas` : song.originNote,
  };
}
