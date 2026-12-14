import { getSongAudioSegments, type GuidedSong } from './musicSongs';

export const RHYTHM_KEYS = ['KeyS', 'KeyD', 'KeyF', 'KeyJ', 'KeyK'] as const;
export const RHYTHM_KEY_LABELS = ['S', 'D', 'F', 'J', 'K'] as const;
export const RHYTHM_INTRO = 2;
export const MAX_RHYTHM_HEALTH = 9;
export const RHYTHM_TRAVEL = 2.35;

const PERFECT_WINDOW = 0.135;
const HIT_WINDOW = 0.30;
const HOLD_END_TOLERANCE = 0.12;
const HOLD_COMPLETE_RATIO = 0.94;
const HOLD_TICK_SEC = 0.15;
const STREAK_STEP = 5;
const GASP_STEP = 3;

function roundTenth(value: number): number {
  return Math.round(value * 10) / 10;
}

const CROWD_CUE = { CHEER: 'cheer', GASP: 'gasp' } as const;
type CrowdCue = (typeof CROWD_CUE)[keyof typeof CROWD_CUE];

const FEEDBACK = {
  READY: 'ready',
  HIT: 'hit',
  HOLD: 'hold',
  PARTIAL: 'partial',
  MISS: 'miss',
  CRASH: 'crash',
  SHIELD_BREAK: 'shieldBreak',
  CHEER: 'cheer',
  FINISH: 'finish',
  DEFEAT: 'defeat',
} as const;
type Feedback = (typeof FEEDBACK)[keyof typeof FEEDBACK];

export type CrashSeverity = 'graze' | 'impact' | 'break' | 'fatal';

export interface Meteor {
  id: number;
  lane: number;
  time: number;
  endTime: number;
  holdDuration: number;
  midi: number;
  bpm: number;
}

export interface RhythmTile {
  id: number;
  lane: number;
  progress: number;
  tailProgress: number;
  isHold: boolean;
  holding: boolean;
  holdRatio: number;
}

export interface MeteorImpact {
  lane: number;
  progress: number;
  perfect: boolean;
}

export interface StrikeOutcome {
  midi: number;
  isHold: boolean;
  perfect: boolean;
  meteorId: number;
  time: number;
}

export interface RhythmFrame {
  title: string;
  tiles: readonly RhythmTile[];
  score: number;
  streak: number;
  bestStreak: number;
  hits: number;
  total: number;
  health: number;
  maxHealth: number;
  shieldBroken: boolean;
  meteorsCrashed: number;
  defeated: boolean;
  finished: boolean;
  feedback: Feedback;
  feedbackId: number;
  feedbackLane: number | null;
  impact: MeteorImpact | null;
  crashEventId: number;
  lastCrashLane: number | null;
  lastCrashSeverity: CrashSeverity | null;
  lastCrashDamage: number;
  activeHoldLanes: readonly number[];
  crowdCue: CrowdCue | null;
  crowdCueId: number;
  countdown: number;
  phaseLabel: string | null;
  phaseIndex: number;
  activeBpm: number;
  musicGainScale: number;
  recoveryNeeded: boolean;
}

