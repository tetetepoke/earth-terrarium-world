// 発明した道具と炉の形。道具は持つ所を下にして、上（+Y）へのばす。長さは1 m をそのままの大きさで作る
import * as THREE from 'three';
import { PARTS, type Build } from './parts';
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
  if (kind === 'w') { add(g, new THREE.BoxGeometry(0.2, 0.03, 0.2), c, [0, -0.02, 0.11 * side], [side * 0.25, 0, 0]); add(g, new THREE.BoxGeometry(0.26, 0.022, 0.08), c, [0, -0.055, 0.22 * side], [side * 0.45, 0, 0]); }
  const up = top ? 0 : side * Math.PI / 2, w = new THREE.Group(); w.rotation.x = up; g.add(w); // 先に付く形。横に付けるときは、横へ向ける
  if (kind === 'p') add(w, new THREE.ConeGeometry(0.06, 0.3, 4), c, [0, 0.14, 0], [0, 0, 0], [0.45, 1, 1]);
  if (kind === 'k') add(w, plate([[-0.035, 0], [0.035, 0], [0.04, 0.17], [-0.01, 0.27], [-0.035, 0.2]], 0.02), c);
  if (kind === 'l') { add(w, plate([[-0.045, 0], [0.045, 0], [0.04, 0.5], [0, 0.66], [-0.04, 0.5]], 0.025), c); add(w, new THREE.BoxGeometry(0.05, 0.045, 0.22), c, [0, 0, 0]); }
  if (kind === 'e') { add(w, rod(0.03, 0.036, 0.2, 6), c, [0, 0.1, 0]); add(w, plate([[-0.036, 0], [0.036, 0], [0.012, 0.1], [-0.012, 0.1]], 0.03), c, [0, 0.19, 0]); }
  if (kind === 'b') add(w, plate([[-0.03, 0], [0.09, 0.01], [0.09, 0.2], [0.03, 0.29], [-0.03, 0.3]], 0.014), c);
  if (kind === 'n') { const z: [number, number][] = [[-0.03, 0], [0.05, 0]]; for (let i = 0; i < 9; i++) z.push([0.075, 0.03 + i * 0.05], [0.05, 0.055 + i * 0.05]); z.push([-0.02, 0.5]); add(w, plate(z, 0.01), c); }
  if (kind === 'v') add(w, plate([[-0.04, 0], [0.04, 0], [0.12, 0.06], [0.12, 0.25], [0, 0.36], [-0.12, 0.25], [-0.12, 0.06]], 0.025), c);
  return g;
}
const TOP = new Set(['p', 'k', 'l', 'v', 'd', 'e', 'b', 'n']);
export function toolShape(d: Design): THREE.Group {
  const g = new THREE.Group(), L = LENGTHS[d.len].m, H = HANDLES[d.handle], B = BINDS[d.bind].color; add(g, rod(0.022, 0.028, L), H.color, [0, L / 2, 0]); if (d.handle === 'b') for (const y of [0, L]) add(g, new THREE.IcosahedronGeometry(0.042), H.color, [0, y, 0]);
  const top = TOP.has(d.head), a = head(d.head, STUFF[d.stuff].color, 1, top); a.position.y = top ? L - 0.03 : L - 0.09; g.add(a); if (d.back) { const both = TOP.has(d.back) && !top, b = head(d.back, STUFF[d.backStuff].color, -1, both); b.position.y = both ? L - 0.03 : L - 0.1; g.add(b); }
  if (d.bind === 'c' || d.bind === 'h') for (const y of [0.03, 0.09, 0.15]) add(g, rod(0.036, 0.036, 0.035), B, [0, L - y, 0], [0.12, 0, 0.1]); else for (const y of [0.05, 0.13]) add(g, new THREE.IcosahedronGeometry(0.03), B, [0.025, L - y, 0]); return g;
}
export function furnaceMesh(brick: boolean): THREE.Group {
  const g = new THREE.Group(), body = brick ? 0xb5563c : 0x9a8468, rim = brick ? 0x8d3f2c : 0x7f8088; for (let i = 0; i < 4; i++) add(g, rod(0.56 - i * 0.085, 0.62 - i * 0.085, 0.3, 9), i % 2 ? body : brick ? 0xc56a4c : 0xa8926f, [0, 0.15 + i * 0.29, 0], [0, i * 0.35, 0]); add(g, rod(0.2, 0.27, 0.34, 8), rim, [0, 1.32, 0]);
  add(g, new THREE.BoxGeometry(0.42, 0.4, 0.2), rim, [0, 0.22, 0.52]); add(g, new THREE.BoxGeometry(0.28, 0.27, 0.06), 0xff8a2a, [0, 0.19, 0.61], [0, 0, 0], [1, 1, 1], true); for (const x of [-0.5, 0.5]) add(g, new THREE.DodecahedronGeometry(0.14), 0x8c8f98, [x, 0.08, 0.5]); return g;
}
/** 組み立てた物の形。部品の数だけ見せる。車輪が下、台、その上に滑車と歯車 */
export function builtShape(b: Build): THREE.Group {
  const g = new THREE.Group(), WOOD = 0xb98a55, DARK = 0x7a5230, IRON = 0x8b95a1, wheels = Math.min(4, b.wheel), R = 0.34, deck = wheels ? R * 1.25 : 0.12, wide = 0.78, long = 0.55 + 0.17 * Math.min(6, b.board);
  const ring = (r: number, t: number, c: number, p: V, spin = 0) => { add(g, rod(r, r, t, 14), c, p, [0, spin, Math.PI / 2]); add(g, rod(r * 0.28, r * 0.28, t * 1.6, 8), IRON, p, [0, 0, Math.PI / 2]); };
  for (let i = 0; i < wheels; i++) { const z = wheels > 2 ? (i < 2 ? -long * 0.3 : long * 0.3) : wheels === 1 ? long * 0.4 : 0; ring(R, 0.09, DARK, [wheels === 1 ? 0 : (i % 2 ? 1 : -1) * wide * 0.6, R, z]); for (const a of [0, Math.PI / 2]) add(g, new THREE.BoxGeometry(0.1, R * 1.7, 0.05), WOOD, [wheels === 1 ? 0 : (i % 2 ? 1 : -1) * wide * 0.6, R, z], [a, 0, 0]); }
  for (let i = 0; i < Math.min(2, b.axle); i++) add(g, rod(0.035, 0.035, wide * 1.25), DARK, [0, wheels ? R : 0.1, wheels > 2 ? (i ? 1 : -1) * long * 0.3 : i * 0.2], [0, 0, Math.PI / 2]);
  const n = Math.min(6, b.board); for (let i = 0; i < n; i++) add(g, new THREE.BoxGeometry(wide, 0.05, long / n * 0.94), i % 2 ? WOOD : 0xc99c66, [0, deck, -long / 2 + long * (i + 0.5) / n]); if (n && (b.wheel || b.rope)) for (const s of [-1, 1]) add(g, rod(0.022, 0.026, 0.8), DARK, [s * wide * 0.38, deck + 0.08, -long / 2 - 0.34], [Math.PI / 2 - 0.2, 0, 0]);
  const cogs = Math.min(4, b.gear + b.metal_gear), pul = Math.min(4, b.pulley); if (pul || (cogs && b.rope)) { const h = deck + 0.95; for (const s of [-1, 1]) add(g, rod(0.035, 0.04, 1.02), DARK, [0, deck + 0.46, s * 0.26], [s * 0.26, 0, 0]); for (let i = 0; i < pul; i++) { ring(0.11, 0.05, WOOD, [0.09 * (i - (pul - 1) / 2), h - (i % 2) * 0.42, 0]); add(g, rod(0.012, 0.012, 0.5, 5), 0xcbb58a, [0.09 * (i - (pul - 1) / 2), h - 0.28, 0.1]); } }
  for (let i = 0; i < cogs; i++) { const c = i < b.metal_gear ? 0xc79a45 : WOOD, r = i % 2 ? 0.12 : 0.21, p: V = [wide * 0.45, deck + 0.24 + (i > 1 ? 0.3 : 0), i % 2 ? 0.33 : 0]; add(g, rod(r, r, 0.05, 12), c, p, [0, 0, Math.PI / 2]); for (let k = 0; k < 10; k++) { const a = k / 10 * Math.PI * 2; add(g, new THREE.BoxGeometry(0.05, 0.05, 0.05), c, [p[0], p[1] + Math.cos(a) * r * 1.12, p[2] + Math.sin(a) * r * 1.12], [a, 0, 0]); } }
  if (!g.children.length) PARTS.filter(p => b[p]).forEach((_, i) => add(g, rod(0.07, 0.07, 0.05, 10), i % 2 ? WOOD : IRON, [i * 0.18, 0.05, 0])); return g;
}
