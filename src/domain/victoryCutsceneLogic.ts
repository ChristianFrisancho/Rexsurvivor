export const VICTORY_CUTSCENE_TIMINGS = {
  chargeEndSec: 1.15,
  beamEndSec: 2.85,
  explosionPeakSec: 3.45,
  tacoRainStartSec: 3.15,
  modalRevealSec: 4.8,
  skipAllowedSec: 1.9,
} as const;

export type VictoryCutscenePhase = 'CHARGE' | 'BEAM_STRIKE' | 'EXPLOSION' | 'TACO_RAIN';

export interface VictoryCutsceneState {
  phase: VictoryCutscenePhase;
  chargeProgress: number;
  beamScale: number;
  meteorVisible: boolean;
  meteorScale: number;
  meteorJitter: number;
  explosionProgress: number;
  tacoRainActive: boolean;
  shouldRevealEndModal: boolean;
  captionText: string;
}

const PHASE_CAPTIONS: Record<VictoryCutscenePhase, string> = {
  CHARGE: '⚡ ¡LÁSER GIGANTE AL 100% — CARGANDO DISPARO!',
  BEAM_STRIKE: '🔥 ¡IMPACTO DIRECTO AL METEORITO!',
  EXPLOSION: '💥 ¡METEORITO PULVERIZADO!',
  TACO_RAIN: '🌮 ¡LLUVIA DE TACOS JURÁSICOS! (Espacio para resultados)',
};

export function evaluateVictoryCutscene(elapsedSec: number): VictoryCutsceneState {
  const t = Math.max(0, elapsedSec);
  const {
    chargeEndSec,
    beamEndSec,
    explosionPeakSec,
    tacoRainStartSec,
    modalRevealSec,
  } = VICTORY_CUTSCENE_TIMINGS;

  let phase: VictoryCutscenePhase;
  if (t < chargeEndSec) {
    phase = 'CHARGE';
  } else if (t < beamEndSec) {
    phase = 'BEAM_STRIKE';
  } else if (t < explosionPeakSec) {
    phase = 'EXPLOSION';
  } else {
    phase = 'TACO_RAIN';
  }

  const chargeProgress = Math.min(1, t / chargeEndSec);

  let beamScale = 0;
  if (t >= chargeEndSec && t < chargeEndSec + 0.2) {
    beamScale = (t - chargeEndSec) / 0.2;
  } else if (t >= chargeEndSec + 0.2 && t < beamEndSec) {
    beamScale = 0.94 + Math.sin(t * 36) * 0.06;
  } else if (t >= beamEndSec && t < beamEndSec + 0.4) {
    beamScale = Math.max(0, 1 - (t - beamEndSec) / 0.4);
  }

  const strikeRatio =
    t <= chargeEndSec
      ? 0
      : Math.min(1, (t - chargeEndSec) / Math.max(0.01, beamEndSec - chargeEndSec));

  const meteorVisible = t < beamEndSec;
  const meteorScale = 1.85 + strikeRatio * 0.85;
  const meteorJitter = phase === 'BEAM_STRIKE' ? 0.15 + strikeRatio * 0.7 : 0;

  const explosionProgress = t < beamEndSec ? 0 : Math.min(1, (t - beamEndSec) / 0.9);
  const tacoRainActive = t >= tacoRainStartSec;
  const shouldRevealEndModal = t >= modalRevealSec;

  return {
    phase,
    chargeProgress,
    beamScale,
    meteorVisible,
    meteorScale,
    meteorJitter,
    explosionProgress,
    tacoRainActive,
    shouldRevealEndModal,
    captionText: PHASE_CAPTIONS[phase],
  };
}
