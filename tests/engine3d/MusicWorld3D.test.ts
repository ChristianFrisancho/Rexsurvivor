import { Group, Scene } from 'three';
import { expect, it, vi } from 'vitest';
import type { InstrumentId } from '../../src/domain/musicStudioLogic';
import { CONCERT_SPOTS, MusicWorld3D, stageHeight } from '../../src/engine3d/MusicWorld3D';

it('centers the blue performer on top of the podium and follows the song clock', () => {
  const physics = { addStaticCylinder: vi.fn(), addStaticOrientedBox: vi.fn() };
  const world = new MusicWorld3D(new Scene(), physics, { emitBurst() {} });
  try {
    const blue = CONCERT_SPOTS[1];
    const ring = world['danceSpotRing'].position;
    expect(blue.x).toBe(ring.x);
    expect(blue.z).toBe(ring.z);
    expect(stageHeight(blue.x, blue.z)).toBeCloseTo(world['podium'].position.y * 2);
    expect(stageHeight(CONCERT_SPOTS[0].x, CONCERT_SPOTS[0].z)).toBe(0);
    world.setRhythmConcert(true, true);
    expect(world['shieldDomeGroup'].visible).toBe(false);
    world.setRhythmConcert(true);
    expect(world['shieldDomeGroup'].visible).toBe(true);
    for (const dt of [1 / 24, 1 / 60, 1 / 120]) {
      world.update(dt, 25, blue.x, blue.z, () => {}, 3.25);
      expect(world.dancePhase).toBeCloseTo(6.5 * Math.PI);
    }
  } finally {
    world.dispose();
  }
});

it('reverses a releasing note without snapping the key, glow or equalizer', () => {
  const physics = { addStaticCylinder: vi.fn(), addStaticOrientedBox: vi.fn() };
  const particles = { emitBurst() {} };
  const world = new MusicWorld3D(new Scene(), physics, particles);
  const key = world['keys3D'][0];
  const midi = key.spec.midi;
  const bar = world['eqBars'][midi % world['eqBars'].length].mesh;
  const steps: number[] = [];
  let time = 0;
  function advance(dt: number): void {
    time += dt;
    world.update(dt, time, key.wx, key.wz, note => steps.push(note));
  }

  try {
    const rest = key.mesh.position.y;
    const idle = bar.scale.y;
    world.triggerNoteVisual(midi);
    advance(0.02);
    const attack = bar.scale.y;
    expect(attack).toBeGreaterThan(idle);
    advance(0.04);
    expect(bar.scale.y).toBeGreaterThan(attack);
    advance(0.1);
    const height = bar.scale.y;
    const pressed = key.mesh.position.y;
    const glow = key.mat.emissiveIntensity;
    expect(pressed).toBeLessThan(rest);

    world.triggerNoteVisual(midi);
    advance(0);
    expect(key.mesh.position.y).toBeCloseTo(pressed, 6);
    expect(key.mat.emissiveIntensity).toBeCloseTo(glow, 6);
    expect(bar.scale.y).toBeCloseTo(height, 6);
    advance(0.03);
    expect(key.mesh.position.y).toBeLessThan(pressed);
    expect(bar.scale.y).toBeGreaterThan(height);
    advance(0.6);
    expect(key.mesh.position.y).toBe(rest);
    expect(key.mesh.rotation.x).toBe(0);
    expect(bar.scale.y).toBeLessThan(height);
    expect(steps).toEqual([midi]);
  } finally {
    world.dispose();
  }
});

it('equips each dinosaur independently and preserves phase across tempo changes', () => {
  const physics = { addStaticCylinder: vi.fn(), addStaticOrientedBox: vi.fn() };
  const world = new MusicWorld3D(new Scene(), physics, { emitBurst() {} });
  const lead = new Group();
  const backing = new Group();
  const instruments: InstrumentId[] = ['PIANO', 'MARIMBA', 'GUITAR', 'SYNTH'];
  const visibleInstruments = (anchor: Group) => anchor.children[0].children
    .filter(child => child.visible)
    .map(child => child.name);
  let time = 0;
  const advance = (dt: number) => world.update(dt, time += dt, 0, 0, () => {});

  try {
    world.equipInstrument(1, lead, 'PIANO');
    world.equipInstrument(2, backing, 'MARIMBA');
    expect(visibleInstruments(lead)).toEqual(['PIANO']);
    expect(visibleInstruments(backing)).toEqual(['MARIMBA']);
    for (const [index, instrument] of instruments.entries()) {
      const bpm = 60 + 30 * index;
      const phase = world.dancePhase;
      world.setPerformance(instrument, bpm);
      world.equipInstrument(1, lead, instrument);
      expect(visibleInstruments(lead)).toEqual([instrument]);
      expect(visibleInstruments(backing)).toEqual(['MARIMBA']);
      expect(world.dancePhase).toBe(phase);
      advance(60 / bpm);
      expect(world.dancePhase - phase).toBeCloseTo(Math.PI * 2);
    }
    world.setPerformance('PIANO', Number.NaN);
    const phase = world.dancePhase;
    advance(60 / 150);
    expect(world.dancePhase - phase).toBeCloseTo(Math.PI * 2);
  } finally {
    world.dispose();
    expect(lead.children).toHaveLength(0);
    expect(backing.children).toHaveLength(0);
  }
});

