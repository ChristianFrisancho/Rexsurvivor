import type { DinoClass, Point2D } from '../types/gameTypes';

export const EXTINCTION_THRESHOLD_SECONDS = 30;
export const MAX_SPICY_OVERHEAT = 3;
export const LASER_MELTDOWN_DURATION = 25;
export const ICE_CUBE_SPAWN_TIME = 120;
export const CRYO_S3_MARKER_COUNT = 3;

export const GAME_CONFIG = {
  viewport: {
    width: 1280,
    height: 720,
  },
  world: {
    width: 2000,
    height: 1500,
    tileSize: 48,
    kitchenBounds: {
      minX: 700,
      maxX: 1300,
      minY: 500,
      maxY: 1000,
    },
    laserCorePos: { x: 1000, y: 750 } as Point2D,
    gates: {
      north: { x: 1000, y: 475 } as Point2D,
      south: { x: 1000, y: 1025 } as Point2D,
      west: { x: 675, y: 750 } as Point2D,
      east: { x: 1325, y: 750 } as Point2D,
    },
  },
  openWorld: {
    halfWidth: 86,
    halfDepth: 68,
  },
  timers: {
    meteorSeconds: 240,
    meteorUrgentThresholdSeconds: 45,
    extinctionThresholdSeconds: EXTINCTION_THRESHOLD_SECONDS,
    hatWindupSeconds: 0.2,
    hatFlightSeconds: 0.45,
    hatCatchSeconds: 0.15,
    hatBounceSeconds: 0.32,
    hatCooldownSeconds: 1.5,
    nodeRegenSeconds: 6.0,
    playerHarvestSeconds: 1.2,
    dinobotHarvestSeconds: 4.0,
    chopBaseSeconds: 1.8,
    cookRawMeatSeconds: 4.5,
    cookChoppedMeatSeconds: 2.5,
    burnGraceSeconds: 4.0,
    fireSpreadSeconds: 16.0,
    extinguishSeconds: 0.9,
    totemChannelSeconds: 2.5,
    miniDinoDurationSeconds: 45,
    puzzleResetCooldownSeconds: 4.0,
    pterodactylIntervalSeconds: 28,
    wildfireIntervalSeconds: 45,
  },
  audio: {
    dinoVocalizations: {
      globalCooldownSeconds: 1.6,
      perDinoCooldownSeconds: 3.2,
      ambientIntervalMinSeconds: 9.0,
      ambientIntervalMaxSeconds: 16.0,
      pitchVariationRatio: 0.14,
      speciesBasePitch: {
        VELOCIRAPTOR: 1.15,
        TRICERATOPS: 0.78,
        PYRORAPTOR: 1.0,
        PTERODACTYL: 1.35,
        MINI_DINO: 1.55,
      },
    },
  },
  atmosphere: {
    pterodactylDanger: {
      tintColorHex: '#ff2222',
      tintColor: 0xff2222,
      targetAlpha: 0.16,
      oscillationAmplitude: 0.025,
      transitionSpeed: 2.5,
      musicStepSec: 0.193,
    },
  },
  extinction: {
    thresholdSeconds: EXTINCTION_THRESHOLD_SECONDS,
    tintColorHex: '#cc0000',
    tintColor: 0xcc0000,
    baseAlpha: 0.30,
    pulseMaxAlpha: 0.40,
    pulseHz: 1.0,
    alarmIntervalSeconds: 1.0,
    cameraShakeIntensity: 0.38,
    musicStepSec: 0.125,
  },
  stocks: {
    meatInitial: 2,
    meatMax: 8,
    chiliInitial: 2,
    chiliMax: 6,
  },
  laser: {
    tacoClassicCharge: 15,
    tacoSpicyCharge: 25,
    goldenChiliCharge: 35,
    pterodactylThreshold: 30,
    maxSpicyOverheat: MAX_SPICY_OVERHEAT,
    meltdownDurationSeconds: LASER_MELTDOWN_DURATION,
    iceCubeSpawnTimeSeconds: ICE_CUBE_SPAWN_TIME,
    cryoMarkerCount: CRYO_S3_MARKER_COUNT,
  },
  dinos: {
    velociraptorSpeed: 310,
    triceratopsSpeed: 225,
    pyroraptorSpeed: 255,
    triceratopsChopMultiplier: 2.2,
    dashCooldownSeconds: 3.0,
    dashDurationSeconds: 0.22,
    dashSpeedMultiplier: 2.25,
    chargeCooldownSeconds: 4.0,
    chargeDurationSeconds: 0.28,
    chargeSpeedMultiplier: 2.4,
    flameCooldownSeconds: 4.5,
    flameRangePx: 145,
    interactRangePx: 86,
  } as const,
  hazards: {
    maxActiveFires: 12,
    extinguishRangePx: 120,
    pterodactylsPerRaid: 3,
    pterodactylSpeed: 245,
    pterodactylFleeSpeed: 340,
    pterodactylRepelRangePx: 180,
  },
  colors: {
    velociraptor: 0x38b000,
    triceratops: 0x2563eb,
    pyroraptor: 0xef4444,
    kitchenFloorA: 0xf4d39c,
    kitchenFloorB: 0xe6be83,
    volcanicFloor: 0x4b2e2b,
    ruinsFloor: 0x5c6473,
    dangerFloor: 0x2b3a2e,
    stoneWall: 0x6b7280,
    laserCyan: 0x38bdf8,
    gold: 0xfacc15,
    fireOrange: 0xf97316,
  },
} as const;

export function getDinoSpeed(dinoClass: DinoClass): number {
  switch (dinoClass) {
    case 'VELOCIRAPTOR':
      return GAME_CONFIG.dinos.velociraptorSpeed;
    case 'TRICERATOPS':
      return GAME_CONFIG.dinos.triceratopsSpeed;
    case 'PYRORAPTOR':
      return GAME_CONFIG.dinos.pyroraptorSpeed;
  }
}

export function getDinoAbilityCooldown(dinoClass: DinoClass): number {
  switch (dinoClass) {
    case 'VELOCIRAPTOR':
      return GAME_CONFIG.dinos.dashCooldownSeconds;
    case 'TRICERATOPS':
      return GAME_CONFIG.dinos.chargeCooldownSeconds;
    case 'PYRORAPTOR':
      return GAME_CONFIG.dinos.flameCooldownSeconds;
  }
}

export function getDinoSpanishLabel(dinoClass: DinoClass): string {
  switch (dinoClass) {
    case 'VELOCIRAPTOR':
      return 'Velociraptor';
    case 'TRICERATOPS':
      return 'Triceratops';
    case 'PYRORAPTOR':
      return 'Pyroraptor';
  }
}

export function getDinoAbilityLabel(dinoClass: DinoClass): string {
  switch (dinoClass) {
    case 'VELOCIRAPTOR':
      return 'Dash';
    case 'TRICERATOPS':
      return 'Embestida';
    case 'PYRORAPTOR':
      return 'Cono de Fuego';
  }
}
