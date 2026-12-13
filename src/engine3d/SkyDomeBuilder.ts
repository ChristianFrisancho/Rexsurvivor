import * as THREE from 'three';

export type RealmId = 'OVERWORLD' | 'MAGMA_SANCTUARY' | 'SUN_TEMPLE' | 'CRYSTAL_CAVERN';
export type SkyPaletteId = RealmId | 'MUSIC_WORLD';

interface RealmPalette {
  zenith: number;
  mid: number;
  horizon: number;
  sunColor: number;
  sunDir: [number, number, number];
  fogColor: number;
  fogDensity: number;
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
  dirColor: number;
  dirIntensity: number;
  auroraMode: number;
}

const PALETTES: Record<SkyPaletteId, RealmPalette> = {
  OVERWORLD: {
    zenith: 0x1a2654,
    mid: 0x4f447e,
    horizon: 0xf59e0b,
    sunColor: 0xfef08a,
    sunDir: [-0.38, 0.36, -0.85],
    fogColor: 0x3b3556,
    fogDensity: 0.0021,
    hemiSky: 0xfff3d6,
    hemiGround: 0x3b4252,
    hemiIntensity: 1.25,
    dirColor: 0xfff0cc,
    dirIntensity: 2.3,
    auroraMode: 0.0,
  },
  MAGMA_SANCTUARY: {
    zenith: 0x1a0812,
    mid: 0x5c171b,
    horizon: 0xf97316,
    sunColor: 0xfb923c,
    sunDir: [0.3, 0.25, -0.9],
    fogColor: 0x2d1112,
    fogDensity: 0.0065,
    hemiSky: 0xffedd5,
    hemiGround: 0x451a03,
    hemiIntensity: 1.15,
    dirColor: 0xfdba74,
    dirIntensity: 2.2,
    auroraMode: 0.0,
  },
  SUN_TEMPLE: {
    zenith: 0x0369a1,
    mid: 0x38bdf8,
    horizon: 0xfef08a,
    sunColor: 0xffffff,
    sunDir: [0.22, 0.56, -0.78],
    fogColor: 0x93c5fd,
    fogDensity: 0.0036,
    hemiSky: 0xe0f2fe,
    hemiGround: 0x78552b,
    hemiIntensity: 1.45,
    dirColor: 0xfffbeb,
    dirIntensity: 2.55,
    auroraMode: 0.0,
  },
  CRYSTAL_CAVERN: {
    zenith: 0x051329,
    mid: 0x0e3b5c,
    horizon: 0x2dd4bf,
    sunColor: 0xa5f3fc,
    sunDir: [-0.15, 0.42, -0.88],
    fogColor: 0x0b263c,
    fogDensity: 0.0062,
    hemiSky: 0xa5f3fc,
    hemiGround: 0x1e1b4b,
    hemiIntensity: 1.28,
    dirColor: 0xe0f2fe,
    dirIntensity: 2.0,
    auroraMode: 1.0,
  },
  MUSIC_WORLD: {
    zenith: 0x1e1b4b,
    mid: 0x6d28d9,
    horizon: 0xf472b6,
    sunColor: 0xfef08a,
    sunDir: [0.0, 0.48, -0.88],
    fogColor: 0x2e1065,
    fogDensity: 0.0024,
    hemiSky: 0xf5d0fe,
    hemiGround: 0x312e81,
    hemiIntensity: 1.4,
    dirColor: 0xfef08a,
    dirIntensity: 2.25,
    auroraMode: 1.0,
  },
};

export class SkyDomeBuilder {
  readonly mesh: THREE.Mesh;
  private readonly uniforms: {
    uZenith: { value: THREE.Color };
    uMid: { value: THREE.Color };
    uHorizon: { value: THREE.Color };
    uSunColor: { value: THREE.Color };
    uSunDir: { value: THREE.Vector3 };
    uTime: { value: number };
    uAurora: { value: number };
    uUrgency: { value: number };
  };

