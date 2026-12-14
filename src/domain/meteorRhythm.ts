import type { GuidedSong } from './musicSongs';

export const RHYTHM_KEYS = ['KeyD', 'KeyF', 'KeyJ', 'KeyK'] as const;
export const RHYTHM_INTRO = 2;
const TRAVEL = 1.45;
const PERFECT_WINDOW = 0.075;
const HIT_WINDOW = 0.16;
const STREAK_STEP = 5;
const GASP_STEP = 3;

const CROWD_CUE = { CHEER: 'cheer', GASP: 'gasp' } as const;
type CrowdCue = (typeof CROWD_CUE)[keyof typeof CROWD_CUE];

const FEEDBACK = {
  READY: 'ready', HIT: 'hit', MISS: 'miss', CHEER: 'cheer', FINISH: 'finish',
} as const;
type Feedback = (typeof FEEDBACK)[keyof typeof FEEDBACK];

interface Meteor {
  id: number;
  lane: number;
  time: number;
  midi: number;
}

interface RhythmTile {
  id: number;
  lane: number;
  progress: number;
}

export interface MeteorImpact {
  lane: number;
  progress: number;
  perfect: boolean;
}

export interface RhythmFrame {
  title: string;
  tiles: readonly RhythmTile[];
  score: number;
  streak: number;
  bestStreak: number;
  hits: number;
  total: number;
  finished: boolean;
  feedback: Feedback;
  feedbackId: number;
  feedbackLane: number | null;
  impact: MeteorImpact | null;
  crowdCue: CrowdCue | null;
  crowdCueId: number;
  countdown: number;
}

export function buildMeteorChart(song: GuidedSong): readonly Meteor[] {
  const secondsPerBeat = 60 / song.bpm;
  let time = secondsPerBeat;
  // Group pitches into four registers, preserving the song's melody on successful hits.
  const pitches = [...new Set(song.notes.map(({ midi }) => midi))].sort((a, b) => a - b);
  return song.notes.map(({ midi, beats }, id) => {
    const lane = Math.floor(RHYTHM_KEYS.length * pitches.indexOf(midi) / pitches.length);
    const meteor = { id, lane, time, midi };
    time += beats * secondsPerBeat;
    return meteor;
  });
}

export class MeteorRhythm {
  private readonly chart: readonly Meteor[];
  private cursor = 0;
  private time = -RHYTHM_INTRO;
  private score = 0;
  private streak = 0;
  private bestStreak = 0;
  private missStreak = 0;
  private crowdCue: CrowdCue | null = null;
  private crowdCueId = 0;
  private hits = 0;
  private feedback: Feedback = FEEDBACK.READY;
  private feedbackId = 0;
  private feedbackLane: number | null = null;
  private impact: MeteorImpact | null = null;
  private endAt = Infinity;
  private finished = false;

  constructor(readonly song: GuidedSong) {
    this.chart = buildMeteorChart(song);
  }

  advance(time: number): void {
    this.time = Math.max(this.time, time);
    while (this.cursor < this.chart.length) {
      const note = this.chart[this.cursor];
      const deadline = note.time + this.hitWindow(note, this.chart[this.cursor + 1]);
      if (this.time <= deadline) break;
      this.cursor++;
      this.miss(note.lane);
      this.scheduleEnd(deadline);
    }
    if (!this.chart.length) this.endAt = 0;
    if (!this.finished && this.time >= this.endAt) {
      this.finished = true;
      this.announce(FEEDBACK.FINISH, null);
    }
  }

  strike(lane: number): number | null {
    const note = this.chart[this.cursor];
    if (this.time < 0 || !note || !Number.isInteger(lane) || lane < 0 || lane >= RHYTHM_KEYS.length) return null;
    const offset = this.time - note.time;
    const window = this.hitWindow(note, this.chart[this.cursor + (offset < 0 ? -1 : 1)]);
    const delta = Math.abs(offset);
    if (lane !== note.lane || delta > window) {
      this.miss(lane);
      return null;
    }
    this.cursor++;
    this.hits++;
    this.streak++;
    this.missStreak = 0;
    this.bestStreak = Math.max(this.streak, this.bestStreak);
    const perfect = delta <= Math.min(PERFECT_WINDOW, window * 0.7);
    this.score += (perfect ? 100 : 70) + Math.min(this.streak - 1, 20) * 5;
    const milestone = this.streak % STREAK_STEP === 0;
    if (milestone) this.signalCrowd(CROWD_CUE.CHEER);
    this.announce(milestone ? FEEDBACK.CHEER : FEEDBACK.HIT, lane);
    this.impact = { lane, progress: this.tileProgress(note), perfect };
    this.scheduleEnd(this.time);
    return note.midi;
  }

  frame(): RhythmFrame {
    const tiles: RhythmTile[] = [];
    for (let i = this.cursor; i < this.chart.length; i++) {
      const note = this.chart[i];
      const progress = this.tileProgress(note);
      if (progress < 0) break;
      tiles.push({ id: note.id, lane: note.lane, progress });
    }
    return {
      title: this.song.title, tiles, score: this.score, streak: this.streak, bestStreak: this.bestStreak,
      hits: this.hits, total: this.chart.length, finished: this.finished,
      feedback: this.feedback, feedbackId: this.feedbackId, feedbackLane: this.feedbackLane,
      impact: this.impact,
      crowdCue: this.crowdCue, crowdCueId: this.crowdCueId,
      countdown: Math.max(0, Math.ceil(-this.time)),
    };
  }

  private tileProgress(note: Meteor): number {
    return 1 + (this.time - note.time) / TRAVEL;
  }

  private hitWindow(note: Meteor, neighbor: Meteor | undefined): number {
    // Closely spaced notes meet at their midpoint instead of stealing each other's inputs.
    return neighbor ? Math.min(HIT_WINDOW, Math.abs(note.time - neighbor.time) / 2) : HIT_WINDOW;
  }

  private miss(lane: number): void {
    this.streak = 0;
    this.missStreak++;
    if (this.missStreak % GASP_STEP === 0) this.signalCrowd(CROWD_CUE.GASP);
    this.announce(FEEDBACK.MISS, lane);
  }

  private signalCrowd(cue: CrowdCue): void {
    this.crowdCue = cue;
    this.crowdCueId++;
  }

  private announce(feedback: Feedback, lane: number | null): void {
    this.feedback = feedback;
    this.feedbackLane = lane;
    this.feedbackId++;
    this.impact = null;
  }

  private scheduleEnd(time: number): void {
    if (this.cursor === this.chart.length) this.endAt = time + 0.65;
  }
}
