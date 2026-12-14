export type ControlAction =
  | 'p1Up'
  | 'p1Down'
  | 'p1Left'
  | 'p1Right'
  | 'p1Interact'
  | 'p1Hat'
  | 'p1Ability'
  | 'p2Up'
  | 'p2Down'
  | 'p2Left'
  | 'p2Right'
  | 'p2Interact'
  | 'p2Ability'
  | 'rhythmLane0'
  | 'rhythmLane1'
  | 'rhythmLane2'
  | 'rhythmLane3'
  | 'rhythmLane4'
  | 'camera'
  | 'warpHome'
  | 'mute';

export type KeyBindings = Record<ControlAction, string>;
export type ControlGroup = 'P1' | 'P2' | 'RHYTHM' | 'UTIL';

export interface ControlActionMeta {
  action: ControlAction;
  group: ControlGroup;
  label: string;
}

export const KEYBINDINGS_STORAGE_KEY = 'rexsurvivor_keybindings_v1';

export const DEFAULT_KEY_BINDINGS: KeyBindings = {
  p1Up: 'KeyW',
  p1Down: 'KeyS',
  p1Left: 'KeyA',
  p1Right: 'KeyD',
  p1Interact: 'KeyE',
  p1Hat: 'KeyQ',
  p1Ability: 'KeyF',
  p2Up: 'ArrowUp',
  p2Down: 'ArrowDown',
  p2Left: 'ArrowLeft',
  p2Right: 'ArrowRight',
  p2Interact: 'Enter',
  p2Ability: 'ShiftRight',
  rhythmLane0: 'KeyS',
  rhythmLane1: 'KeyD',
  rhythmLane2: 'KeyF',
  rhythmLane3: 'KeyJ',
  rhythmLane4: 'KeyK',
  camera: 'KeyC',
  warpHome: 'KeyH',
  mute: 'KeyM',
};

export const CONTROL_ACTION_META: readonly ControlActionMeta[] = [
  { action: 'p1Up', group: 'P1', label: 'Arriba' },
  { action: 'p1Down', group: 'P1', label: 'Abajo' },
  { action: 'p1Left', group: 'P1', label: 'Izquierda' },
  { action: 'p1Right', group: 'P1', label: 'Derecha' },
  { action: 'p1Interact', group: 'P1', label: 'Interactuar / Picar' },
  { action: 'p1Hat', group: 'P1', label: 'Lanzar Sombrero' },
  { action: 'p1Ability', group: 'P1', label: 'Habilidad Especial' },

  { action: 'p2Up', group: 'P2', label: 'J2 Arriba' },
  { action: 'p2Down', group: 'P2', label: 'J2 Abajo' },
  { action: 'p2Left', group: 'P2', label: 'J2 Izquierda' },
  { action: 'p2Right', group: 'P2', label: 'J2 Derecha' },
  { action: 'p2Interact', group: 'P2', label: 'J2 Interactuar' },
  { action: 'p2Ability', group: 'P2', label: 'J2 Habilidad' },

  { action: 'rhythmLane0', group: 'RHYTHM', label: 'Carril 1 (Piano Tiles)' },
  { action: 'rhythmLane1', group: 'RHYTHM', label: 'Carril 2 (Piano Tiles)' },
  { action: 'rhythmLane2', group: 'RHYTHM', label: 'Carril 3 (Piano Tiles)' },
  { action: 'rhythmLane3', group: 'RHYTHM', label: 'Carril 4 (Piano Tiles)' },
  { action: 'rhythmLane4', group: 'RHYTHM', label: 'Carril 5 (Piano Tiles)' },

  { action: 'camera', group: 'UTIL', label: 'Cambiar Cámara' },
  { action: 'warpHome', group: 'UTIL', label: 'Volver a La Taquería' },
  { action: 'mute', group: 'UTIL', label: 'Silenciar Audio' },
];

