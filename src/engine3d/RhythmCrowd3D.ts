import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { response } from './locomotion';
import { oval, softBox, teardrop } from './organicGeometry';

const CUE = { CHEER: 'cheer', GASP: 'gasp' } as const;
type CrowdCue = (typeof CUE)[keyof typeof CUE];

const ROWS = [
  { count: 9, height: 0.62, z: -4.1 },
  { count: 10, height: 1.69, z: -5.68 },
  { count: 9, height: 2.78, z: -7.26 },
] as const;
const CROWD_SIZE = ROWS.reduce((count, row) => count + row.count, 0);
const SKIN_COLORS = [0x59d7aa, 0xffad70, 0x9da7ff, 0xf393b9, 0x72dce8, 0xe5d478];
const CUE_DURATION: Record<CrowdCue, number> = { cheer: 1.1, gasp: 0.64 };

interface Spectator {
  x: number;
  y: number;
  z: number;
  yaw: number;
  size: number;
  phase: number;
}

function buildBody(): THREE.BufferGeometry {
  const pieces: THREE.BufferGeometry[] = [];
  const add = (
    geometry: THREE.BufferGeometry, x: number, y: number, z: number, shade = 0xffffff,
  ): void => {
    // Rounded boxes are non-indexed; the other primitives must match for merging.
    const piece = geometry.index ? geometry.toNonIndexed() : geometry;
    if (piece !== geometry) geometry.dispose();
    const color = new THREE.Color(shade);
    const colors = new Float32Array(piece.getAttribute('position').count * 3);
    for (let i = 0; i < colors.length; i += 3) color.toArray(colors, i);
    piece.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    pieces.push(piece.translate(x, y, z));
  };

  add(teardrop(0.23, 1.08, 8).rotateX(-1.28), 0, 0.68, -0.57, 0xc6d8d7);
  add(oval(0.8, 0.92, 0.81, 10), 0, 0.77, -0.13, 0xe2ebea);
  add(oval(0.55, 0.71, 0.46, 10), 0, 0.81, 0.15);
  add(oval(0.6, 0.7, 0.59, 10).rotateX(0.35), 0, 1.13, 0.13, 0xe7f3ef);
  add(softBox(0.78, 0.52, 0.77, 0.19), 0, 1.48, 0.33);
  add(softBox(0.69, 0.27, 0.6, 0.12), 0, 1.36, 0.73);
  for (const side of [-1, 1]) {
    add(oval(0.36, 0.58, 0.39, 8), side * 0.27, 0.38, -0.13, 0xd1e1e2);
    add(softBox(0.34, 0.2, 0.55, 0.09), side * 0.27, 0.1, 0.01);
    add(oval(0.19, 0.22, 0.14, 8), side * 0.34, 1.54, 0.57);
    add(oval(0.105, 0.13, 0.095, 8), side * 0.39, 1.54, 0.617, 0x201630);
    add(oval(0.035, 0.04, 0.03, 8), side * 0.409, 1.564, 0.648);
    add(oval(0.055, 0.045, 0.025, 8), side * 0.19, 1.414, 1.022, 0x544165);
  }
  add(teardrop(0.105, 0.33, 7).rotateX(-0.37), 0, 1.72, 0.13, 0xa7bad8);
  add(teardrop(0.09, 0.29, 7).rotateX(-0.62), 0, 1.59, -0.08, 0xa7bad8);

  const body = mergeGeometries(pieces);
  for (const piece of pieces) piece.dispose();
  return body;
}

export class RhythmCrowd3D {
  readonly group = new THREE.Group();
  private readonly spectators: Spectator[] = [];
  private readonly skin = new THREE.MeshStandardMaterial({
    roughness: 0.82, emissive: 0x30203a, emissiveIntensity: 0.28,
  });
  private readonly bodyMaterial = this.skin.clone();
  private readonly mouthMaterial = new THREE.MeshBasicMaterial({ color: 0x200c24 });
  private readonly standMaterial = new THREE.MeshStandardMaterial({
    color: 0x2b2346, roughness: 0.78, emissive: 0x2e2059, emissiveIntensity: 0.35,
  });
  private readonly trimMaterial = new THREE.MeshBasicMaterial({ color: 0x8f75cc });
  private readonly standGeometry = new THREE.BoxGeometry(1, 1, 1);
  private readonly body: THREE.InstancedMesh;
  private readonly arms: THREE.InstancedMesh;
  private readonly jaw: THREE.InstancedMesh;
  private readonly mouth: THREE.InstancedMesh;
  private readonly batches: THREE.InstancedMesh[];
  private readonly rootPose = new THREE.Object3D();
  private readonly partPose = new THREE.Object3D();
  private readonly partMatrix = new THREE.Matrix4();
  private cue: CrowdCue | null = null;
  private cueAge = 0;
  private cheer = 0;
  private gasp = 0;
  private disposed = false;

