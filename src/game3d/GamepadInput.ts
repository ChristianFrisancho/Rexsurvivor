export interface GamepadPadState {
  connected: boolean;
  moveX: number;
  moveZ: number;
  justInteract: boolean;
  holdInteract: boolean;
  justHat: boolean;
  justAbility: boolean;
  justPause: boolean;
  justCamera: boolean;
}

const EMPTY_PAD: GamepadPadState = {
  connected: false,
  moveX: 0,
  moveZ: 0,
  justInteract: false,
  holdInteract: false,
  justHat: false,
  justAbility: false,
  justPause: false,
  justCamera: false,
};

interface PrevButtons {
  interact: boolean;
  hat: boolean;
  ability: boolean;
  pause: boolean;
  camera: boolean;
}

export class GamepadInput {
  private readonly prev: [PrevButtons, PrevButtons] = [
    { interact: false, hat: false, ability: false, pause: false, camera: false },
    { interact: false, hat: false, ability: false, pause: false, camera: false },
  ];

  poll(): [GamepadPadState, GamepadPadState] {
    if (
      typeof navigator === 'undefined' ||
      typeof navigator.getGamepads !== 'function'
    ) {
      return [{ ...EMPTY_PAD }, { ...EMPTY_PAD }];
    }

    const rawPads = navigator.getGamepads();
    const active: Gamepad[] = [];
    for (let i = 0; i < rawPads.length; i++) {
      const gp = rawPads[i];
      if (gp && gp.connected) {
        active.push(gp);
      }
    }

    return [
      this.readPad(active[0] ?? null, 0),
      this.readPad(active[1] ?? null, 1),
    ];
  }

  private readPad(gp: Gamepad | null, slot: 0 | 1): GamepadPadState {
    if (!gp) {
      this.prev[slot] = {
        interact: false,
        hat: false,
        ability: false,
        pause: false,
        camera: false,
      };
      return { ...EMPTY_PAD };
    }

    const deadzone = 0.22;
    const rawX = gp.axes[0] ?? 0;
    const rawZ = gp.axes[1] ?? 0;
    let moveX = Math.abs(rawX) > deadzone ? rawX : 0;
    let moveZ = Math.abs(rawZ) > deadzone ? rawZ : 0;

    // D-pad override/supplement
    if (gp.buttons[14]?.pressed) moveX = -1;
    if (gp.buttons[15]?.pressed) moveX = 1;
    if (gp.buttons[12]?.pressed) moveZ = -1;
    if (gp.buttons[13]?.pressed) moveZ = 1;

    const interact = Boolean(gp.buttons[0]?.pressed || gp.buttons[2]?.pressed);
    const ability = Boolean(gp.buttons[1]?.pressed || gp.buttons[7]?.pressed);
    const hat = Boolean(
      gp.buttons[3]?.pressed || gp.buttons[4]?.pressed || gp.buttons[5]?.pressed,
    );
    const pause = Boolean(gp.buttons[9]?.pressed);
    const camera = Boolean(gp.buttons[8]?.pressed);

    const p = this.prev[slot];
    const state: GamepadPadState = {
      connected: true,
      moveX: Math.max(-1, Math.min(1, moveX)),
      moveZ: Math.max(-1, Math.min(1, moveZ)),
      holdInteract: interact,
      justInteract: interact && !p.interact,
      justHat: hat && !p.hat,
      justAbility: ability && !p.ability,
      justPause: pause && !p.pause,
      justCamera: camera && !p.camera,
    };

    p.interact = interact;
    p.hat = hat;
    p.ability = ability;
    p.pause = pause;
    p.camera = camera;

    return state;
  }
}
