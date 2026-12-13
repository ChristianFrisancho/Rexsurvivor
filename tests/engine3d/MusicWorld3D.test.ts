import { Scene } from 'three';
import { expect, it, vi } from 'vitest';
import { MusicWorld3D } from '../../src/engine3d/MusicWorld3D';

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