export function buildMeteorChart(song: GuidedSong): readonly Meteor[] {
  let currentBpm = song.bpm;
  let time = 60 / currentBpm;
  const pitches = [...new Set(song.notes.map(({ midi }) => midi))].sort((a, b) => a - b);

  const rawChart = song.notes.map(({ midi, beats, holdBeats, bpm, atSec, lane: chartLane }, id) => {
    if (bpm !== undefined && bpm > 0) {
      currentBpm = bpm;
    }
    const secondsPerBeat = 60 / currentBpm;
    if (atSec !== undefined) {
      time = atSec;
    }
    const pitchIdx = Math.max(0, pitches.indexOf(midi));
    const lane = chartLane ?? Math.min(
      RHYTHM_KEYS.length - 1,
      Math.floor((RHYTHM_KEYS.length * pitchIdx) / Math.max(1, pitches.length)),
    );
    const defaultHoldBeats =
      beats >= 1.5 ? Math.min(beats * 0.65, 2.0) : 0;
    const resolvedHoldBeats = holdBeats ?? defaultHoldBeats;
    const holdDuration =
      resolvedHoldBeats > 0 ? Number((resolvedHoldBeats * secondsPerBeat).toFixed(4)) : 0;
    const note: Meteor = {
      id,
      lane,
      time,
      endTime: time + holdDuration,
      holdDuration,
      midi,
      bpm: currentBpm,
    };
    time += beats * secondsPerBeat;
    return note;
  });

  // Prevent hold bars from overlapping the next note inside the same lane.
  const lastByLane = new Map<number, Meteor>();
  for (const note of rawChart) {
    const prev = lastByLane.get(note.lane);
    if (prev && prev.holdDuration > 0 && prev.endTime > note.time - 0.08) {
      prev.endTime = Math.max(prev.time, note.time - 0.08);
      prev.holdDuration = Math.max(0, prev.endTime - prev.time);
      if (prev.holdDuration < 0.14) {
        prev.holdDuration = 0;
        prev.endTime = prev.time;
      }
    }
    lastByLane.set(note.lane, note);
  }

  return rawChart;
}

type NoteStatus = 'pending' | 'holding' | 'done' | 'missed';

interface TrackedHold {
  note: Meteor;
  ticksAwarded: number;
}

export class MeteorRhythm {
  readonly chart: readonly Meteor[];
  private readonly segments: ReturnType<typeof getSongAudioSegments>;
  private readonly statuses: NoteStatus[];
  private readonly activeHolds = new Map<number, TrackedHold>();
  private time = -RHYTHM_INTRO;
  private score = 0;
  private streak = 0;
  private bestStreak = 0;
  private missStreak = 0;
  private crowdCue: CrowdCue | null = null;
  private crowdCueId = 0;
  private hits = 0;
  private health = MAX_RHYTHM_HEALTH;
  private meteorsCrashed = 0;
  private crashEventId = 0;
  private lastCrashLane: number | null = null;
  private lastCrashSeverity: CrashSeverity | null = null;
  private lastCrashDamage = 0;
  private defeated = false;
  private feedback: Feedback = FEEDBACK.READY;
  private feedbackId = 0;
  private feedbackLane: number | null = null;
  private impact: MeteorImpact | null = null;
  private endAt = Infinity;
  private finished = false;

  constructor(readonly song: GuidedSong) {
    this.segments = getSongAudioSegments(song);
    this.chart = buildMeteorChart(song);
    this.statuses = this.chart.map(() => 'pending');
    if (this.chart.length === 0) {
      this.endAt = 0;
    }
  }

  advance(time: number): void {
    if (this.finished) return;
    this.time = Math.max(this.time, time);

    // 1. Update sustained hold notes and auto-complete when reaching tail end.
    for (const [lane, hold] of Array.from(this.activeHolds.entries())) {
      const heldSec = Math.max(0, this.time - hold.note.time);
      const totalTicks = Math.floor(heldSec / HOLD_TICK_SEC);
      if (totalTicks > hold.ticksAwarded) {
        const deltaTicks = totalTicks - hold.ticksAwarded;
        hold.ticksAwarded = totalTicks;
        this.score += deltaTicks * 15;
      }
      if (this.time >= hold.note.endTime - 0.08) {
        this.completeHold(lane, hold.note, true);
      }
    }

    // 2. Expire missed pending meteorites: each meteor reaching Earth costs 1 life (9 total = Defeat).
    for (let i = 0; i < this.chart.length; i++) {
      if (this.statuses[i] !== 'pending') continue;
      const note = this.chart[i];
      const deadline = note.time + this.laneHitWindow(i);
      if (this.time <= deadline) continue;

      this.statuses[i] = 'missed';
      this.recordMeteorCrash(note.lane, deadline);
      if (this.defeated) return;
    }

    this.checkSongEnd();
  }

