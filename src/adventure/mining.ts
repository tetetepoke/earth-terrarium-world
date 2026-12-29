// 仲間が掘る所をさがす（画面を使わない）。鉱脈の広がりと地層から、ほしい物が多く出る所を選ぶ。鉱石の出方そのものは変えない
import type { Vec3 } from '@et/sim/cubesphere';
import { dirToFace } from '@et/sim/cubesphere';
import { GRID } from '../terrain/edit';
import { groundRadius, latticeDir } from '../terrain/node';
import type { WorldTerrain } from '../terrain/terrain';
import type { Layer } from '../terrain/strata';
import { comb, cross, unit } from '../terrain/vec';
import { toDir, toGeo, type GeoPos } from '../world/geo';
import type { Ores } from '../world/ores';
import { YIELD } from './dig-tools';
import type { Digging } from './dig';
import type { Order } from './order-save';
/** 仲間がさがす広さ [m]、1つの穴の半分の幅と深さ [m] */ export const VEIN_R = 350, PIT = 2, DEEP = 3.5;
const gap = (a: Vec3, b: Vec3, R: number) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) * R;
/** 掘る前の、ざっとした見こみ。穴の計算（carve）を何か所もすると画面が止まるので、粗い点だけで、鉱脈と地層を調べる */
function guess(D: Digging, ores: Ores | null, item: string, at: Vec3, deep: number): number {
  const u = D.under(at); let n = 0, top = 0; for (const [k, b] of u.strata.layers) { if (YIELD[k as Layer] === item) n += Math.max(0, Math.min(deep, b) - top) * 40; top = Math.min(deep, b); } if (!ores || !u.bodies.length) return n;
  const p = dirToFace(...at), i0 = Math.floor((p.s + 1) / 2 * GRID), j0 = Math.floor((p.t + 1) / 2 * GRID); for (let a = -5; a <= 5; a += 2) for (let b = -5; b <= 5; b += 2) for (let q = 0; q < deep * 2; q++) if (ores.dig(u.bodies, latticeDir(p.f, i0 + a, j0 + b), i0 + a, j0 + b, (q + 0.5) / 2) === item) n++; return n;
}
export function veinFor(D: Digging, ores: Ores | null, item: string, near: Vec3, not: GeoPos[], blocked: (d: Vec3, r: number) => boolean): Pick<Order, 'lat' | 'lon' | 'rot' | 'w' | 'h' | 'level'> | null {
  const T: WorldTerrain = D.T, R = T.R, old = not.map(p => toDir(p) as Vec3), E = unit(cross(Math.abs(near[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], near)), U = cross(near, E), bodies = ores?.near(near, VEIN_R).map(x => x.b).filter(b => b.d && [...b.sys.cap, ...b.sys.deep].some(x => x[0] === item) && b.top < D.limit.dig - 1.5).slice(0, 4) ?? [];
  const spots: { d: Vec3; deep: number }[][] = bodies.map(b => Array.from({ length: 12 }, (_, k) => { const a = k * 2.4 + b.seed, r = b.r * 0.75 * Math.sqrt((k + 0.3) / 12); return { d: unit(comb([b.d, 1], [E, Math.cos(a) * r / R], [U, Math.sin(a) * r / R])), deep: Math.min(D.limit.dig - 0.5, Math.max(DEEP, b.top + 2.5)) }; })); // 土・砂・粘土・石は、鉱脈でない所でも取れる
  if (!bodies.length) spots.push(Array.from({ length: 22 }, (_, k) => { const a = k * 2.4 + 0.7, r = 20 + k * 3.2; return { d: unit(comb([near, 1], [E, Math.cos(a) * r / R], [U, Math.sin(a) * r / R])), deep: DEEP }; }));
  for (const l of spots) { let best: { d: Vec3; deep: number } | null = null, top = 0; for (const s of l) { if (old.some(o => gap(o, s.d, R) < PIT * 2 + 3) || T.sample(s.d).kind !== 'land' || blocked(s.d, PIT + 2)) continue; const n = guess(D, ores, item, s.d, s.deep); if (n > top) { top = n; best = s; } }
    if (best) { const g = toGeo(best.d); return { lat: g.lat, lon: g.lon, rot: 0, w: PIT, h: PIT, level: Math.round((groundRadius(T, best.d).r - R - best.deep) * 100) / 100 }; } } return null;
}
