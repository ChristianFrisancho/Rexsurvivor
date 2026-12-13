import { LatheGeometry, SphereGeometry, Vector2 } from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

// Keep the original bounds so render meshes still match their colliders.
export function softBox(width: number, height: number, depth: number, radius = 0.09) {
  return new RoundedBoxGeometry(width, height, depth, 1, Math.min(radius, width * 0.45, height * 0.45, depth * 0.45));
}

// A broad root and blunt tip, centered on the same pivot as a cone.
export function teardrop(radius: number, height: number, segments = 12) {
  return new LatheGeometry([
    new Vector2(0, -height * 0.5),
    new Vector2(radius * 0.72, -height * 0.46),
    new Vector2(radius, -height * 0.33),
    new Vector2(radius * 0.94, -height * 0.14),
    new Vector2(radius * 0.58, height * 0.17),
    new Vector2(radius * 0.25, height * 0.43),
    new Vector2(0, height * 0.5),
  ], segments);
}

export function oval(width: number, height: number, depth: number, segments = 14) {
  return new SphereGeometry(0.5, segments, Math.ceil(segments * 0.65))
    .scale(width, height, depth);
}

// Overlapping rounded ends keep neighboring tail joints connected while bending.
export function taperedSegment(base: number, tip: number, length: number) {
  const half = length / 2;
  return new LatheGeometry([
    new Vector2(0, -half - base * 0.52),
    new Vector2(base * 0.78, -half - base * 0.34),
    new Vector2(base, -half),
    new Vector2(base * 0.55 + tip * 0.45, 0),
    new Vector2(tip, half),
    new Vector2(tip * 0.72, half + tip * 0.6),
    new Vector2(0, half + tip * 0.85),
  ], 16);
}

// A curved shoulder and an offset summit break up repeated pyramid silhouettes.
export function ridgeGeometry(radius: number, height: number) {
  const ridge = new LatheGeometry([
    new Vector2(radius, -height * 0.5),
    new Vector2(radius * 0.87, -height * 0.32),
    new Vector2(radius * 0.64, -height * 0.1),
    new Vector2(radius * 0.46, height * 0.24),
    new Vector2(radius * 0.3, height * 0.41),
    new Vector2(radius * 0.15, height * 0.48),
    new Vector2(0, height * 0.5),
  ], 16);
  const positions = ridge.getAttribute('position');
  for (let i = 0; i < positions.count; i++) {
    const elevation = positions.getY(i) / height + 0.5;
    positions.setX(i, positions.getX(i) + radius * elevation ** 2 * 0.27);
  }
  ridge.computeVertexNormals();
  return ridge;
}