  constructor(centerX: number, centerZ: number) {
    this.group.name = 'Meteor Rhythm Audience';
    this.group.position.set(centerX, 0, centerZ);
    this.bodyMaterial.vertexColors = true;
    this.body = new THREE.InstancedMesh(buildBody(), this.bodyMaterial, CROWD_SIZE);
    this.arms = new THREE.InstancedMesh(
      oval(0.21, 0.22, 0.44, 8).translate(0, -0.06, 0.17), this.skin, CROWD_SIZE * 2,
    );
    this.jaw = new THREE.InstancedMesh(
      softBox(0.61, 0.15, 0.58, 0.07).translate(0, -0.07, 0.29), this.skin, CROWD_SIZE,
    );
    this.mouth = new THREE.InstancedMesh(oval(0.59, 1, 0.4, 8), this.mouthMaterial, CROWD_SIZE);
    this.body.name = 'Spectator bodies';
    this.arms.name = 'Spectator arms';
    this.jaw.name = 'Spectator jaws';
    this.mouth.name = 'Spectator mouths';
    this.batches = [this.body, this.arms, this.jaw, this.mouth];
    for (const batch of this.batches) {
      batch.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      // The concert camera faces the stands; avoid rebuilding their bounds for each hop.
      batch.frustumCulled = false;
      this.group.add(batch);
    }

    const color = new THREE.Color();
    const jawTint = new THREE.Color(0xffe6ce);
    ROWS.forEach(({ count, height, z }, row) => {
      const stand = new THREE.Mesh(this.standGeometry, this.standMaterial);
      stand.position.set(0, height * 0.5, z);
      stand.scale.set(17, height, 1.58);
      const trim = new THREE.Mesh(this.standGeometry, this.trimMaterial);
      trim.position.set(0, height - 0.095, z + 0.8);
      trim.scale.set(17, 0.048, 0.045);
      this.group.add(stand, trim);

      for (let seat = 0; seat < count; seat++) {
        const i = this.spectators.length;
        const x = (seat - (count - 1) * 0.5) * 1.66;
        const variation = Math.sin(i * 2.399);
        this.spectators.push({
          x,
          y: height,
          z: z + variation * 0.12,
          yaw: (i % 2 === 0 ? 0.69 : -0.52) - x * 0.027,
          size: 0.94 + variation * 0.12,
          phase: i * 2.399,
        });
        color.setHex(SKIN_COLORS[(seat + row * 2) % SKIN_COLORS.length]);
        this.body.setColorAt(i, color);
        this.arms.setColorAt(i * 2, color);
        this.arms.setColorAt(i * 2 + 1, color);
        this.jaw.setColorAt(i, color.lerp(jawTint, 0.25));
      }
    });
    this.reset();
  }

  react(cue: CrowdCue): void {
    this.cue = cue;
    this.cueAge = 0;
  }

  update(dt: number, time: number, beatPhase?: number): void {
    if (this.disposed) return;

    this.cueAge += dt;
    if (this.cue && this.cueAge >= CUE_DURATION[this.cue]) this.cue = null;
    const cheerTarget = this.cue === CUE.CHEER ? 1 - this.cueAge / CUE_DURATION.cheer : 0;
    const gaspTarget = this.cue === CUE.GASP ? (1 - this.cueAge / CUE_DURATION.gasp) ** 0.65 : 0;
    this.cheer += (cheerTarget - this.cheer) * response(15, dt);
    this.gasp += (gaspTarget - this.gasp) * response(24, dt);
    this.pose(time, beatPhase);
  }

  reset(): void {
    if (this.disposed) return;

    this.cue = null;
    this.cueAge = 0;
    this.cheer = 0;
    this.gasp = 0;
    this.pose(0);
  }

  dispose(): void {
    if (this.disposed) return;

    this.disposed = true;
    this.group.removeFromParent();
    this.group.clear();
    for (const batch of this.batches) {
      batch.dispose();
      batch.geometry.dispose();
    }
    this.standGeometry.dispose();
    this.skin.dispose();
    this.bodyMaterial.dispose();
    this.mouthMaterial.dispose();
    this.standMaterial.dispose();
    this.trimMaterial.dispose();
  }

  private pose(time: number, beatPhase?: number): void {
    const root = this.rootPose;
    for (let i = 0; i < this.spectators.length; i++) {
      const { x, y, z, yaw, size, phase } = this.spectators[i];
      const sway = Math.sin((beatPhase === undefined ? time * 3.4 : beatPhase / 2) + phase);
      const wave = beatPhase === undefined
        ? Math.sin(time * 13 + phase)
        : Math.cos(beatPhase + phase * 0.18);
      const hop = Math.max(0, wave) * this.cheer * 0.59;
      root.position.set(x, y + 0.03 + sway * 0.03 + hop - this.gasp * 0.14, z - this.gasp * 0.24);
      root.rotation.set(-this.gasp * 0.21, yaw + sway * 0.08, sway * (0.04 + this.cheer * 0.12), 'YXZ');
      root.scale.setScalar(size);
      root.updateMatrix();
      this.body.setMatrixAt(i, root.matrix);

      for (let arm = 0; arm < 2; arm++) {
        const side = arm === 0 ? -1 : 1;
        const raise = this.cheer * (1.75 + wave * side * 0.55) + this.gasp * 0.75;
        this.partPose.position.set(side * 0.32, 1.02, 0.19);
        this.partPose.rotation.set(0.18 + sway * 0.13 - raise, side * (0.3 + this.gasp * 0.44), 0);
        this.writePart(this.arms, i * 2 + arm);
      }

      const jawDrop = this.gasp * 0.69 + this.cheer * 0.22;
      this.partPose.position.set(0, 1.251, 0.44);
      this.partPose.rotation.set(jawDrop, 0, 0);
      this.writePart(this.jaw, i);

      this.partPose.position.set(0, 1.25 - jawDrop * 0.19, 0.795);
      this.partPose.rotation.set(jawDrop * 0.5, 0, 0);
      this.partPose.scale.y = 0.03 + jawDrop * 0.48;
      this.writePart(this.mouth, i);
      this.partPose.scale.y = 1;
    }
    for (const batch of this.batches) batch.instanceMatrix.needsUpdate = true;
  }

  private writePart(batch: THREE.InstancedMesh, index: number): void {
    this.partPose.updateMatrix();
    this.partMatrix.multiplyMatrices(this.rootPose.matrix, this.partPose.matrix);
    batch.setMatrixAt(index, this.partMatrix);
  }
}
