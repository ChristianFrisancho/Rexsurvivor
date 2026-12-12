import { EXTINCTION_THRESHOLD_SECONDS, GAME_CONFIG } from '../config/gameConfig';
import type { PlayStyle } from '../types/gameTypes';

export type DinoVocalSpecies =
  | 'VELOCIRAPTOR'
  | 'TRICERATOPS'
  | 'PYRORAPTOR'
  | 'PTERODACTYL'
  | 'MINI_DINO';

export interface VocalCooldownTracker {
  lastGlobalMs: number;
  lastByKeyMs: Record<string, number>;
}

export function createVocalCooldownTracker(): VocalCooldownTracker {
  return {
    lastGlobalMs: -Infinity,
    lastByKeyMs: {},
  };
}

/**
 * Checks whether a dinosaur vocalization can fire under global and per-dino cooldowns.
 */
export function canPlayDinoVocalization(
  tracker: VocalCooldownTracker,
  dinoKey: string,
  nowMs: number,
  bypassCooldown = false,
): boolean {
  if (bypassCooldown) {
    return true;
  }
  const cfg = GAME_CONFIG.audio.dinoVocalizations;
  if (nowMs - tracker.lastGlobalMs < cfg.globalCooldownSeconds * 1000) {
    return false;
  }
  const lastEntity = tracker.lastByKeyMs[dinoKey] ?? -Infinity;
  if (nowMs - lastEntity < cfg.perDinoCooldownSeconds * 1000) {
    return false;
  }
  return true;
}

/**
 * Records a played vocalization timestamp into the cooldown tracker.
 */
export function recordDinoVocalization(
  tracker: VocalCooldownTracker,
  dinoKey: string,
  nowMs: number,
): void {
  tracker.lastGlobalMs = nowMs;
  tracker.lastByKeyMs[dinoKey] = nowMs;
}

/**
 * Computes randomized pitch multiplier bounded by configured species base pitch and jitter ratio.
 */
export function computeDinoVocalizationPitch(
  species: DinoVocalSpecies,
  randomUnit01: number,
): number {
  const cfg = GAME_CONFIG.audio.dinoVocalizations;
  const clampedUnit = Math.max(0, Math.min(1, randomUnit01));
  const signed = clampedUnit * 2 - 1;
  const basePitch = cfg.speciesBasePitch[species];
  return Number((basePitch * (1 + signed * cfg.pitchVariationRatio)).toFixed(4));
}

export interface AtmosphereOverlayState {
  colorHex: string;
  alpha: number;
  isExtinction: boolean;
  isPterodactylDanger: boolean;
}

export function isExtinctionWindowActive(
  playStyle: PlayStyle,
  timeRemainingSeconds: number,
): boolean {
  return (
    playStyle === 'MISSION' &&
    timeRemainingSeconds > 0 &&
    timeRemainingSeconds <= EXTINCTION_THRESHOLD_SECONDS
  );
}

export function computeExtinctionShakeIntensity(timeRemainingSeconds: number): number {
  const ext = GAME_CONFIG.extinction;
  if (timeRemainingSeconds <= 0 || timeRemainingSeconds > ext.thresholdSeconds) {
    return 0;
  }
  const progress = 1 - timeRemainingSeconds / ext.thresholdSeconds;
  return Number((0.08 + progress * (ext.cameraShakeIntensity - 0.08)).toFixed(4));
}

/**
 * Advances the smooth Pterodactyl danger alpha or Extinction pulsing alpha for DOM/3D overlays.
 */
export function computeNextAtmosphereOverlayState(
  prevAlpha: number,
  dtSeconds: number,
  totalTimeSec: number,
  opts: {
    isPterodactylDanger: boolean;
    isExtinction: boolean;
  },
): AtmosphereOverlayState {
  const safeDt = Math.max(0, Math.min(0.25, dtSeconds));
  if (opts.isExtinction) {
    const ext = GAME_CONFIG.extinction;
    const wave = 0.5 + 0.5 * Math.sin(totalTimeSec * Math.PI * 2 * ext.pulseHz);
    const targetAlpha = ext.baseAlpha + (ext.pulseMaxAlpha - ext.baseAlpha) * wave;
    const blend = Math.min(1, safeDt * 8.0);
    const alpha = prevAlpha + (targetAlpha - prevAlpha) * blend;
    return {
      colorHex: ext.tintColorHex,
      alpha: Number(Math.max(0, Math.min(1, alpha)).toFixed(4)),
      isExtinction: true,
      isPterodactylDanger: opts.isPterodactylDanger,
    };
  }

  const danger = GAME_CONFIG.atmosphere.pterodactylDanger;
  const osc = opts.isPterodactylDanger
    ? Math.sin(totalTimeSec * 5.0) * danger.oscillationAmplitude
    : 0;
  const targetAlpha = opts.isPterodactylDanger ? danger.targetAlpha + osc : 0;
  const blend = Math.min(1, safeDt * danger.transitionSpeed);
  const nextAlpha = prevAlpha + (targetAlpha - prevAlpha) * blend;
  const finalAlpha = nextAlpha < 0.002 && targetAlpha === 0 ? 0 : nextAlpha;

  return {
    colorHex: danger.tintColorHex,
    alpha: Number(Math.max(0, Math.min(1, finalAlpha)).toFixed(4)),
    isExtinction: false,
    isPterodactylDanger: opts.isPterodactylDanger,
  };
}
