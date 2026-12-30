// 仲間が水車・機械小屋・中継の軸を建てる所を探す（画面を使わない）。流れの測り方は、遊ぶ人が建てるときと同じ（mill-site.ts）
import type { Vec3 } from '@et/sim/cubesphere';
import type { WorldTerrain } from '../terrain/terrain';
import { comb, cross, flat, unit } from '../terrain/vec';
import { toDir, toGeo, type GeoPos } from '../world/geo';
import type { House, HouseKind } from './camp';
import { BLOW_R, LINK, SHAFT, bestCogs, network, type Mach, type Power } from './machines';
import { measure, type Spot } from './mill-site';

export interface Place { lat: number; lon: number; rot: number }
export interface SiteHost { T: WorldTerrain; houses(): House[]; /** 村の中心 */ center(): Vec3 | null; /** 建てられないわけ */ problem(k: HouseKind, at: Vec3, face: Vec3): string | null; /** 正面の向き [度] */ rot(at: Vec3, face: Vec3): number; now(): number; /** 地面を変えた回数の目安 */ land(): number }
/** 水車を探す広さと、使える力の下限 [W] */ export const WATER_R = 66; const WEAK = 80, STEP = 3, DAY = 1440_000;
type Water = Spot & Power;
export class Sites {
  private key = ''; private todo: Vec3[] | null = null; private i = 0; private hits: Water[] = []; private found: (Place & { watts: number; rpm: number }) | null | undefined; private at = 0; private none = new Map<string, number>();
  constructor(private h: SiteHost, private budget = 6) {}
  private gap(a: Vec3, b: Vec3) { return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) * this.h.T.R; }
  private spot(d: Vec3, face: Vec3): Place { const g: GeoPos = toGeo(d); return { lat: g.lat, lon: g.lon, rot: this.h.rot(d, face) }; }
  private ring(c: Vec3, r: number, k: number, n: number): Vec3 { const a = flat(Math.abs(c[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], c), b = cross(a, c), t = k / n * Math.PI * 2; return unit(comb([c, 1], [a, Math.cos(t) * r / this.h.T.R], [b, Math.sin(t) * r / this.h.T.R])); }
  /** その点から軸のとどく所で、kind を建てられる、goal にいちばん近い所 */
  private beside(kind: 'mill' | 'shaft', from: Vec3[], goal: Vec3, ok: (d: Vec3) => boolean = () => true): Vec3 | null { let best: Vec3 | null = null, m = Infinity; for (const c of from) for (const r of [4, 5, 6, LINK - 0.4]) for (let k = 0; k < 16; k++) { const d = this.ring(c, r, k, 16), g = this.gap(d, goal); if (g < m && ok(d) && !this.h.problem(kind, d, flat(comb([goal, 1], [d, -1]), d))) { m = g; best = d; } } return best; }
  /** 水車を建てる所。まだ探している間は undefined、無ければ null */
  wheel(): (Place & { watts: number; rpm: number }) | null | undefined {
    const h = this.h, T = h.T, c = h.center(); if (!c) return null; const key = `${h.land()}/${toGeo(c).lat.toFixed(5)}/${toGeo(c).lon.toFixed(5)}`; if (this.key !== key || (this.found !== undefined && h.now() - this.at > DAY)) { this.key = key; this.todo = null; this.found = undefined; this.at = h.now(); } if (this.found !== undefined) return this.found;
    const t0 = performance.now(); if (!this.todo) { // 沢と小川は流れの真ん中を、大きな川と水路は、まわりをます目で
      const l: Vec3[] = [], R = T.R; for (const p of T.streams?.within(c, WATER_R).pieces ?? []) { const n = Math.max(1, Math.ceil(this.gap(p.a, p.b) / 1.5)); for (let k = 0; k <= n; k++) { const d = unit(comb([p.a, 1 - k / n], [p.b, k / n])); if (this.gap(d, c) < WATER_R) l.push(d); } }
      const a = flat(Math.abs(c[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], c), b = cross(a, c); for (let x = -WATER_R; x <= WATER_R; x += STEP) for (let z = -WATER_R; z <= WATER_R; z += STEP) if (x * x + z * z < WATER_R * WATER_R) l.push(unit(comb([c, 1], [a, x / R], [b, z / R]))); this.todo = l; this.i = 0; this.hits = []; if (performance.now() - t0 > this.budget) return undefined;
    }
    for (; this.i < this.todo.length; this.i++) { if (performance.now() - t0 > this.budget) return undefined; const p = measure(T, this.todo[this.i]); if (p && p.watts >= WEAK) this.hits.push(p); }
    const worth = (p: Water) => Math.min(3000, p.watts) / (1 + this.gap(p.at, c) / 60), wheels = h.houses().filter(o => o.kind === 'waterwheel').map(o => toDir(o) as Vec3); this.hits.sort((a, b) => worth(b) - worth(a)); const tried: Vec3[] = [];
    while (this.hits.length) { if (tried.length && performance.now() - t0 > this.budget * 2) return undefined; const p = this.hits.shift()!; if (tried.some(q => this.gap(q, p.at) < 3) || wheels.some(q => this.gap(q, p.at) < 3)) continue; tried.push(p.at); if (this.beside('mill', [p.at], c)) return this.found = { ...this.spot(p.at, comb([p.dir, -1])), watts: p.watts, rpm: p.rpm }; if (tried.length > 12) break; }
    return this.found = null;
  }
  /** 水車を置いたときの力。流れが無ければ null */
  flow(at: Vec3) { const m = measure(this.h.T, at); return m && m.watts >= 5 ? { watts: m.watts, rpm: m.rpm, head: Math.round(m.head * 100) / 100, flow: Math.round(m.speed * 100) / 100 } : null; }
  /** その機械のための、小屋か中継の軸の所。歯車の数も決める */
  mill(m: Mach): (Place & { kind: 'mill' | 'shaft'; cogs: number }) | null {
    const h = this.h, all = h.houses(), key = `${m}/${all.length}/${h.land()}`; if ((this.none.get(key) ?? -Infinity) > h.now()) return null; const c = h.center()!, net = network(all, h.T.R), on = all.filter(o => net.wheel.has(o.id) && bestCogs(m, this.share(all, net, o), net.wheel.get(o.id)!.rpm ?? 0).pace > 0.05); const goal = m === 'blow' ? all.filter(o => o.kind === 'furnace').map(o => toDir(o) as Vec3).sort((a, b) => this.gap(a, c) - this.gap(b, c))[0] : m === 'pump' ? all.filter(o => o.kind === 'farm').map(o => toDir(o) as Vec3).sort((a, b) => this.gap(a, c) - this.gap(b, c))[0] ?? c : c; if (!on.length || !goal) return null; const from = on.map(o => toDir(o) as Vec3), face = (d: Vec3) => flat(comb([goal, 1], [d, -1]), d), cogsAt = () => { const w = net.wheel.get(on[0].id)!; return bestCogs(m, this.share(all, net, on[0]), w.rpm ?? 0).cogs; };
    const d = this.beside('mill', from, goal, m === 'blow' ? q => this.gap(q, goal) < BLOW_R - 0.4 : undefined); if (d) return { ...this.spot(d, face(d)), kind: 'mill', cogs: cogsAt() }; const s = all.filter(o => o.kind === 'shaft' && net.wheel.has(o.id)).length < 3 ? this.beside('shaft', from, goal, q => from.every(p => this.gap(p, q) > 3.5) && Math.min(...from.map(p => this.gap(p, goal))) - this.gap(q, goal) > 2) : null; if (s) return { ...this.spot(s, face(s)), kind: 'shaft', cogs: 0 }; this.none.set(key, h.now() + DAY); return null;
  }
  /** つながっている機械で分けたあとの力 */
  private share(all: House[], net: ReturnType<typeof network>, o: House) { const w = net.wheel.get(o.id)!; return (w.watts ?? 0) * SHAFT / (1 + all.filter(x => x.kind === 'mill' && x.mach && net.wheel.get(x.id) === w).length); }
  /** 建っている小屋に、機械を入れるときの歯車の数。動かせなければ null */
  cogs(hut: House, m: Mach): number | null { const all = this.h.houses(), net = network(all, this.h.T.R), w = net.wheel.get(hut.id); if (!w) return null; const b = bestCogs(m, this.share(all, net, hut), w.rpm ?? 0); return b.pace > 0.05 ? b.cogs : null; }
}
