import * as THREE from 'three';

export interface PbrMaterialSpec {
  key: string;
  color: number;
  roughness?: number;
  metalness?: number;
  repeatX?: number;
  repeatY?: number;
  hasAlbedo?: boolean;
  hasNormal?: boolean;
  hasRoughness?: boolean;
  emissive?: number;
  emissiveIntensity?: number;
}

export class AssetRegistry {
  private readonly loader = new THREE.TextureLoader();
  private readonly materials = new Map<string, THREE.MeshStandardMaterial>();
  private readonly textures = new Map<string, THREE.Texture>();
  private readonly maxAnisotropy: number;

  constructor(maxAnisotropy = 4) {
    this.maxAnisotropy = maxAnisotropy;
  }

  getPbrMaterial(
    id: string,
    spec: PbrMaterialSpec,
  ): THREE.MeshStandardMaterial {
    const existing = this.materials.get(id);
    if (existing) {
      return existing;
    }

    const mat = new THREE.MeshStandardMaterial({
      color: spec.hasAlbedo ? 0xffffff : spec.color,
      roughness: spec.roughness ?? 0.75,
      metalness: spec.metalness ?? 0.05,
      emissive: spec.emissive ?? 0x000000,
      emissiveIntensity: spec.emissiveIntensity ?? 0,
    });

    const rx = spec.repeatX ?? 1;
    const ry = spec.repeatY ?? 1;
    const rawBase = import.meta.env.BASE_URL ?? '/';
    const baseUrl = rawBase.endsWith('/') ? rawBase : `${rawBase}/`;

    if (spec.hasAlbedo) {
      this.loadTexture(`${baseUrl}textures/${spec.key}_albedo.png`, true, rx, ry, (tex) => {
        mat.map = tex;
        mat.needsUpdate = true;
      });
    }
    if (spec.hasNormal) {
      this.loadTexture(`${baseUrl}textures/${spec.key}_normal.png`, false, rx, ry, (tex) => {
        mat.normalMap = tex;
        mat.normalScale.set(0.85, 0.85);
        mat.needsUpdate = true;
      });
    }
    if (spec.hasRoughness) {
      this.loadTexture(
        `${baseUrl}textures/${spec.key}_roughness.png`,
        false,
        rx,
        ry,
        (tex) => {
          mat.roughnessMap = tex;
          mat.needsUpdate = true;
        },
      );
    }

    this.materials.set(id, mat);
    return mat;
  }

  private loadTexture(
    url: string,
    isSrgb: boolean,
    repeatX: number,
    repeatY: number,
    onLoaded: (tex: THREE.Texture) => void,
  ): void {
    const cacheKey = `${url}_${repeatX}x${repeatY}_${isSrgb ? 'srgb' : 'lin'}`;
    const cached = this.textures.get(cacheKey);
    if (cached) {
      onLoaded(cached);
      return;
    }

    this.loader.load(
      url,
      (tex) => {
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.RepeatWrapping;
        tex.repeat.set(repeatX, repeatY);
        tex.anisotropy = this.maxAnisotropy;
        tex.colorSpace = isSrgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
        tex.needsUpdate = true;
        this.textures.set(cacheKey, tex);
        onLoaded(tex);
      },
      undefined,
      () => {
        // Silently keep fallback material color if texture fails in unit tests
      },
    );
  }

  dispose(): void {
    for (const mat of this.materials.values()) {
      mat.dispose();
    }
    for (const tex of this.textures.values()) {
      tex.dispose();
    }
    this.materials.clear();
    this.textures.clear();
  }
}
