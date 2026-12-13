import * as THREE from 'three';
import { oval } from './organicGeometry';

interface Walker {
  x: number;
  z: number;
}

// An impulse bends the plant away from the passerby. The spring keeps moving
// after they leave, rather than snapping back at the edge of the radius.
export class BranchSpring {
  x = 0;
  z = 0;
  private vx = 0;
  private vz = 0;

  constructor(private readonly px: number, private readonly pz: number) {}

  update(dt: number, walkers: readonly Walker[]): void {
    let x = 0;
    let z = 0;
    for (const walker of walkers) {
      const dx = this.px - walker.x;
      const dz = this.pz - walker.z;
      const d2 = dx * dx + dz * dz;
      if (d2 >= 9) continue;
      const force = (1 - d2 / 9) ** 2 / Math.max(0.6, Math.sqrt(d2));
      x += dx * force;
      z += dz * force;
    }
    // Exact damped spring for a stationary target during this frame.
    const damping = 3.5;
    const stiffness = 115;
    const frequency = Math.sqrt(stiffness - damping ** 2);
    const decay = Math.exp(-damping * dt);
    const c = decay * Math.cos(frequency * dt);
    const s = decay * Math.sin(frequency * dt) / frequency;
    const dx = this.x - x;
    const dz = this.z - z;
    this.x = x + dx * (c + damping * s) + this.vx * s;
    this.z = z + dz * (c + damping * s) + this.vz * s;
    this.vx = this.vx * (c - damping * s) - dx * stiffness * s;
    this.vz = this.vz * (c - damping * s) - dz * stiffness * s;
  }
}

const leaves = 7;

export class FoliageMotion {
  private readonly transform = new THREE.Object3D();
  private readonly springs: BranchSpring[];
  private readonly fronds: THREE.InstancedMesh;

  constructor(
    private readonly crowns: THREE.InstancedMesh,
    private readonly spots: readonly [number, number][],
  ) {
    this.springs = spots.map(([x, z]) => new BranchSpring(x, z));
    // A tapered leaf with the pivot at the stem, shared by every palm.
    const geometry = oval(0.88, 0.22, 2.08, 10);
    geometry.translate(0, 0, 1.04);
    this.fronds = new THREE.InstancedMesh(
      geometry, new THREE.MeshStandardMaterial({ color: 0x4eae39, roughness: 0.8 }),
      spots.length * leaves,
    );
    this.fronds.castShadow = true;
    this.fronds.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    crowns.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    crowns.parent?.add(this.fronds);
    this.update(0, 0, []);
  }

  update(dt: number, time: number, walkers: readonly Walker[]): void {
    const pivot = this.transform;
    for (let i = 0; i < this.spots.length; i++) {
      const [x, z] = this.spots[i];
      const spring = this.springs[i];
      spring.update(dt, walkers);
      const phase = time * 1.85 + x * 0.27 + z * 0.19;
      const sway = Math.sin(phase) * 0.085 + spring.x * 0.34;
      const lean = Math.cos(phase * 0.8) * 0.05 + spring.z * 0.34;
      const size = 1 + (i % 3) * 0.15;
      pivot.position.set(x + sway, 3.2 * (0.85 + (i % 4) * 0.18), z + lean);
      pivot.rotation.set(lean, i * 0.9, -sway, 'XYZ');
      pivot.scale.setScalar(size);
      pivot.updateMatrix();
      this.crowns.setMatrixAt(i, pivot.matrix);

      pivot.position.y += 0.55 * size;
      for (let j = 0; j < leaves; j++) {
        const angle = i + j * 2 * Math.PI / leaves;
        const bend = sway * Math.sin(angle) + lean * Math.cos(angle);
        const flutter = Math.sin(phase * 1.7 + j) * 0.09;
        pivot.rotation.set(0.26 + bend + flutter, angle, flutter, 'YXZ');
        pivot.updateMatrix();
        this.fronds.setMatrixAt(i * leaves + j, pivot.matrix);
      }
    }
    this.crowns.instanceMatrix.needsUpdate = true;
    this.fronds.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    this.fronds.removeFromParent();
    this.fronds.geometry.dispose();
    if (!Array.isArray(this.fronds.material)) this.fronds.material.dispose();
    this.fronds.dispose();
  }
}