const SPECIAL_KEY_LABELS: Record<string, string> = {
  ArrowUp: '↑',
  ArrowDown: '↓',
  ArrowLeft: '←',
  ArrowRight: '→',
  Space: 'Espacio',
  Enter: 'Enter',
  NumpadEnter: 'NumEnter',
  ShiftLeft: 'Shift Izq',
  ShiftRight: 'Shift Der',
  ControlLeft: 'Ctrl Izq',
  ControlRight: 'Ctrl Der',
  AltLeft: 'Alt Izq',
  AltRight: 'Alt Der',
  Tab: 'Tab',
  Semicolon: ';',
  Comma: ',',
  Period: '.',
  Slash: '/',
  Backquote: '`',
  BracketLeft: '[',
  BracketRight: ']',
  Minus: '-',
  Equal: '=',
  Backslash: '\\',
  Quote: "'",
};

export function formatKeyCodeLabel(code: string): string {
  const trimmed = code.trim();
  if (!trimmed) return '?';
  if (SPECIAL_KEY_LABELS[trimmed]) {
    return SPECIAL_KEY_LABELS[trimmed];
  }
  if (trimmed.startsWith('Key') && trimmed.length === 4) {
    return trimmed.slice(3).toUpperCase();
  }
  if (trimmed.startsWith('Digit') && trimmed.length === 6) {
    return trimmed.slice(5);
  }
  if (trimmed.startsWith('Numpad') && trimmed.length === 7) {
    return `Num${trimmed.slice(6)}`;
  }
  return trimmed;
}

function getConflictScope(action: ControlAction): 'RHYTHM' | 'WORLD' {
  return action.startsWith('rhythm') ? 'RHYTHM' : 'WORLD';
}

export function rebindControlAction(
  bindings: KeyBindings,
  action: ControlAction,
  newCode: string,
): KeyBindings {
  const code = newCode.trim();
  if (!code) return bindings;

  const previousCode = bindings[action];
  if (previousCode === code) return bindings;

  const scope = getConflictScope(action);
  const next: KeyBindings = { ...bindings, [action]: code };

  for (const meta of CONTROL_ACTION_META) {
    if (meta.action === action) continue;
    if (getConflictScope(meta.action) !== scope) continue;
    if (bindings[meta.action] === code) {
      next[meta.action] = previousCode;
    }
  }

  return next;
}

export function loadKeyBindings(): KeyBindings {
  if (typeof localStorage === 'undefined') {
    return { ...DEFAULT_KEY_BINDINGS };
  }
  try {
    const raw = localStorage.getItem(KEYBINDINGS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_KEY_BINDINGS };
    const parsed = JSON.parse(raw) as Partial<Record<ControlAction, unknown>>;
    const merged: KeyBindings = { ...DEFAULT_KEY_BINDINGS };
    for (const meta of CONTROL_ACTION_META) {
      const candidate = parsed?.[meta.action];
      if (typeof candidate === 'string' && candidate.trim().length > 0) {
        merged[meta.action] = candidate.trim();
      }
    }
    return merged;
  } catch {
    return { ...DEFAULT_KEY_BINDINGS };
  }
}

export function saveKeyBindings(bindings: KeyBindings): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(KEYBINDINGS_STORAGE_KEY, JSON.stringify(bindings));
  } catch {
    // Ignore storage quota or private-mode failures.
  }
}

export function resetKeyBindings(): KeyBindings {
  const fresh = { ...DEFAULT_KEY_BINDINGS };
  saveKeyBindings(fresh);
  return fresh;
}

export function getRhythmLaneKeys(
  bindings: KeyBindings,
): [string, string, string, string, string] {
  return [
    bindings.rhythmLane0,
    bindings.rhythmLane1,
    bindings.rhythmLane2,
    bindings.rhythmLane3,
    bindings.rhythmLane4,
  ];
}

export function getRhythmLaneLabels(
  bindings: KeyBindings,
): [string, string, string, string, string] {
  return [
    formatKeyCodeLabel(bindings.rhythmLane0),
    formatKeyCodeLabel(bindings.rhythmLane1),
    formatKeyCodeLabel(bindings.rhythmLane2),
    formatKeyCodeLabel(bindings.rhythmLane3),
    formatKeyCodeLabel(bindings.rhythmLane4),
  ];
}