it('syncs 3D falling meteorites, fires dual laser aura beams + shatter debris, and cleans up cleanly', () => {
  const physics = { addStaticCylinder: vi.fn(), addStaticOrientedBox: vi.fn() };
  const emitBurst = vi.fn();
  const world = new MusicWorld3D(new Scene(), physics, { emitBurst });

  try {
    expect(world['cannonGroup'].visible).toBe(false);
    world.setRhythmConcert(true);
    expect(world['cannonGroup'].visible).toBe(true);
    expect(world['shieldDomeGroup'].visible).toBe(true);
    expect(world['shieldArcMesh'].visible).toBe(true);
    expect(world['shieldGridLines'].visible).toBe(true);
    expect(world['shieldRimRing'].visible).toBe(true);

    world.syncRhythmMeteors(
      [
        {
          id: 10,
          lane: 2,
          progress: 0.72,
          tailProgress: 0.72,
          isHold: false,
          holding: false,
          holdRatio: 0,
        },
        {
          id: 11,
          lane: 4,
          progress: 0.92,
          tailProgress: 0.45,
          isHold: true,
          holding: true,
          holdRatio: 0.5,
        },
      ],
      0.016,
      1.0,
    );

    const visibleSlots = world['meteorPool'].filter((s) => s.group.visible);
    expect(visibleSlots).toHaveLength(2);
    expect(visibleSlots.find((s) => s.tileId === 10)?.holdRing.visible).toBe(false);
    expect(visibleSlots.find((s) => s.tileId === 11)?.holdRing.visible).toBe(true);

    world.fireDualCannon(2, true, false, 10);
    expect(world['beamL'].visible).toBe(true);
    expect(world['beamR'].visible).toBe(true);
    expect(world['beamAuraL'].visible).toBe(true);
    expect(world['beamAuraR'].visible).toBe(true);
    expect(world['cannonShockRing'].visible).toBe(true);
    expect(world['shatterDebrisPool'].some((d) => d.mesh.visible && d.life > 0)).toBe(true);
    expect(emitBurst).toHaveBeenCalled();

    emitBurst.mockClear();
    world.setHoldCannonLanes([4]);
    world.update(0.1, 1.0, 0, 0, () => {});
    expect(world['beamL'].visible).toBe(true);
    expect(world['beamR'].visible).toBe(true);
    expect(emitBurst).toHaveBeenCalled();

    // Partial graze (-0.1) deflects off the dome without breaking shield
    emitBurst.mockClear();
    world.setHoldCannonLanes([]);
    world.setShieldHealth(2, 9);
    world.triggerShieldImpact(2, 'graze');
    expect(world['shieldArcMesh'].visible).toBe(true);
    expect(world['shieldImpactRipple'].visible).toBe(true);
    expect(emitBurst).toHaveBeenCalledTimes(1);

    // Non-fatal full meteor impact shatters on the dome canopy above dinos
    emitBurst.mockClear();
    world.triggerShieldImpact(2, 'impact');
    expect(world['shieldArcMesh'].visible).toBe(true);
    expect(world['impactFireball'].visible).toBe(true);
    expect(emitBurst).toHaveBeenCalledTimes(2);

    // Shield-breaking hit collapses dome & bursts shards WITHOUT floor meteor plunge
    emitBurst.mockClear();
    world.triggerShieldImpact(2, 'break');
    expect(world['shieldArcMesh'].visible).toBe(false);
    expect(world['fatalCrashMeteor'].visible).toBe(false);
    expect(world['crashShockRing'].visible).toBe(false);
    expect(world['shieldShatterShards'].some((s) => s.mesh.visible && s.life > 0)).toBe(true);
    expect(emitBurst).toHaveBeenCalledTimes(2);

    // Subsequent unshielded fatal hit plunges meteor straight onto the floor
    emitBurst.mockClear();
    world.triggerMeteorCrash(1, true);
    expect(world['shieldArcMesh'].visible).toBe(false);
    expect(world['fatalCrashMeteor'].visible).toBe(true);
    expect(world['crashShockRing'].visible).toBe(true);
    expect(emitBurst).toHaveBeenCalledTimes(3);

    world.setRhythmConcert(false);
    expect(world['cannonGroup'].visible).toBe(false);
    expect(world['shieldDomeGroup'].visible).toBe(false);
    expect(world['shieldArcMesh'].visible).toBe(false);
    expect(world['fatalCrashMeteor'].visible).toBe(false);
    expect(world['meteorPool'].every((s) => !s.group.visible)).toBe(true);
    expect(world['beamAuraL'].visible).toBe(false);
  } finally {
    world.dispose();
  }
});
