// 地表に出ている鉱脈：落ちている鉱石のかけらと、色の付いた露頭。歩いて場所が変わったときだけ、作り直す
import * as THREE from 'three';
import type { Vec3 } from '@et/sim/cubesphere';
import { ITEMS } from '@et/game/data';
import { groundRadius, hash } from '../terrain/node';
import type { WorldTerrain } from '../terrain/terrain';
import { comb, cross, unit } from '../terrain/vec';
import { MATTER } from '../world/matter';
import { spur, type Body, type Ores } from '../world/ores';
import type { Kind, Nature } from './nature';

/** 見える広さ [m]、作り直す歩いた長さ [m]、いちばん多い数 */ const FAR = 110, STEP = 14, MANY = 220, ROCKS = 60;
export interface Gem { id: string; item: string; at: Vec3; d: Vec3; kind: Kind }
const kinds = new Map<string, Kind>();
export const gemKind = (item: string): Kind => { let k = kinds.get(item); if (!k) kinds.set(item, k = { plant: null, label: `${ITEMS[item].name.replace(/（.*）/, '')}を拾う`, icon: ITEMS[item].icon, parts: [{ item, stock: 1, regrow: 0, take: 1 }], atlasId: null }); return k; };
export class OreView {
  readonly group = new THREE.Group(); private at: Vec3 | null = null; private o: Vec3 = [0, 0, 0]; private list: Gem[] = []; private gems: THREE.InstancedMesh; private rocks: THREE.InstancedMesh; bodies: Body[] = [];
  constructor(private T: WorldTerrain, private ores: () => Ores | null, private N: Nature) {
    const mesh = (g: THREE.BufferGeometry, n: number) => { const m = new THREE.InstancedMesh(g, new THREE.MeshLambertMaterial({ color: '#ffffff', flatShading: true }), n); m.count = 0; m.frustumCulled = false; m.setColorAt(0, new THREE.Color()); this.group.add(m); return m; };
    this.gems = mesh(new THREE.IcosahedronGeometry(1, 0), MANY); this.rocks = mesh(new THREE.DodecahedronGeometry(1, 0), ROCKS);
  }
  /** 拾ったあとや、地面が変わったあとに、次のコマで作り直す */ stale() { this.at = null; }
  update(dir: Vec3, foot: Vec3, seen: boolean) {
    this.group.visible = seen; const o = this.ores(); if (!seen || !o) return; if (!this.at || Math.hypot(...comb([dir, 1], [this.at, -1])) * this.T.R > STEP) this.build(o, dir, foot); this.group.position.set(...comb([this.o, 1], [foot, -1]));
  }
  private build(o: Ores, dir: Vec3, foot: Vec3) {
    this.at = dir; this.o = foot; this.list = []; const R = this.T.R, M = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0), C = new THREE.Color(), gray = new THREE.Color(0x8b8378); let n = 0, k = 0;
    this.bodies = o.near(dir, FAR).map(x => x.b); const put = (m: THREE.InstancedMesh, i: number, d: Vec3, size: number, turn: number, sink: number, col: THREE.Color, flat: number) => { const g = groundRadius(this.T, d); if (g.water !== null) return null; const p = comb([d, g.r + size * (1 - sink) * flat]); up.setFromUnitVectors(Y, new THREE.Vector3(...d)); q.setFromAxisAngle(Y, turn).premultiply(up); M.compose(new THREE.Vector3(...comb([p, 1], [foot, -1])), q, new THREE.Vector3(size, size * flat, size * 0.85)); m.setMatrixAt(i, M); m.setColorAt(i, col); return p; };
    for (const b of this.bodies) {
      if (b.top > 0.6) continue; const main = C.set(MATTER[b.sys.cap[0][0]]?.color ?? 0x8b8378).clone(), E = unit(cross(Math.abs(b.d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], b.d)), U = cross(b.d, E);
      for (let i = 0; i < (b.lode ? 24 : 5) && k < ROCKS; i++) { const a = hash(b.seed, i, 71) * 6.28, r = (b.lode ? 5 : b.r * 0.25) * hash(b.seed, i, 73) / R, [cx, cy] = b.lode ? spur(b, i % 4) : [0, 0], d = unit(comb([b.d, 1], [E, Math.cos(a) * r + cx / R], [U, Math.sin(a) * r + cy / R])), s = 0.45 + 0.8 * hash(b.seed, i, 79) ** 2; if (put(this.rocks, k, d, s, a, 0.55, gray.clone().lerp(main, 0.25 + 0.45 * hash(b.seed, i, 83)), 0.7)) k++; }
      for (const s of o.stones(b)) { if (n >= MANY) break; const kind = gemKind(s.item); if (Math.hypot(...comb([s.d, 1], [dir, -1])) * R > FAR || !(this.N.stock(s.id, kind)[s.item] >= 1)) continue; const p = put(this.gems, n, s.d, s.size, s.turn, 0.25, C.set(MATTER[s.item]?.color ?? 0x8c8f98), 0.8); if (p) { n++; this.list.push({ id: s.id, item: s.item, at: p, d: s.d, kind }); } }
    }
    this.gems.count = n; this.rocks.count = k; for (const m of [this.gems, this.rocks]) { m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; }
  }
  /** 手の届くかけら */
  reach(p: Vec3, m = 1.5): Gem | null { let best: Gem | null = null, g = m; for (const x of this.list) { const l = Math.hypot(...comb([x.at, 1], [p, -1])); if (l < g) { g = l; best = x; } } return best; }
  /** いちばん近い、その鉱石のかけら（まだ見えていない所もふくむ） */
  seek(dir: Vec3, item: string, far = 1500): { gem: Gem; m: number } | null {
    const o = this.ores(); if (!o) return null; for (const { b } of o.near(dir, far)) { if (!b.sys.cap.some(c => c[0] === item)) continue; let best: Gem | null = null, g = Infinity; for (const s of o.stones(b)) { const kind = gemKind(s.item), l = Math.hypot(...comb([s.d, 1], [dir, -1])) * this.T.R; if (s.item !== item || l >= g || !(this.N.stock(s.id, kind)[item] >= 1)) continue; const w = groundRadius(this.T, s.d); if (w.water !== null) continue; g = l; best = { id: s.id, item, d: s.d, at: comb([s.d, w.r]), kind }; } if (best) return { gem: best, m: g }; } return null;
  }
  dispose() { for (const m of [this.gems, this.rocks]) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); m.dispose(); } }
}
