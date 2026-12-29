// 発明した道具と炉の形。道具は持つ所を下にして、上（+Y）へのばす。長さは1 m をそのままの大きさで作る
import * as THREE from 'three';
import { BINDS, HANDLES, LENGTHS, STUFF, type Design } from './invent';
const mats = new Map<string, THREE.MeshLambertMaterial>(), mat = (c: number, glow = false) => { const k = `${c}${glow}`; let m = mats.get(k); if (!m) mats.set(k, m = new THREE.MeshLambertMaterial({ color: c, flatShading: true, ...(glow && { emissive: 0xff7a1a, emissiveIntensity: 0.9 }) })); return m; };
type V = [number, number, number];
const add = (g: THREE.Object3D, geo: THREE.BufferGeometry, c: number, p: V = [0, 0, 0], r: V = [0, 0, 0], s: V = [1, 1, 1], glow = false) => { const m = new THREE.Mesh(geo, mat(c, glow)); m.position.set(...p); m.rotation.set(...r); m.scale.set(...s); g.add(m); return m; };
const rod = (a: number, b: number, h: number, n = 6) => new THREE.CylinderGeometry(a, b, h, n);
/** 平たい形を、輪郭の点から作る（YZ の面） */
const plate = (pts: [number, number][], t: number) => { const s = new THREE.Shape(pts.map(([z, y]) => new THREE.Vector2(z, y))), g = new THREE.ExtrudeGeometry(s, { depth: t, bevelEnabled: true, bevelSize: t * 0.3, bevelThickness: t * 0.4, bevelSegments: 1 }); g.translate(0, 0, -t / 2); g.rotateY(-Math.PI / 2); return g; };
/** 柄の先（原点）に付く形。side：1は前、−1は後ろ */
function head(kind: string, c: number, side: number, top: boolean): THREE.Group {
  const g = new THREE.Group(), z = (l: [number, number][]) => l.map(([a, b]) => [a * side, b] as [number, number]);
  if (kind === 'a') add(g, plate(z([[0, -0.05], [0.12, -0.05], [0.24, -0.15], [0.27, 0], [0.24, 0.13], [0.12, 0.05], [0, 0.05]]), 0.035), c);
  if (kind === 'h') add(g, new THREE.BoxGeometry(0.15, 0.17, 0.24), c, [0, 0, 0.13 * side]);
  if (kind === 'm') add(g, new THREE.ConeGeometry(0.055, 0.36, 5), c, [0, -0.02, 0.18 * side], [side * 1.75, 0, 0]);
  if (kind === 'c') { for (let i = 0; i < 6; i++) { const a = i / 6 * 2.2, b = (i + 1) / 6 * 2.2, p = (t: number): V => [0, 0.17 - Math.cos(t) * 0.17, Math.sin(t) * 0.24 * side], A = new THREE.Vector3(...p(a)), B = new THREE.Vector3(...p(b)), m = add(g, new THREE.BoxGeometry(0.022, A.distanceTo(B) * 1.15, 0.055 * (1 - i / 7.5)), c); m.position.copy(A).lerp(B, 0.5); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.sub(A).normalize()); } }
  if (kind === 'd') add(g, rod(0.17, 0.17, 0.03, 12), c, [0, top ? 0.16 : 0, top ? 0 : 0.17 * side], [0, 0, Math.PI / 2]);
  const up = top ? 0 : side * Math.PI / 2, w = new THREE.Group(); w.rotation.x = up; g.add(w); // 先に付く形。横に付けるときは、横へ向ける
  if (kind === 'p') add(w, new THREE.ConeGeometry(0.06, 0.3, 4), c, [0, 0.14, 0], [0, 0, 0], [0.45, 1, 1]);
  if (kind === 'k') add(w, plate([[-0.035, 0], [0.035, 0], [0.04, 0.17], [-0.01, 0.27], [-0.035, 0.2]], 0.02), c);
  if (kind === 'l') { add(w, plate([[-0.045, 0], [0.045, 0], [0.04, 0.5], [0, 0.66], [-0.04, 0.5]], 0.025), c); add(w, new THREE.BoxGeometry(0.05, 0.045, 0.22), c, [0, 0, 0]); }
  if (kind === 'e') { add(w, rod(0.03, 0.036, 0.2, 6), c, [0, 0.1, 0]); add(w, plate([[-0.036, 0], [0.036, 0], [0.012, 0.1], [-0.012, 0.1]], 0.03), c, [0, 0.19, 0]); }
  if (kind === 'v') add(w, plate([[-0.04, 0], [0.04, 0], [0.12, 0.06], [0.12, 0.25], [0, 0.36], [-0.12, 0.25], [-0.12, 0.06]], 0.025), c);
  return g;
}
const TOP = new Set(['p', 'k', 'l', 'v', 'd', 'e']);
export function toolShape(d: Design): THREE.Group {
  const g = new THREE.Group(), L = LENGTHS[d.len].m, H = HANDLES[d.handle], B = BINDS[d.bind].color; add(g, rod(0.022, 0.028, L), H.color, [0, L / 2, 0]); if (d.handle === 'b') for (const y of [0, L]) add(g, new THREE.IcosahedronGeometry(0.042), H.color, [0, y, 0]);
  const top = TOP.has(d.head), a = head(d.head, STUFF[d.stuff].color, 1, top); a.position.y = top ? L - 0.03 : L - 0.09; g.add(a); if (d.back) { const both = TOP.has(d.back) && !top, b = head(d.back, STUFF[d.backStuff].color, -1, both); b.position.y = both ? L - 0.03 : L - 0.1; g.add(b); }
  if (d.bind === 'c' || d.bind === 'h') for (const y of [0.03, 0.09, 0.15]) add(g, rod(0.036, 0.036, 0.035), B, [0, L - y, 0], [0.12, 0, 0.1]); else for (const y of [0.05, 0.13]) add(g, new THREE.IcosahedronGeometry(0.03), B, [0.025, L - y, 0]); return g;
}
export function furnaceMesh(brick: boolean): THREE.Group {
  const g = new THREE.Group(), body = brick ? 0xb5563c : 0x9a8468, rim = brick ? 0x8d3f2c : 0x7f8088; for (let i = 0; i < 4; i++) add(g, rod(0.56 - i * 0.085, 0.62 - i * 0.085, 0.3, 9), i % 2 ? body : brick ? 0xc56a4c : 0xa8926f, [0, 0.15 + i * 0.29, 0], [0, i * 0.35, 0]); add(g, rod(0.2, 0.27, 0.34, 8), rim, [0, 1.32, 0]);
  add(g, new THREE.BoxGeometry(0.42, 0.4, 0.2), rim, [0, 0.22, 0.52]); add(g, new THREE.BoxGeometry(0.28, 0.27, 0.06), 0xff8a2a, [0, 0.19, 0.61], [0, 0, 0], [1, 1, 1], true); for (const x of [-0.5, 0.5]) add(g, new THREE.DodecahedronGeometry(0.14), 0x8c8f98, [x, 0.08, 0.5]); return g;
}
