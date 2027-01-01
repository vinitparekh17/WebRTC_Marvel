// Shared photographed textures (Poly Haven, CC0; see CREDITS.md). loadTextures() runs once before the world is built,
// so photo(name) is synchronous afterwards. A file that fails to load gives null: callers must keep a procedural fallback.
import * as THREE from 'three';
export const PHOTO = ['asphalt_pit_lane', 'clean_asphalt', 'gravelly_sand', 'leafy_grass', 'sparse_grass', 'withered_grass', 'concrete_wall_008', 'rock_face_03', 'pine_bark', 'palm_tree_bark', 'clay_roof_tiles_02'];
const sets = new Map(); let ready = null;
export function loadTextures(aniso = 8) {
  const L = new THREE.TextureLoader(), one = async (n, kind) => {
    try {
      const t = await L.loadAsync(`${import.meta.env?.BASE_URL ?? '/'}tex/${n}_${kind}.webp`);
      t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = aniso; if (kind === 'diff') t.colorSpace = THREE.SRGBColorSpace; return t;
    } catch { console.info(`Texture ${n}_${kind} unavailable, using the generated one`); return null; }
  };
  return ready ??= Promise.all(PHOTO.map(async (n) => { const [diff, nor, arm] = await Promise.all(['diff', 'nor', 'arm'].map((k) => one(n, k))); if (diff && nor && arm) sets.set(n, { diff, nor, arm }); }));
}
// { diff, nor, arm } or null. Shared objects: clone() before changing repeat or offset.
export const photo = (name) => sets.get(name) ?? null;