  strike(lane: number): StrikeOutcome | null {
    if (
      this.finished ||
      this.defeated ||
      this.time < 0 ||
      !Number.isInteger(lane) ||
      lane < 0 ||
      lane >= RHYTHM_KEYS.length
    ) {
      return null;
    }

    const matchIdx = this.findPendingNoteInLane(lane);
    if (matchIdx === -1) {
      this.registerWrongTap(lane);
      return null;
    }

    const note = this.chart[matchIdx];
    const window = this.laneHitWindow(matchIdx);
    const delta = Math.abs(this.time - note.time);
    if (delta > window) {
      this.registerWrongTap(lane);
      return null;
    }

    this.streak++;
    this.missStreak = 0;
    this.bestStreak = Math.max(this.streak, this.bestStreak);
    const perfect = delta <= Math.min(PERFECT_WINDOW, window * 0.72);

    const milestone = this.streak % STREAK_STEP === 0;
    if (milestone) this.signalCrowd(CROWD_CUE.CHEER);

    if (note.holdDuration > 0) {
      // Close any older lingering hold in the same lane cleanly before starting a new hold.
      const priorHold = this.activeHolds.get(lane);
      if (priorHold) {
        this.completeHold(lane, priorHold.note, true);
      }
      this.score += (perfect ? 60 : 45) + Math.min(this.streak - 1, 20) * 4;
      this.statuses[matchIdx] = 'holding';
      this.activeHolds.set(lane, { note, ticksAwarded: 0 });
      this.announce(milestone ? FEEDBACK.CHEER : FEEDBACK.HOLD, lane);
      this.impact = {
        lane,
        progress: this.tileProgress(note.time),
        perfect,
      };
    } else {
      this.hits++;
      this.score += (perfect ? 100 : 70) + Math.min(this.streak - 1, 20) * 5;
      this.statuses[matchIdx] = 'done';
      this.announce(milestone ? FEEDBACK.CHEER : FEEDBACK.HIT, lane);
      this.impact = {
        lane,
        progress: this.tileProgress(note.time),
        perfect,
      };
    }

    this.scheduleCompletionIfAllResolved(this.time);
    return { time: note.time, midi: note.midi, isHold: note.holdDuration > 0, perfect, meteorId: note.id };
  }

  release(lane: number): void {
    const hold = this.activeHolds.get(lane);
    if (!hold) return;
    const holdRatio =
      hold.note.holdDuration > 0
        ? Math.max(0, Math.min(1, (this.time - hold.note.time) / hold.note.holdDuration))
        : 1;
    const completed =
      this.time >= hold.note.endTime - HOLD_END_TOLERANCE ||
      holdRatio >= HOLD_COMPLETE_RATIO;
    this.completeHold(lane, hold.note, completed);
    this.scheduleCompletionIfAllResolved(this.time);
  }

  releaseAll(): void {
    for (const lane of Array.from(this.activeHolds.keys())) {
      this.release(lane);
    }
  }

