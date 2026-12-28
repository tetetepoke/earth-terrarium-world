// 新しい武器の形。持つ所を下にして、上（+Y）へのばす。高さは1にそろえ、使うときに実際の長さにする
import * as THREE from 'three';
const mats = new Map<number, THREE.MeshLambertMaterial>(), mat = (c: number) => { let m = mats.get(c); if (!m) mats.set(c, m = new THREE.MeshLambertMaterial({ color: c, flatShading: true })); return m; };
const WOOD = 0x7a5230, DARK = 0x5c3d24, STONE = 0x8c8f98, FLINT = 0x5b6d90, CORD = 0xcbb58a, BONE = 0xefe6d0;
type V = [number, number, number];
const add = (g: THREE.Group, geo: THREE.BufferGeometry, c: number, p: V = [0, 0, 0], r: V = [0, 0, 0], s: V = [1, 1, 1]) => { const m = new THREE.Mesh(geo, mat(c)); m.position.set(...p); m.rotation.set(...r); m.scale.set(...s); g.add(m); return m; };
const rod = (a: number, b: number, h: number, n = 6) => new THREE.CylinderGeometry(a, b, h, n);
/** 点をつないだ棒 */
const bend = (g: THREE.Group, pts: V[], r: (t: number) => number, c: number) => { for (let i = 0; i + 1 < pts.length; i++) { const a = new THREE.Vector3(...pts[i]), b = new THREE.Vector3(...pts[i + 1]), m = add(g, rod(r((i + 1) / (pts.length - 1)), r(i / (pts.length - 1)), a.distanceTo(b) * 1.04, 5), c); m.position.copy(a).lerp(b, 0.5); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize()); } };
export function weaponShape(id: string): THREE.Group {
  const g = new THREE.Group();
  if (id === 'rod_wood' || id === 'rod_bone') { bend(g, [[0, 0, 0], [0, 0.35, 0.004], [0, 0.7, 0.018], [0, 1, 0.045]], t => 0.017 - t * 0.012, WOOD); add(g, rod(0.021, 0.021, 0.14), CORD, [0, 0.1, 0]); for (const y of [0.42, 0.72, 0.97]) add(g, rod(0.014, 0.014, 0.02), id === 'rod_bone' ? BONE : CORD, [0, y, 0.01 + y * 0.03]); return g; }
  if (id === 'club') { add(g, rod(0.075, 0.04, 0.72), WOOD, [0, 0.36, 0]); add(g, rod(0.1, 0.075, 0.28, 7), DARK, [0, 0.84, 0]); add(g, new THREE.IcosahedronGeometry(0.1), STONE, [0.07, 0.84, 0]); add(g, rod(0.107, 0.107, 0.05, 7), CORD, [0, 0.74, 0]); }
  if (id === 'stone_pick') { add(g, rod(0.03, 0.038, 0.94), WOOD, [0, 0.47, 0]); for (const s of [1, -1]) add(g, new THREE.ConeGeometry(0.075, 0.42, 5), STONE, [0, 0.86, s * 0.2], [s * 1.75, 0, 0], [0.8, 1, 1]); add(g, rod(0.055, 0.055, 0.16), CORD, [0, 0.86, 0], [Math.PI / 2, 0, 0]); }
  if (id === 'hammer') { add(g, rod(0.032, 0.036, 0.9), WOOD, [0, 0.45, 0]); add(g, new THREE.DodecahedronGeometry(0.15), STONE, [0, 0.86, 0], [0, 0.3, 0], [1.5, 0.95, 0.95]); add(g, rod(0.05, 0.05, 0.32), CORD, [0, 0.86, 0], [0.6, 0, 0], [1, 1, 3.1]); }
  if (id === 'bone_dagger') { add(g, rod(0.06, 0.07, 0.34), CORD, [0, 0.17, 0]); add(g, new THREE.IcosahedronGeometry(0.1), BONE, [0, 0.02, 0]); add(g, new THREE.ConeGeometry(0.085, 0.68, 5), BONE, [0, 0.66, 0], [0, 0, 0], [1, 1, 0.5]); }
  if (id === 'throw_stick') bend(g, [[0, 0, 0], [0.02, 0.3, 0], [0.1, 0.55, 0], [0.27, 0.78, 0], [0.5, 0.95, 0]], () => 0.045, WOOD);
  if (id === 'sling') { bend(g, [[-0.03, 1, 0], [-0.07, 0.6, 0], [-0.05, 0.18, 0]], () => 0.014, CORD); bend(g, [[0.03, 1, 0], [0.07, 0.6, 0], [0.05, 0.18, 0]], () => 0.014, CORD); add(g, new THREE.SphereGeometry(0.1, 7, 4, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), 0x9a6b42, [0, 0.16, 0]); add(g, new THREE.IcosahedronGeometry(0.07), STONE, [0, 0.14, 0]); }
  if (id === 'bow') { const pts = Array.from({ length: 11 }, (_, i): V => { const t = i / 5 - 1; return [0, 0.5 + t * 0.5, 0.17 * (1 - t * t)]; }); bend(g, pts, t => 0.021 - Math.abs(t - 0.5) * 0.018, WOOD); add(g, rod(0.005, 0.005, 0.99, 4), CORD, [0, 0.5, 0]); add(g, rod(0.028, 0.028, 0.13), CORD, [0, 0.5, 0.17]); }
  if (id === 'atlatl') { add(g, rod(0.035, 0.05, 0.9), WOOD, [0, 0.45, 0], [0, 0, 0], [1, 1, 0.6]); add(g, new THREE.ConeGeometry(0.035, 0.16, 5), BONE, [0, 0.93, 0.05], [-0.5, 0, 0]); add(g, rod(0.045, 0.045, 0.07), CORD, [0, 0.86, 0]); add(g, rod(0.055, 0.055, 0.2), CORD, [0, 0.16, 0]); }
  if (id === 'arrow') { add(g, rod(0.011, 0.011, 0.9, 5), WOOD, [0, 0.45, 0]); add(g, new THREE.ConeGeometry(0.035, 0.12, 4), FLINT, [0, 0.94, 0], [0, 0, 0], [1, 1, 0.4]); for (const r of [0, 2.09, 4.19]) add(g, new THREE.BoxGeometry(0.05, 0.16, 0.006), 0xf0ead8, [Math.cos(r) * 0.028, 0.1, -Math.sin(r) * 0.028], [0, r, 0]); }
  return g;
}
