// 飼っている動物・わなにかかった動物と、囲いの見た目。囲いの中を歩き、連れている動物は後ろをついて来る
import * as THREE from 'three';
import type { Vec3 } from '@et/sim/cubesphere';
import type { FaunaSource } from '@et/render/ground-fauna';
import { entryById } from '@et/atlas/entries';
import type { WorldTerrain } from '../terrain/terrain';
import { groundRadius } from '../terrain/node';
import { comb, cross, flat, unit } from '../terrain/vec';
import { isPen, type Camp } from './camp';
import { toDir } from '../world/geo';
import { PEN, spOf, type Kept } from './keep';
import { PEN_GATE, type Fold, type Yard } from './yard';

const m1 = (g: THREE.BufferGeometry, c: string) => new THREE.Mesh(g, new THREE.MeshLambertMaterial({ color: c, flatShading: true }));
/** 囲い：杭を円く打ち、横木を2段に結ぶ。正面（+Z）が出入り口 */
export function penMesh(): THREE.Group {
  const o = new THREE.Group(), R = PEN.r, n = 16, span = Math.PI * 2 - PEN_GATE * 2, at = (i: number) => { const a = PEN_GATE + span * i / n; return new THREE.Vector3(Math.sin(a) * R, 0, Math.cos(a) * R); }, up = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i <= n; i++) { const p = at(i), h = i === 0 || i === n ? 1.5 : 1.15, q = m1(new THREE.CylinderGeometry(0.05, 0.07, h + 0.5, 6), '#7a5232'); q.position.set(p.x, h / 2 - 0.25, p.z); o.add(q); if (i === n) break; const e = at(i + 1), d = e.clone().sub(p); for (const y of [0.4, 0.85]) { const r = m1(new THREE.CylinderGeometry(0.035, 0.035, d.length() + 0.12, 5), '#8a6038'); r.position.copy(p).add(e).multiplyScalar(0.5).setY(y); r.quaternion.setFromUnitVectors(up, d.clone().normalize()); o.add(r); } }
  const t = m1(new THREE.CylinderGeometry(0.55, 0.45, 0.22, 8), '#8a6038'); t.position.set(0, 0.11, -1.9); t.scale.z = 0.6; o.add(t); return o;
}
interface Pet { o: THREE.Group | null; d: Vec3; h: Vec3; goal: Vec3 | null; wait: number; speed: number; dead: boolean; high: number; phase: number }
export class KeepView {
  readonly group = new THREE.Group(); private pets = new Map<string, Pet>();
  constructor(private T: WorldTerrain, private yard: Yard, private source: FaunaSource) {}
  get count() { return [...this.pets.values()].filter(p => p.o).length; }
  where(id: string): Vec3 | null { return this.pets.get(id)?.d ?? null; }
  update(camp: Camp, foot: Vec3, me: Vec3, face: Vec3, dt: number, now: number) {
    const R = this.T.R, gap = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) * R, want: { id: string; sp: string; at: Vec3; pen: Vec3 | null; fold?: Fold | null; led: number; young: boolean }[] = [];
    camp.led.forEach((k, i) => want.push({ id: `k${k.id}`, sp: k.sp, at: unit(comb([me, 1], [face, -(2 + i) / R])), pen: null, led: i, young: false }));
    for (const h of camp.houses) { if (!isPen(h) && h.kind !== 'trap') continue; const d = h.pen ? toDir(h.pen) as Vec3 : this.yard.frame(h).d; if (gap(d, me) > 90) continue; if (h.caught) want.push({ id: `t${h.id}`, sp: h.caught, at: d, pen: null, led: -1, young: false }); (h.herd ?? []).forEach((k: Kept) => want.push({ id: `k${k.id}`, sp: k.sp, at: d, pen: d, fold: h.pen && this.yard.fold(h.pen), led: -1, young: k.gen > 1 && k.tame < 0.5 })); }
    const keep = new Set(want.slice(0, 20).map(w => w.id)); for (const [id, p] of this.pets) if (!keep.has(id)) { p.dead = true; if (p.o) this.group.remove(p.o); this.pets.delete(id); }
    for (const w of want.slice(0, 20)) {
      let p = this.pets.get(w.id); if (!p) { const a = Math.random() * 6.28, n = flat([0.3, 0.9, 0.2], w.at), r = w.pen && !w.fold ? 1.6 : 0.3; p = { o: null, d: unit(comb([w.at, 1], [n, Math.cos(a) * r / R], [cross(n, w.at), Math.sin(a) * r / R])), h: n, goal: null, wait: Math.random() * 3, speed: 0, dead: false, high: 0.5, phase: Math.random() * 6 }; this.pets.set(w.id, p); this.load(p, w.sp); }
      let go = 0, to: Vec3 | null = null; const sp = spOf(w);
      if (w.led >= 0) { const f = gap(p.d, me); if (f > 40) p.d = w.at; else if (f > 2.4 + w.led * 0.8) { to = me; go = f > 9 ? 8 : f > 4.5 ? 4.5 : 2.2; } }
      else if (w.pen) { const F = w.fold; if (F ? !this.yard.inFold(F, p.d) : gap(p.d, w.pen) > PEN.r) { p.d = w.pen; p.goal = null; } if (p.goal) { if (gap(p.d, p.goal) < 0.25) { p.goal = null; p.wait = 2 + Math.random() * 6; } else { to = p.goal; go = Math.min(0.6, sp.walk); } } else if ((p.wait -= dt) <= 0 && F) { const g = this.yard.spotIn(F, Math.random()), a = p.d; if ([1, 2, 3, 4, 5, 6, 7, 8].every(k => this.yard.inFold(F, unit(comb([a, 1 - k / 8], [g, k / 8]))))) p.goal = g; else p.wait = 0.3; } else if (p.wait <= 0) { const a = Math.random() * 6.28, r = Math.random() * (PEN.r - 1), n = flat([0.3, 0.9, 0.2], w.pen); p.goal = unit(comb([w.pen, 1], [n, Math.cos(a) * r / R], [cross(n, w.pen), Math.sin(a) * r / R])); } }
      p.speed += (go - p.speed) * Math.min(1, dt * 5); if (to && dt > 0) { p.h = flat(comb([p.h, 1], [flat(comb([to, 1], [p.d, -1], [p.h, 1e-12]), p.d), Math.min(3, dt * 6)]), p.d); p.d = unit(comb([p.d, 1], [p.h, p.speed * dt / R])); p.h = flat(p.h, p.d); }
      if (!p.o) continue; const g = groundRadius(this.T, p.d), y = Math.max(g.r, g.water === null ? 0 : g.water - p.high * 0.5), hop = p.speed > 0.25 ? Math.abs(Math.sin(now * Math.min(9, 3 + p.speed) + p.phase)) * 0.06 * p.high : 0, V = (v: Vec3) => new THREE.Vector3(...v);
      p.o.position.copy(V(comb([p.d, y + hop], [foot, -1]))); p.o.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(V(cross(p.d, p.h)), V(p.d), V(p.h)));
    }
  }
  private load(p: Pet, id: string) {
    const a = spOf({ sp: id }).atlasId; void this.source.model(a).then(m => { if (p.dead) return; const y = new THREE.Box3().setFromObject(m).max.y, tall = Number.isFinite(y) && y > 0.05 ? y : 0.4, long = Math.min(14, Math.max(0.45, (entryById(a)?.heightM ?? 0.5) / tall)); p.high = long * tall; const o = new THREE.Group(); o.add(m.clone()); o.scale.setScalar(long); p.o = o; this.group.add(o); }).catch(e => console.warn('動物の模型を読めませんでした', a, e));
  }
}