  frame(): RhythmFrame {
    const tiles: RhythmTile[] = [];
    for (let i = 0; i < this.chart.length; i++) {
      const status = this.statuses[i];
      if (status !== 'pending' && status !== 'holding') continue;
      const note = this.chart[i];
      const progress = this.tileProgress(note.time);
      if (progress < 0) {
        // Since chart is monotonic in note.time, earlier notes wouldn't break forever,
        // so only skip notes not yet entering the board.
        continue;
      }
      const isHold = note.holdDuration > 0;
      const holding = status === 'holding';
      const tailProgress = isHold ? this.tileProgress(note.endTime) : progress;
      const holdRatio =
        isHold && holding
          ? Math.max(0, Math.min(1, (this.time - note.time) / note.holdDuration))
          : 0;

      tiles.push({
        id: note.id,
        lane: note.lane,
        progress: holding ? 1 : progress,
        tailProgress,
        isHold,
        holding,
        holdRatio,
      });
    }

    const segmentInfo = this.activeSegmentInfo();
    const musicGainScale = this.computeMusicGainScale();

    return {
      title: this.song.title,
      tiles,
      score: this.score,
      streak: this.streak,
      bestStreak: this.bestStreak,
      hits: this.hits,
      total: this.chart.length,
      health: this.health,
      maxHealth: MAX_RHYTHM_HEALTH,
      shieldBroken: this.health <= 0,
      meteorsCrashed: this.meteorsCrashed,
      defeated: this.defeated,
      finished: this.finished,
      feedback: this.feedback,
      feedbackId: this.feedbackId,
      feedbackLane: this.feedbackLane,
      impact: this.impact,
      crashEventId: this.crashEventId,
      lastCrashLane: this.lastCrashLane,
      lastCrashSeverity: this.lastCrashSeverity,
      lastCrashDamage: this.lastCrashDamage,
      activeHoldLanes: Array.from(this.activeHolds.keys()),
      crowdCue: this.crowdCue,
      crowdCueId: this.crowdCueId,
      countdown: Math.max(0, Math.ceil(-this.time)),
      phaseLabel: segmentInfo.label,
      phaseIndex: segmentInfo.index,
      activeBpm: this.segments[segmentInfo.index]?.bpm ?? this.resolveActiveBpm(),
      musicGainScale,
      recoveryNeeded: this.missStreak >= 3,
    };
  }

  private computeMusicGainScale(): number {
    if (this.missStreak <= 0) return 1.0;
    if (this.missStreak === 1) return 0.85;
    if (this.missStreak === 2) return 0.7;
    // Keep the pulse audible so players can find their way back in.
    return 0.55;
  }

  private activeSegmentInfo(): { index: number; label: string | null } {
    if (this.segments.length === 0) return { index: 0, label: null };
    const t = Math.max(0, this.time);
    let acc = 0;
    for (let i = 0; i < this.segments.length; i++) {
      acc += this.segments[i].durationSec;
      if (t < acc) {
        return { index: i, label: this.segments[i].label ?? null };
      }
    }
    const lastIdx = this.segments.length - 1;
    return { index: lastIdx, label: this.segments[lastIdx].label ?? null };
  }

  private resolveActiveBpm(): number {
    const t = Math.max(0, this.time);
    let bpm = this.song.bpm;
    for (let i = 0; i < this.chart.length; i++) {
      const note = this.chart[i];
      if (note.time <= t) {
        bpm = note.bpm;
      } else {
        break;
      }
    }
    return bpm;
  }

  private tileProgress(targetTime: number): number {
    return 1 + (this.time - targetTime) / RHYTHM_TRAVEL;
  }

  private laneHitWindow(index: number): number {
    const note = this.chart[index];
    let nearestDelta = Infinity;
    for (let j = index - 1; j >= 0; j--) {
      if (this.chart[j].lane === note.lane) {
        nearestDelta = Math.min(nearestDelta, Math.abs(note.time - this.chart[j].time) / 2);
        break;
      }
    }
    for (let j = index + 1; j < this.chart.length; j++) {
      if (this.chart[j].lane === note.lane) {
        nearestDelta = Math.min(nearestDelta, Math.abs(this.chart[j].time - note.time) / 2);
        break;
      }
    }
    return Math.min(HIT_WINDOW, nearestDelta);
  }

  private findPendingNoteInLane(lane: number): number {
    let bestIdx = -1;
    let bestDelta = Infinity;
    for (let i = 0; i < this.chart.length; i++) {
      if (this.statuses[i] !== 'pending') continue;
      const note = this.chart[i];
      if (note.lane !== lane) continue;
      const delta = Math.abs(this.time - note.time);
      const win = this.laneHitWindow(i);
      if (delta <= win && delta < bestDelta) {
        bestIdx = i;
        bestDelta = delta;
      }
    }
    return bestIdx;
  }

