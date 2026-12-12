import * as THREE from 'three';

interface ParticleSlot {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  gravity: number;
  age: number;
  life: number;
  baseScale: number;
  color: THREE.Color;
}

export class ParticlePool {
  readonly mesh: THREE.InstancedMesh;
  private readonly slots: ParticleSlot[] = [];
  private readonly dummy = new THREE.Object3D();
  private cursor = 0;

  constructor(scene: THREE.Scene, capacity = 450) {
    const geo = new THREE.IcosahedronGeometry(0.16, 0);
    const mat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
    });
    this.mesh = new THREE.InstancedMesh(geo, mat, capacity);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;

    const zeroColor = new THREE.Color(0xffffff);
    for (let i = 0; i < capacity; i++) {
      this.slots.push({
        active: false,
        x: 0,
        y: -50,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        gravity: 0,
        age: 0,
        life: 1,
        baseScale: 0,
        color: new THREE.Color(0xffffff),
      });
      this.dummy.position.set(0, -50, 0);
      this.dummy.scale.setScalar(0.0001);
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(i, this.dummy.matrix);
      this.mesh.setColorAt(i, zeroColor);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) {
      this.mesh.instanceColor.needsUpdate = true;
    }
    scene.add(this.mesh);
  }

  emitBurst(
    x: number,
    y: number,
    z: number,
    colorHex: number,
    count: number,
    speed = 4.5,
    gravity = -9.5,
    life = 0.55,
    baseScale = 1.0,
  ): void {
    for (let i = 0; i < count; i++) {
      const theta = Math.random() * Math.PI * 2;
      const up = 0.4 + Math.random() * 0.9;
      const spd = speed * (0.55 + Math.random() * 0.75);
      this.spawnSlot(
        x,
        y,
        z,
        Math.cos(theta) * spd,
        up * spd,
        Math.sin(theta) * spd,
        gravity,
        life * (0.75 + Math.random() * 0.4),
        baseScale * (0.75 + Math.random() * 0.5),
        colorHex,
      );
    }
  }

  emitDirectional(
    x: number,
    y: number,
    z: number,
    dirX: number,
    dirZ: number,
    colorHex: number,
    count: number,
    spreadRad = 0.42,
    speed = 7.5,
    gravity = -3.0,
    life = 0.42,
    baseScale = 1.0,
  ): void {
    const baseAngle = Math.atan2(dirZ, dirX);
    for (let i = 0; i < count; i++) {
      const angle = baseAngle + (Math.random() * 2 - 1) * spreadRad;
      const spd = speed * (0.65 + Math.random() * 0.6);
      this.spawnSlot(
        x,
        y,
        z,
        Math.cos(angle) * spd,
        (Math.random() * 0.8 + 0.1) * 2.5,
        Math.sin(angle) * spd,
        gravity,
        life * (0.75 + Math.random() * 0.4),
        baseScale * (0.8 + Math.random() * 0.5),
        colorHex,
      );
    }
  }

  private spawnSlot(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    gravity: number,
    life: number,
    baseScale: number,
    colorHex: number,
  ): void {
    const slot = this.slots[this.cursor];
    this.cursor = (this.cursor + 1) % this.slots.length;

    slot.active = true;
    slot.x = x;
    slot.y = y;
    slot.z = z;
    slot.vx = vx;
    slot.vy = vy;
    slot.vz = vz;
    slot.gravity = gravity;
    slot.age = 0;
    slot.life = life;
    slot.baseScale = baseScale;
    slot.color.setHex(colorHex);
  }

  update(dt: number): void {
    let anyActive = false;
    for (let i = 0; i < this.slots.length; i++) {
      const s = this.slots[i];
      if (!s.active) {
        continue;
      }
      anyActive = true;
      s.age += dt;
      if (s.age >= s.life) {
        s.active = false;
        this.dummy.position.set(0, -50, 0);
        this.dummy.scale.setScalar(0.0001);
        this.dummy.updateMatrix();
        this.mesh.setMatrixAt(i, this.dummy.matrix);
        continue;
      }

      s.vy += s.gravity * dt;
      s.x += s.vx * dt;
      s.y = Math.max(0.05, s.y + s.vy * dt);
      s.z += s.vz * dt;

      const t = 1 - s.age / s.life;
      this.dummy.position.set(s.x, s.y, s.z);
      this.dummy.scale.setScalar(Math.max(0.001, s.baseScale * t));
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(i, this.dummy.matrix);
      this.mesh.setColorAt(i, s.color);
    }

    if (anyActive) {
      this.mesh.instanceMatrix.needsUpdate = true;
      if (this.mesh.instanceColor) {
        this.mesh.instanceColor.needsUpdate = true;
      }
    }
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}
