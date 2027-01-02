// 遠くを探す（画面を使わない）。歩いて、目で見た鉱脈だけを、村の地図にのせる。見ていない鉱脈を、住民が知っていることは無い
import type { Vec3 } from '@et/sim/cubesphere';
import type { WorldTerrain } from '../terrain/terrain';
import { comb, cross, unit } from '../terrain/vec';
import { toDir, toGeo } from '../world/geo';
import type { Ores } from '../world/ores';
import type { GeoPos } from '../world/geo';
import { MATTER } from '../world/matter';
import type { Digging } from './dig';
import { VEIN_R, veinFor } from './mining';
import type { Lead } from './scout-save';
/** 道から見える広さ [m]、方角の数、選べる遠さ [m] */ export const SIGHT = 150, WAYS_OUT = 8, REACHES = [1000, 3000, 6000];
const SIDES = ['北', '北東', '東', '南東', '南', '南西', '西', '北西'];
const axes = (c: Vec3) => { const e = unit(cross([0, 1, 0], c)); return { e, n: cross(c, e) }; }, gap = (a: Vec3, b: Vec3, R: number) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) * R;
/** c から見た方角の名前 */ export function sideOf(c: Vec3, d: Vec3) { const { e, n } = axes(c), v = comb([d, 1], [c, -1]), a = Math.atan2(v[0] * e[0] + v[1] * e[1] + v[2] * e[2], v[0] * n[0] + v[1] * n[1] + v[2] * n[2]); return SIDES[(Math.round(a / (Math.PI / 4)) + 8) % 8]; }
/** leg 番めの道すじ：行きと帰りで、方角を少しずらす。海や湖に当たったら、そこで折り返す */
export function legOf(T: WorldTerrain, c: Vec3, leg: number, reach: number): Vec3[] {
  const { e, n } = axes(c), at = (a: number, r: number) => unit(comb([c, 1], [n, Math.cos(a) * r / T.R], [e, Math.sin(a) * r / T.R])), dry = (a: number, most: number) => { let r = 0; for (let q = 100; q <= most; q += 100) { if (T.sample(at(a, q), 60).kind !== 'land') break; r = q; } return r; }, a = leg * Math.PI / 4, b = a + Math.PI / 8, p = dry(a, reach), q = Math.min(p + 200, dry(b, reach));
  return [p >= 200 ? at(a, p) : null, q >= 200 ? at(b, q) : null].filter((v): v is Vec3 => !!v);
}
/** 道すじを歩いて、見つかる鉱脈。地面に顔を出している物だけ */
export function seen(ores: Ores | null, R: number, c: Vec3, way: Vec3[], now: number, who: string): Lead[] {
  if (!ores) return []; const out = new Map<string, Lead>(); let a = c; for (const b of [...way, c]) { const n = Math.max(1, Math.ceil(gap(a, b, R) / 200)); for (let k = 0; k <= n; k++) { const p = unit(comb([a, 1 - k / n], [b, k / n])); for (const { b: o } of ores.near(p, SIGHT)) if (o.top <= 0.6 && !out.has(o.id)) { const g = toGeo(o.d); out.set(o.id, { id: o.id, item: [...o.sys.cap].sort((x, y) => y[1] - x[1])[0][0], more: o.sys.cap.map(x => x[0]).slice(0, 4), lat: +g.lat.toFixed(6), lon: +g.lon.toFixed(6), at: now, who }); } } a = b; } return [...out.values()];
}
/** ほしい物が出る、知っている鉱脈。近い順 */
export const leadsFor = (l: Lead[], item: string, c: Vec3, R: number) => l.filter(x => !x.out && (x.item === item || x.more?.includes(item))).map(x => ({ x, m: gap(toDir(x) as Vec3, c, R) })).sort((a, b) => a.m - b.m);
/** 掘る所。近くに無ければ、村が知っている遠くの鉱脈（9 km まで）へ */
export function veinAt(D: Digging, ores: Ores | null, leads: Lead[], i: string, d: Vec3, not: GeoPos[], blocked: (d: Vec3, r: number) => boolean) {
  const R = D.T.R, v = veinFor(D, ores, i, d, not, blocked), has = (b: { sys: { cap: [string, number][]; deep: [string, number][] } }) => [...b.sys.cap, ...b.sys.deep].some(c => c[0] === i); if (MATTER[i]?.kind !== 'ore' || ores?.near(d, VEIN_R).some(x => has(x.b as never))) return v;
  for (const { x, m } of leadsFor(leads, i, d, R)) { if (m < 50 || m > 9000) continue; const o = veinFor(D, ores, i, toDir(x) as Vec3, not, blocked); if (o) return o; } return v;
}
