export type DinoClass = 'VELOCIRAPTOR' | 'TRICERATOPS' | 'PYRORAPTOR';

export type IngredientType =
  | 'TORTILLA'
  | 'MEAT'
  | 'CHILI'
  | 'TACO_CLASSIC'
  | 'TACO_SPICY'
  | 'GOLDEN_CHILI'
  | 'MAGMA_CHILI'
  | 'SUN_TACO_RELIC'
  | 'CRYO_CRYSTAL'
  | 'CRYO_S3_CUBE'
  | 'MAGMA_EMBER'
  | 'EXTINGUISHER';

export type ItemState = 'RAW' | 'CHOPPED' | 'COOKED' | 'BURNED' | 'READY';

export interface CarriedItem {
  type: IngredientType;
  state: ItemState;
}

export type StationType =
  | 'CRATE_TORTILLA'
  | 'CRATE_MEAT'
  | 'CRATE_CHILI'
  | 'CHOP_BOARD'
  | 'COMAL'
  | 'ASSEMBLY'
  | 'TRASH'
  | 'EXTINGUISHER_STAND'
  | 'LASER_CORE';

export type DinobotState =
  | 'IDLE'
  | 'MOVING_TO_RESOURCE'
  | 'HARVESTING'
  | 'RETURNING_TO_CRATE'
  | 'DEPOSITING'
  | 'HOLDING_PLATE';

export type GameMode = '1P' | '2P';
export type PlayStyle = 'MISSION' | 'FREE_ROAM' | 'MUSIC_CHILL';
export type CameraPreset = 'ADVENTURE' | 'CLOSE' | 'TACTICAL';
export type DifficultyLevel = 'NORMAL' | 'VOLCANIC' | 'EXTINCTION';
export type MasteryRank = 'S' | 'A' | 'B' | 'C';

export interface CompassTargetSnapshot {
  arrow: string;
  distanceMeters: number;
  label: string;
  color: string;
}

export interface SpecialOrderHudSnapshot {
  label: string;
  requiredType: 'TACO_CLASSIC' | 'TACO_SPICY';
  timeRemaining: number;
  totalDuration: number;
  bonusCharge: number;
}

export interface MiniMapSnapshot {
  realm: string;
  dinos: { x: number; z: number; id: 1 | 2; hasHat: boolean }[];
  portals: { x: number; z: number; color: string; conquered: boolean }[];
  relics: { x: number; z: number }[];
  fires: { x: number; z: number }[];
  cryoMarkers: { x: number; z: number }[];
  realmObjectives: { title: string; steps: { label: string; done: boolean }[] } | null;
}

export interface AssemblySlots {
  hasTortilla: boolean;
  hasCookedMeat: boolean;
  choppedChilies: number;
  isBurned?: boolean;
}

export interface Point2D {
  x: number;
  y: number;
}

export interface DinoHudSnapshot {
  id: 1 | 2;
  dinoClass: DinoClass;
  hasHat: boolean;
  isDinobot: boolean;
  dinobotState: DinobotState;
  carriedItem: CarriedItem | null;
  abilityCooldownRemaining: number;
  abilityCooldownTotal: number;
  hatCooldownRemaining: number;
  hatCooldownTotal: number;
}

export interface OffscreenAlert {
  id: string;
  kind: 'FIRE' | 'PTERODACTYL' | 'CRYO';
  worldX: number;
  worldY: number;
  label: string;
}

export interface HudSnapshot {
  mode: GameMode;
  playStyle: PlayStyle;
  difficulty: DifficultyLevel;
  activeRealm: string;
  cameraMode: CameraPreset;
  relicsCollected: number;
  relicsTotal: number;
  worldsConquered: number;
  worldsTotal: number;
  laserCharge: number;
  spicyHeatLevel: number;
  isCriticalOverheat: boolean;
  meltdownRemaining: number;
  timeRemaining: number;
  tacosDelivered: number;
  comboStreak: number;
  comboTimerRatio: number;
  specialOrder: SpecialOrderHudSnapshot | null;
  nearestAssembly: AssemblySlots | null;
  compass: CompassTargetSnapshot | null;
  gamepadConnected: boolean;
  meatStock: number;
  meatMax: number;
  chiliStock: number;
  chiliMax: number;
  activeFires: number;
  miniDinoRemaining: number;
  muted: boolean;
  dinos: [DinoHudSnapshot, DinoHudSnapshot];
  alerts: OffscreenAlert[];
  minimapData: MiniMapSnapshot;
  cameraView: {
    x: number;
    y: number;
    width: number;
    height: number;
  };
}

export interface HudBannerEvent {
  text: string;
  color: string;
  durationMs?: number;
}

export interface FloatingTextEvent {
  worldX: number;
  worldY: number;
  text: string;
  color: string;
}

export interface GameEndPayload {
  victory: boolean;
  timeRemaining: number;
  tacosDelivered: number;
  mode: GameMode;
  playStyle?: PlayStyle;
  difficulty?: DifficultyLevel;
  rank?: MasteryRank;
  medals?: string[];
  maxComboStreak?: number;
  worldsConquered?: number;
  relicsCollected?: number;
  laserCharge: number;
  defeatReason?: string;
}

export interface ScoreSubmission {
  teamName: string;
  timeRemaining: number;
  tacosDelivered: number;
  mode: GameMode;
}

export interface ScoreEntry extends ScoreSubmission {
  id: string;
  createdAt: string;
}

export interface LeaderboardResponse {
  entries: ScoreEntry[];
  source: 'aws' | 'local';
}

export type BedrockSource = 'bedrock' | 'fallback' | 'local';

export interface BedrockRecipeResponse {
  recipeName: string;
  tagline: string;
  source: BedrockSource;
  modelId?: string;
}

export interface BedrockCoachResponse {
  feedback: string;
  focusSkill: string;
  source: BedrockSource;
  modelId?: string;
}

export interface StationSnapshot {
  id: string;
  type: StationType;
  x: number;
  y: number;
  stock?: number;
  maxStock?: number;
  item?: CarriedItem | null;
  cookProgress?: number;
  burnGraceElapsed?: number;
  isBurned?: boolean;
  assembly?: AssemblySlots;
}