  private completeHold(lane: number, note: Meteor, completedFull: boolean): void {
    this.activeHolds.delete(lane);
    if (completedFull) {
      this.statuses[note.id] = 'done';
      this.hits++;
      this.score += 80;
      const milestone = this.streak > 0 && this.streak % STREAK_STEP === 0;
      this.announce(milestone ? FEEDBACK.CHEER : FEEDBACK.HIT, lane);
      this.impact = { lane, progress: 1, perfect: true };
      return;
    }

    // Releasing an incomplete hold note deducts 0.1 shield; if it hits 0 it breaks the shield without defeat
    this.statuses[note.id] = 'missed';
    this.streak = 0;
    this.missStreak++;
    const hadShield = this.health > 0;
    this.crashEventId++;
    this.lastCrashLane = lane;

    if (hadShield) {
      this.health = roundTenth(Math.max(0, this.health - 0.1));
      this.lastCrashDamage = 0.1;
      if (this.health <= 0) {
        this.lastCrashSeverity = 'break';
        this.signalCrowd(CROWD_CUE.GASP);
        this.announce(FEEDBACK.SHIELD_BREAK, lane);
        this.scheduleCompletionIfAllResolved(this.time);
        return;
      }
      this.lastCrashSeverity = 'graze';
    } else {
      this.lastCrashDamage = 0;
      this.lastCrashSeverity = 'graze';
    }

    if (this.missStreak % GASP_STEP === 0) this.signalCrowd(CROWD_CUE.GASP);
    this.announce(FEEDBACK.PARTIAL, lane);
    this.scheduleCompletionIfAllResolved(this.time);
  }

  private registerWrongTap(lane: number): void {
    this.streak = 0;
    this.missStreak++;
    if (this.missStreak % GASP_STEP === 0) this.signalCrowd(CROWD_CUE.GASP);
    this.announce(FEEDBACK.MISS, lane);
  }

  private recordMeteorCrash(lane: number, atTime: number): void {
    this.streak = 0;
    this.missStreak++;
    this.meteorsCrashed++;
    this.crashEventId++;
    this.lastCrashLane = lane;
    this.lastCrashDamage = 1;

    // Only if shield was ALREADY broken can the incoming meteor enter and defeat the stage
    if (this.health <= 0) {
      this.defeated = true;
      this.finished = true;
      this.lastCrashSeverity = 'fatal';
      this.activeHolds.clear();
      this.signalCrowd(CROWD_CUE.GASP);
      this.announce(FEEDBACK.DEFEAT, lane);
      return;
    }

    this.health = roundTenth(Math.max(0, this.health - 1));
    if (this.health <= 0) {
      this.lastCrashSeverity = 'break';
      this.signalCrowd(CROWD_CUE.GASP);
      this.announce(FEEDBACK.SHIELD_BREAK, lane);
      this.scheduleCompletionIfAllResolved(atTime);
      return;
    }

    this.lastCrashSeverity = 'impact';
    if (this.missStreak % GASP_STEP === 0) this.signalCrowd(CROWD_CUE.GASP);
    this.announce(FEEDBACK.CRASH, lane);
    this.scheduleCompletionIfAllResolved(atTime);
  }

  private scheduleCompletionIfAllResolved(referenceTime: number): void {
    if (this.defeated || this.endAt < Infinity) return;
    const allResolved = this.statuses.every(
      (status) => status === 'done' || status === 'missed',
    );
    if (!allResolved) return;

    const minSongDuration = this.song.audioDurationSec ?? 0;
    this.endAt = Math.max(referenceTime + 0.65, minSongDuration);
  }

  private checkSongEnd(): void {
    if (this.defeated || this.finished) return;
    if (this.endAt === Infinity) {
      const allResolved = this.statuses.every(
        (status) => status === 'done' || status === 'missed',
      );
      if (allResolved) {
        this.scheduleCompletionIfAllResolved(this.time);
      }
    }
    if (!this.finished && this.time >= this.endAt) {
      this.finished = true;
      this.announce(FEEDBACK.FINISH, null);
    }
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
}
