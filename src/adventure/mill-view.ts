// 水車・中継の軸・機械小屋の形と、回る動き
import * as THREE from 'three';
import type { House } from './camp';
import { MAKES, WHEEL_D, WHEEL_W, isMach, ratioOf, type Net } from './machines';
const mats = new Map<number, THREE.MeshLambertMaterial>(), mat = (c: number) => { let m = mats.get(c); if (!m) mats.set(c, m = new THREE.MeshLambertMaterial({ color: c, flatShading: true })); return m; };
type V = [number, number, number]; const WOOD = 0xb98a55, PALE = 0xcfa36b, DARK = 0x7a5230, IRON = 0x8b95a1, STONE = 0x9a9da6;
const add = (g: THREE.Object3D, geo: THREE.BufferGeometry, c: number, p: V = [0, 0, 0], r: V = [0, 0, 0]) => { const m = new THREE.Mesh(geo, mat(c)); m.position.set(...p); m.rotation.set(...r); g.add(m); return m; };
const box = (x: number, y: number, z: number) => new THREE.BoxGeometry(x, y, z), rod = (r: number, h: number, n = 7) => new THREE.CylinderGeometry(r, r, h, n);
/** 原点は、水車の軸の高さ。z が流れの向き、軸は x */
export function wheelMesh(): THREE.Group {
  const g = new THREE.Group(), s = new THREE.Group(), R = WHEEL_D / 2, N = 12; s.name = 'spin'; g.add(s); add(s, rod(0.09, WHEEL_W + 0.9), DARK, [0, 0, 0], [0, 0, Math.PI / 2]);
  for (const x of [-WHEEL_W / 2, WHEEL_W / 2]) { for (let k = 0; k < N; k++) { const a = (k + 0.5) / N * Math.PI * 2; add(s, box(0.07, 0.16, R * 0.54), WOOD, [x, Math.cos(a) * R * 0.86, Math.sin(a) * R * 0.86], [a, 0, 0]); } for (let k = 0; k < 3; k++) add(s, box(0.06, R * 1.72, 0.1), DARK, [x, 0, 0], [k * Math.PI / 3, 0, 0]); }
  for (let k = 0; k < N; k++) { const a = k / N * Math.PI * 2; add(s, box(WHEEL_W, 0.34, 0.045), k % 2 ? WOOD : PALE, [0, Math.cos(a) * (R - 0.17), Math.sin(a) * (R - 0.17)], [a + 0.18, 0, 0]); }
  for (const x of [-0.78, 0.78]) { for (const z of [-1, 1]) add(g, rod(0.075, 2.1), DARK, [x, -0.85, z * 0.42], [-z * 0.42, 0, 0]); add(g, box(0.18, 0.2, 0.34), IRON, [x, 0.02, 0]); } return g;
}
export function postMesh(): THREE.Group { const g = new THREE.Group(); for (const s of [-1, 1]) add(g, rod(0.05, 1.05), DARK, [0, 0.5, s * 0.16], [-s * 0.3, 0, 0]); add(g, box(0.26, 0.14, 0.2), IRON, [0, 1, 0]); add(g, box(0.5, 0.12, 0.6), WOOD, [0, 0.05, 0]); return g; }
/** 軸が入る高さ [m] */ export const AXIS = 1;
export function millMesh(h: House): THREE.Group {
  const g = new THREE.Group(), s = new THREE.Group(), b = new THREE.Group(); s.name = 'spin'; b.name = 'bob'; add(g, box(2.2, 0.14, 2.2), WOOD, [0, 0.07, 0]); for (const x of [-1, 1]) for (const z of [-1, 1]) add(g, rod(0.075, 2.1), DARK, [x * 0.98, 1.1, z * 0.98]);
  for (const x of [-1, 1]) add(g, box(1.45, 0.1, 2.6), 0xc9a65a, [x * 0.62, 2.42, 0], [0, 0, -x * 0.5]); add(g, box(2.0, 0.75, 0.08), PALE, [0, 0.5, -0.98]); g.add(s, b); const cogs = Math.min(3, (h.cogs ?? 0) + (h.fine ?? 0));
  for (let i = 0; i < cogs; i++) { const c = i < (h.fine ?? 0) ? 0xc79a45 : WOOD, w = new THREE.Group(); w.name = i % 2 ? 'cogB' : 'cogA'; w.position.set(0.86 - i * 0.12, AXIS + (i % 2 ? 0.4 : 0), 0); const r = i % 2 ? 0.14 : 0.3; add(w, rod(r, 0.07, 12), c, [0, 0, 0], [0, 0, Math.PI / 2]); for (let k = 0; k < 12; k++) { const a = k / 12 * Math.PI * 2; add(w, box(0.07, 0.07, 0.06), c, [0, Math.cos(a) * r * 1.1, Math.sin(a) * r * 1.1], [a, 0, 0]); } g.add(w); }
  // 入れた材料と、できた物。数に合わせて turn() が出し入れする
  const m = h.mach, pile = (name: string, n: number, f: (i: number) => void) => { for (let i = 0; i < n; i++) { const k = g.children.length; f(i); for (const c of g.children.slice(k)) c.name = `${name}${i}`; } };
  if (m === 'saw') { pile('in', 3, i => add(g, rod(0.13, 1.6), 0x7a5230, [-0.72 + (i === 2 ? 0.13 : i * 0.26 - 0.02), i === 2 ? 0.5 : 0.28, -0.05], [Math.PI / 2, 0, 0])); pile('out', 4, i => add(g, box(0.42, 0.07, 1.5), i % 2 ? PALE : 0xe0bd86, [0.7, 0.18 + i * 0.09, -0.1])); }
  else if (m) { const c = m === 'grind' ? [0x9c6b3a, 0xf1e4c8] : m === 'forge' ? [0x5d5148, 0xaab2bd] : [0xa9784a, 0x4f9ed6]; if (m !== 'blow') { pile('in', 3, i => add(g, new THREE.DodecahedronGeometry(0.17), c[0], [-0.78, 0.3 + (i === 2 ? 0.24 : 0), -0.6 + (i % 2) * 0.34 + (i === 2 ? 0.17 : 0)])); pile('out', 3, i => add(g, m === 'forge' ? box(0.5, 0.08, 0.16) : new THREE.DodecahedronGeometry(0.17), c[1], m === 'forge' ? [0.7, 0.2 + i * 0.1, -0.5] : [0.78, 0.3 + (i === 2 ? 0.24 : 0), -0.6 + (i % 2) * 0.34 + (i === 2 ? 0.17 : 0)])); } }
  if (m === 'grind') { add(g, rod(0.52, 0.24, 14), STONE, [0, 0.42, 0]); s.position.set(0, 0.66, 0); s.userData.axis = 'y'; add(s, rod(0.5, 0.2, 14), 0x8a8e99); add(s, rod(0.05, 0.75), DARK, [0, 0.35, 0]); add(s, box(0.9, 0.05, 0.08), DARK, [0, 0.13, 0]); add(g, new THREE.CylinderGeometry(0.3, 0.12, 0.35, 6), PALE, [0, 1.55, 0]); }
  if (m === 'saw') { add(g, box(0.7, 0.12, 1.9), DARK, [0, 0.62, 0]); add(g, rod(0.17, 1.7), 0x865c39, [0, 0.84, 0.1], [Math.PI / 2, 0, 0]).name = 'job'; add(b, box(0.62, 1.15, 0.05), WOOD, [0, 1.05, 0.2]); add(b, box(0.46, 0.95, 0.07), 0x16245f, [0, 1.05, 0.2]); add(b, box(0.05, 1.0, 0.09), IRON, [0, 1.05, 0.2]); }
  if (m === 'pump') { add(g, rod(0.42, 0.5, 10), DARK, [0, 0.36, 0]); add(g, rod(0.36, 0.52, 10), 0x4f9ed6, [0, 0.37, 0]); s.position.set(0, 1.25, 0); add(s, rod(0.34, 0.12, 12), WOOD, [0, 0, 0], [0, 0, Math.PI / 2]); for (const z of [-0.3, 0.3]) for (let k = 0; k < 3; k++) add(b, box(0.2, 0.14, 0.14), PALE, [0, 0.6 + k * 0.28, z]); }
  if (m === 'blow') { add(g, box(0.9, 0.1, 1.1), WOOD, [0, 0.45, 0]); add(b, new THREE.CylinderGeometry(0.45, 0.45, 0.5, 8), 0x8a5a3a, [0, 0.75, 0]); add(g, rod(0.07, 0.9), IRON, [0, 0.42, 0.95], [Math.PI / 2, 0, 0]); }
  if (m === 'forge') { add(g, box(0.5, 0.5, 0.45), STONE, [0, 0.39, 0.5]); add(g, box(0.3, 0.1, 0.3), IRON, [0, 0.68, 0.5]); add(b, box(0.12, 0.12, 1.5), DARK, [0, 1.15, 0]); add(b, box(0.26, 0.4, 0.26), IRON, [0, 1.02, 0.5]); } return g;
}
/** 1こまの動き。t：画面の時計 [秒] */
export function turn(o: THREE.Object3D, h: House, net: Net, t: number) {
  const w = h.kind === 'waterwheel' ? h : net.wheel.get(h.id), rpm = (w?.watts ?? 0) >= 5 ? w!.rpm ?? 0 : 0, s = o.getObjectByName('spin'); if (h.kind === 'waterwheel') { if (s) s.rotation.x = t * rpm * Math.PI / 30 * ((h.head ?? 0) >= 1.6 ? 1 : -1); return; }
  if (!isMach(h.mach)) return; const out = MAKES[h.mach], made = out ? h.items?.[out] ?? 0 : 0, left = Object.entries(h.items ?? {}).reduce((a, [i, n]) => a + (i === out ? 0 : n), 0), per = h.mach === 'saw' ? 1 : 6, many = h.mach === 'saw' ? 5 : 3; for (const x of o.children) if (x.name.startsWith('in')) x.visible = left > +x.name[2] * per; else if (x.name.startsWith('out')) x.visible = made > +x.name[3] * many; else if (x.name === 'job') x.visible = left > 0;
  const r = net.run.get(h.id), go = r && (r.pace > 0) ? Math.min(100, rpm * ratioOf(h)) : 0, a = t * go * Math.PI / 30, b = o.getObjectByName('bob'); if (s) { if (s.userData.axis === 'y') s.rotation.y = a; else s.rotation.x = a; } for (const [n, k] of [['cogA', 1], ['cogB', -2.1]] as const) o.traverse(x => { if (x.name === n) x.rotation.x = a * k / Math.max(1, ratioOf(h) / 3); });
  if (b) { const v = Math.min(8, a ? go * Math.PI / 30 : 0) * t, up = go ? h.mach === 'forge' ? Math.abs(Math.sin(v / 2)) ** 2 : (Math.sin(v) + 1) / 2 : 0; b.position.y = (h.mach === 'forge' ? 0.3 : h.mach === 'blow' ? 0 : 0.18) * up; b.scale.y = h.mach === 'blow' ? 1 - 0.3 * up : 1; b.position.y += h.mach === 'blow' ? 0.22 * up : 0; }
}
/** 2つの点をつなぐ軸。a は原点 */
export function rodTo(o: THREE.Mesh | null, v: THREE.Vector3): THREE.Mesh { const m = o ?? new THREE.Mesh(rod(0.06, 1), mat(DARK)), L = v.length(); m.scale.set(1, L, 1); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), v.clone().normalize()); return m; }
