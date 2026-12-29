// 仲間が掘る所をさがす（画面を使わない）。鉱脈の広がりと地層から、ほしい物が多く出る所を選ぶ。鉱石の出方そのものは変えない
import type { Vec3 } from '@et/sim/cubesphere';
import { groundRadius, hash } from '../terrain/node';
import type { WorldTerrain } from '../terrain/terrain';
import type { Layer } from '../terrain/strata';
import { comb, cross, unit } from '../terrain/vec';
import { toDir, toGeo, type GeoPos } from '../world/geo';
import type { Ores } from '../world/ores';
import { UNIT, YIELD } from './dig-tools';
import { frameAt, type Digging, type Move } from './dig';
import type { Order } from './order-save';
/** 仲間がさがす広さ [m]、1つの穴の半分の幅と深さ [m] */ export const VEIN_R = 350, PIT = 2, DEEP = 3.5;
const gap = (a: Vec3, b: Vec3, R: number) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) * R;
/** その穴を掘ると、ほしい物がいくつ出るか */
export function yieldAt(D: Digging, item: string, at: Vec3, deep: number, R: number): { n: number; level: number } | null {
  const T = D.T, g = groundRadius(T, at); if (g.water !== null || T.sample(at).kind !== 'land') return null; const level = Math.round((g.r - T.R - deep) * 100) / 100, F = frameAt(at, unit(cross(Math.abs(at[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], at))), p = D.carve(F, PIT, PIT, level); if (typeof p === 'string') return null; void R;
  let n = 0, l = 0; for (const m of p.moves as Move[]) if (m.to < m.v.now) { const c = D.cutBy(m.v, m.to, undefined, 3); n += c.ores.filter(x => x === item).length; for (const [k, v] of Object.entries(c.litres) as [Layer, number][]) if (YIELD[k] === item) l += v; } return { n: n + Math.floor(l / UNIT), level };
}
export function veinFor(D: Digging, ores: Ores | null, item: string, near: Vec3, not: GeoPos[], blocked: (d: Vec3, r: number) => boolean): Pick<Order, 'lat' | 'lon' | 'rot' | 'w' | 'h' | 'level'> | null {
  const T: WorldTerrain = D.T, R = T.R, old = not.map(p => toDir(p) as Vec3), E = unit(cross(Math.abs(near[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], near)), U = cross(near, E), bodies = ores?.near(near, VEIN_R).map(x => x.b).filter(b => b.d && [...b.sys.cap, ...b.sys.deep].some(x => x[0] === item) && b.top < D.limit.dig - 1.5).slice(0, 4) ?? [];
  const spots: { d: Vec3; deep: number }[][] = bodies.map(b => Array.from({ length: 12 }, (_, k) => { const a = k * 2.4 + b.seed, r = b.r * 0.75 * Math.sqrt((k + 0.3) / 12); return { d: unit(comb([b.d, 1], [E, Math.cos(a) * r / R], [U, Math.sin(a) * r / R])), deep: Math.min(D.limit.dig - 0.5, Math.max(DEEP, b.top + 2.5)) }; })); // 土・砂・粘土・石は、鉱脈でない所でも取れる
  if (!bodies.length) spots.push(Array.from({ length: 22 }, (_, k) => { const a = k * 2.4 + 0.7, r = 20 + k * 3.2; return { d: unit(comb([near, 1], [E, Math.cos(a) * r / R], [U, Math.sin(a) * r / R])), deep: DEEP }; }));
  for (const l of spots) { let best: { d: Vec3; level: number } | null = null, top = 0; for (const s of l) { if (old.some(o => gap(o, s.d, R) < PIT * 2 + 3) || blocked(s.d, PIT + 2)) continue; const y = yieldAt(D, item, s.d, s.deep, R); if (y && y.n > top) { top = y.n; best = { d: s.d, level: y.level }; if (top >= 12) break; } } if (best) { const g = toGeo(best.d); return { lat: g.lat, lon: g.lon, rot: Math.round(hash(Math.round(g.lat * 1e5), Math.round(g.lon * 1e5), 3) * 0), w: PIT, h: PIT, level: best.level }; } } return null;
}