  constructor(scene: THREE.Scene) {
    this.uniforms = {
      uZenith: { value: new THREE.Color(PALETTES.OVERWORLD.zenith) },
      uMid: { value: new THREE.Color(PALETTES.OVERWORLD.mid) },
      uHorizon: { value: new THREE.Color(PALETTES.OVERWORLD.horizon) },
      uSunColor: { value: new THREE.Color(PALETTES.OVERWORLD.sunColor) },
      uSunDir: { value: new THREE.Vector3(...PALETTES.OVERWORLD.sunDir).normalize() },
      uTime: { value: 0 },
      uAurora: { value: 0 },
      uUrgency: { value: 0 },
    };

    const mat = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      vertexShader: /* glsl */ `
        varying vec3 vWorldDir;
        void main() {
          vWorldDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uZenith;
        uniform vec3 uMid;
        uniform vec3 uHorizon;
        uniform vec3 uSunColor;
        uniform vec3 uSunDir;
        uniform float uTime;
        uniform float uAurora;
        uniform float uUrgency;
        varying vec3 vWorldDir;

        float hash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
        }

        float valueNoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          float a = hash(i);
          float b = hash(i + vec2(1.0, 0.0));
          float c = hash(i + vec2(0.0, 1.0));
          float d = hash(i + vec2(1.0, 1.0));
          return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
        }

        void main() {
          vec3 d = normalize(vWorldDir);
          float h = clamp(d.y, 0.0, 1.0);

          vec3 sky = mix(uHorizon, uMid, smoothstep(0.0, 0.24, h));
          sky = mix(sky, uZenith, smoothstep(0.20, 0.78, h));

          // Below-horizon bounce fill so no abyss ever renders
          if (d.y < 0.0) {
            sky = mix(uHorizon, uMid * 0.65, clamp(-d.y * 2.5, 0.0, 1.0));
          }

          // Stylized cloud wisps across mid sky
          vec2 cloudUv = d.xz / (max(d.y, 0.08) + 0.18) * 1.45 + vec2(uTime * 0.015, uTime * 0.006);
          float cloudA = valueNoise(cloudUv * 2.2);
          float cloudB = valueNoise(cloudUv * 4.5 + vec2(3.1, 1.7));
          float clouds = smoothstep(0.56, 0.88, cloudA * 0.65 + cloudB * 0.35) * smoothstep(0.02, 0.22, h) * (1.0 - smoothstep(0.45, 0.85, h));
          sky = mix(sky, mix(uHorizon, vec3(1.0), 0.55), clouds * 0.38);

          // Glowing solar / crystal halo disc
          float sunDot = max(dot(d, normalize(uSunDir)), 0.0);
          float glow = pow(sunDot, 12.0) * 0.45 + pow(sunDot, 140.0) * 0.95;
          sky += uSunColor * glow;

          // Aurora ribbons inside Crystal Cavern realm
          if (uAurora > 0.5 && h > 0.05) {
            float wave = sin(d.x * 8.0 + uTime * 0.9 + sin(d.z * 5.0) * 1.6);
            float ribbon = smoothstep(0.35, 0.95, wave) * smoothstep(0.05, 0.3, h) * (1.0 - smoothstep(0.35, 0.75, h));
            sky += vec3(0.18, 0.92, 0.78) * ribbon * 0.32;
          }

          // Dynamic meteor urgency crimson atmosphere
          if (uUrgency > 0.001) {
            vec3 stormZenith = vec3(0.32, 0.04, 0.05);
            vec3 stormHorizon = vec3(0.95, 0.24, 0.06);
            vec3 stormTint = mix(stormHorizon, stormZenith, smoothstep(0.0, 0.65, h));
            sky = mix(sky, stormTint, clamp(uUrgency * 0.72, 0.0, 0.72));
          }

          gl_FragColor = vec4(sky, 1.0);
        }
      `,
    });

    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(420, 32, 20), mat);
    this.mesh.frustumCulled = false;
    scene.add(this.mesh);
  }

  setRealmAtmosphere(
    realm: SkyPaletteId,
    scene: THREE.Scene,
    hemiLight: THREE.HemisphereLight,
    dirLight: THREE.DirectionalLight,
  ): void {
    const p = PALETTES[realm];
    this.uniforms.uZenith.value.setHex(p.zenith);
    this.uniforms.uMid.value.setHex(p.mid);
    this.uniforms.uHorizon.value.setHex(p.horizon);
    this.uniforms.uSunColor.value.setHex(p.sunColor);
    this.uniforms.uSunDir.value.set(...p.sunDir).normalize();
    this.uniforms.uAurora.value = p.auroraMode;
    this.uniforms.uUrgency.value = 0;

    scene.background = new THREE.Color(p.horizon);
    scene.fog = new THREE.FogExp2(p.fogColor, p.fogDensity);
    hemiLight.color.setHex(p.hemiSky);
    hemiLight.groundColor.setHex(p.hemiGround);
    hemiLight.intensity = p.hemiIntensity;
    dirLight.color.setHex(p.dirColor);
    dirLight.intensity = p.dirIntensity;
  }

  setMeteorUrgency(
    urgency: number,
    scene: THREE.Scene,
    _hemiLight: THREE.HemisphereLight,
    dirLight: THREE.DirectionalLight,
  ): void {
    const u = Math.max(0, Math.min(1, urgency));
    this.uniforms.uUrgency.value = u;
    const p = PALETTES.OVERWORLD;
    const baseFog = new THREE.Color(p.fogColor);
    const stormFog = new THREE.Color(0x6b1d14);
    const blendedFog = baseFog.lerp(stormFog, u * 0.75);
    if (scene.fog instanceof THREE.FogExp2) {
      scene.fog.color.copy(blendedFog);
      scene.fog.density = p.fogDensity + u * 0.0022;
    }
    const baseDir = new THREE.Color(p.dirColor);
    const stormDir = new THREE.Color(0xff9b6a);
    dirLight.color.copy(baseDir.lerp(stormDir, u * 0.7));
  }

  update(timeSec: number, camX: number, camZ: number): void {
    this.uniforms.uTime.value = timeSec;
    this.mesh.position.set(camX, 0, camZ);
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}
