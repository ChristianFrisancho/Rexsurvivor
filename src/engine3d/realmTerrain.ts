import * as THREE from 'three';
import type { PhysicsWorld } from './PhysicsWorld';
import { oval, softBox, teardrop } from './organicGeometry';

export const ARENAS = {
  magma: { center: 220, halfWidth: 14, north: -22, south: 18, gapStart: -4, gapEnd: 0, bridge: 6.4 },
  crystal: { center: 500, halfWidth: 14, north: -22, south: 18, gapStart: -2, gapEnd: 1, bridge: 12 },
  sun: { center: 360, halfWidth: 14, north: -22, south: 18, gapStart: -4, gapEnd: 0, bridge: 7.2 },
} as const;

type Arena = keyof typeof ARENAS;
type TerrainPhysics = Pick<PhysicsWorld, 'addStaticBox' | 'addRemovableStaticBox'>;

// Use full dimensions for rendering. Only the physics adapter needs half extents.
export function solidBlock(
  group: THREE.Group, physics: TerrainPhysics, material: THREE.Material,
  x: number, z: number, width: number, height: number, depth: number, id?: string,
): THREE.Mesh {
  const mesh = new THREE.Mesh(softBox(width, height, depth, 0.12), material);
  mesh.position.set(x, height / 2, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  group.add(mesh);
  if (id) physics.addRemovableStaticBox(id, x, z, width / 2, depth / 2, height);
  else physics.addStaticBox(x, z, width / 2, depth / 2, height);
  return mesh;
}

export function floorRing(
  group: THREE.Group, x: number, z: number, radius: number, color: number, y = 0.035,
): THREE.Mesh {
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(radius - 0.09, radius, 48),
    new THREE.MeshBasicMaterial({ color }),
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.set(x, y, z);
  group.add(ring);
  return ring;
}

export function buildArena(
  kind: Arena, group: THREE.Group, physics: TerrainPhysics,
  floor: THREE.Material, bridgeMaterial: THREE.Material, abyss: THREE.Material,
): THREE.Mesh {
  const { center, halfWidth, north, south, gapStart, gapEnd, bridge } = ARENAS[kind];
  const hot = kind === 'magma';
  const sun = kind === 'sun';
  const rim = new THREE.MeshStandardMaterial({ color: hot ? 0x473342 : sun ? 0x947455 : 0x455989, roughness: 0.78 });
  const inlay = new THREE.MeshBasicMaterial({ color: hot ? 0xffaf54 : sun ? 0xf6d883 : 0x93f4ff });
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(260, 260), abyss);
  sea.rotation.x = -Math.PI / 2;
  sea.position.set(center, hot ? -0.58 : sun ? -5 : -1.6, -2);
  group.add(sea);

  const slab = (from: number, to: number, width: number, material: THREE.Material) => {
    const mesh = new THREE.Mesh(softBox(width, 0.8, to - from, 0.1), material);
    mesh.position.set(center, -0.4, (from + to) / 2);
    mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  };
  slab(north, gapStart, halfWidth * 2, floor);
  slab(gapEnd, south, halfWidth * 2, floor);
  const crossing = slab(gapStart, gapEnd, bridge, bridgeMaterial);

  // The walkable edge is the inner face of each curb, not its center.
  const edge = (x: number, z: number, w: number, d: number) => {
    const curb = new THREE.Mesh(softBox(w, 0.6, d), rim);
    curb.position.set(x, 0.08, z);
    curb.receiveShadow = true;
    group.add(curb);
    const line = new THREE.Mesh(softBox(w > d ? w : 0.075, 0.035, d > w ? d : 0.075), inlay);
    line.position.set(x, 0.38, z);
    group.add(line);
  };
  const border = (x: number, z: number, w: number, d: number) => {
    edge(x, z, w, d);
    physics.addStaticBox(x, z, w / 2, d / 2, 3);
  };
  border(center, north - 0.3, halfWidth * 2 + 1.2, 0.6);
  border(center, south + 0.3, halfWidth * 2 + 1.2, 0.6);
  const flank = halfWidth - bridge / 2;
  const mid = (gapStart + gapEnd) / 2;
  for (const sign of [-1, 1]) {
    border(center + sign * (halfWidth + 0.3), (north + south) / 2, 0.6, south - north);
    const x = center + sign * (bridge + flank) / 2;
    physics.addStaticBox(x, mid, flank / 2, (gapEnd - gapStart) / 2, 3);
    edge(x, gapStart + 0.16, flank, 0.32);
    edge(x, gapEnd - 0.16, flank, 0.32);
    edge(center + sign * (bridge / 2 + 0.16), mid, 0.32, gapEnd - gapStart);
  }
  if (!sun) buildBackdrop(kind, group);
  return crossing;
}

// Keep scenery beyond the curbs and the camera-facing end free of tall props.
function buildBackdrop(kind: Arena, group: THREE.Group): void {
  const { center, halfWidth, north, south } = ARENAS[kind];
  const hot = kind === 'magma';
  const rock = new THREE.InstancedMesh(
    hot ? oval(1, 1, 1, 12) : teardrop(0.5, 1, 10),
    new THREE.MeshStandardMaterial({
      color: hot ? 0x442c3b : 0x6953b8, roughness: hot ? 0.9 : 0.32,
      emissive: hot ? 0x391120 : 0x34236c, emissiveIntensity: 0.42,
    }), 72,
  );
  const vein = new THREE.InstancedMesh(
    teardrop(0.5, 1, 9),
    new THREE.MeshStandardMaterial({
      color: hot ? 0xff7934 : 0x68e3ff, emissive: hot ? 0xd02a0a : 0x147de0,
      emissiveIntensity: 0.7, roughness: 0.35,
    }), 72,
  );
  const pivot = new THREE.Object3D();
  for (let i = 0; i < 72; i++) {
    const t = (i % 24) / 23;
    const rear = i >= 48;
    const side = i < 24 ? -1 : 1;
    const h = (8 + 2.5 * Math.sin(2.4 * i) + 1.2 * Math.cos(i)) * (rear ? 1.35 : 1 - 0.68 * t);
    const x = center + (rear ? (t - 0.5) * 35 : side * (halfWidth + 3.5));
    const z = rear ? north - 3.6 : north + t * (south - north);
    pivot.position.set(x, h / 2 - 1.9, z);
    pivot.rotation.set(0, i * 0.7, 0.12 * Math.sin(i));
    pivot.scale.set(4.1, h, 3.9);
    pivot.updateMatrix();
    rock.setMatrixAt(i, pivot.matrix);
    pivot.position.set(x - (rear ? 0 : side * 1.9), h * 0.27 - 1.1, z + (rear ? 1.9 : 0));
    pivot.scale.set(hot ? 0.36 : 1.35, h * 0.58, hot ? 0.36 : 1.35);
    pivot.updateMatrix();
    vein.setMatrixAt(i, pivot.matrix);
  }
  group.add(rock, vein);
}
