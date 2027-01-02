// 水路・貯水・灌漑：掘った所の水を動かし、保存し、畑をしめらせ、水路の計画を立てる
import type { Vec3 } from '@et/sim/cubesphere';
import { groundRadius } from '../terrain/node';
import { Pools } from '../terrain/pools';
import type { WorldTerrain } from '../terrain/terrain';
import type { Edits } from '../terrain/edit';
import { comb, unit } from '../terrain/vec';
import { toDir } from '../world/geo';
import type { WorldStore } from '../world/store';
import type { Camp } from './camp';
import { WHY, frameAt, type Digging, type Frame3, type Plan } from './dig';
import { PoolView } from './pool-view';
import { seep } from './soil';
import { fishAt, roomFor } from './fish';
import { waterAt, zoneOf } from './fish-view';
import type { Bank } from './orders';
import { pumpedAt } from './machines';

/** 仲間が釣りをする水辺を探す広さ [m] */ export const FISH_R = 45;
/** 水路の長さの限り [m] */ export const LONG = 60;
export interface Route { F: Frame3; w: number; h: number; start: number; plan: Plan; /** 水面から、着く所の地面までの高さ [m] */ rise: number }
export interface WaterHost { T: WorldTerrain; E: Edits; D: Digging; store: WorldStore; camp: Camp; now(): number; tempC(): number; raining(): boolean; /** その場所の気温と高さ */ climate(d: Vec3): { tempC: number; height: number }; /** 人工河川からしみてくる水 0〜1 */ river?(d: Vec3): number; oops(e: unknown): void }
const near = (T: WorldTerrain, a: Vec3, b: Vec3) => Math.hypot(...comb([a, 1], [b, -1])) * T.R;

export class Waterworks {
  readonly P: Pools; readonly view: PoolView; private at = 0; private save = 0; private look = 0; private seenAt: number; /** 近くの、流れている所と落ちている所。音に使う */ heard: { flow: { at: Vec3; power: number }[]; fall: { at: Vec3; power: number }[]; still: Vec3[] } = { flow: [], fall: [], still: [] }; private rev = -1;
  constructor(private h: WaterHost) {
    this.P = h.T.pools = new Pools(h.T, h.E, (f, i, j) => h.D.base(f, i, j)); const l = [...h.store.land.values()].filter(x => x.wet?.length); this.seenAt = h.now(); if (l.length) this.P.load(l.map(x => ({ key: x.id.slice(3), wet: x.wet! })), Math.max(0, h.now() - Math.max(...l.map(x => x.wetAt ?? 0))) / 1000); this.view = new PoolView(h.T, this.P);
  }
  /** 地面が変わった */
  changed(me: Vec3, l: [number, number, number][]) { this.spots.clear(); this.P.around(me); this.P.touch(l); }
  tick(dt: number, me: Vec3) {
    this.P.around(me); this.P.tick(dt); this.at += dt; this.save += dt; this.look += dt;
    if (this.at > 4) { this.at = 0; const t = this.h.now(), min = Math.max(0, t - this.seenAt) / 1000; this.seenAt = t; this.P.weather(min, this.h.tempC(), this.h.raining() ? min * 0.17 : 0); }
    if (this.look > 2) { this.look = 0; for (const o of this.h.camp.houses) if (o.kind === 'farm') { const d = toDir(o) as Vec3; if (near(this.h.T, d, me) < 55) o.wet = pumpedAt(this.h.camp.houses, o, this.h.T.R) ? 1 : Math.round(this.moisture(d) * 100) / 100; } if (this.rev !== this.P.rev) { this.rev = this.P.rev; this.listen(); } }
    if (this.save > 20 && this.P.dirty) { this.save = 0; void this.keep(); }
  }
  /** 水を保存する。地面の記録に付けるので、控えにも入る */
  keep() { return this.h.store.soak(this.P.take(), this.h.now()).catch(this.h.oops); }
  /** 畑などに、水路や川からしみてくる水 0〜1 */
  moisture(d: Vec3): number {
    const T = this.h.T, g = groundRadius(T, d); if (g.water !== null && g.water - g.r > 0.03) return 1; const h = g.r - T.R; let v = 0; const q = this.h.river?.(d) ?? 0; if (q) v = q; const p = this.P.nearest(d, 9); if (p) v = Math.max(v, seep(p.m, h - p.level)); const s = T.sample(d); if (s.bank < 9) { const to = T.streams?.piece(d), lv = to ? to.zb : null; v = Math.max(v, seep(Math.max(0, s.bank), lv === null ? 1 : Math.max(0, h - lv))); } return v;
  }
  private listen() {
    const bin = new Map<string, { at: Vec3; power: number; fall: number }>(), R = this.h.T.R, still: Vec3[] = []; let n = 0; this.P.each(c => { const k = c.d.map(x => Math.round(x * R / 3)).join(), at = comb([c.d, R + c.level]), p = Math.min(1, c.speed * Math.min(1, c.depth * 2.2)); const o = bin.get(k); if (!o || p > o.power || c.drop > o.fall) bin.set(k, { at, power: Math.max(p, o?.power ?? 0), fall: Math.max(c.drop, o?.fall ?? 0) }); if (c.depth > 0.4 && c.speed < 0.1 && n++ % 90 === 0) still.push(at); });
    const l = [...bin.values()]; this.heard = { flow: l.filter(o => o.power > 0.06).sort((a, b) => b.power - a.power).slice(0, 14).map(o => ({ at: o.at, power: 0.12 + o.power * 0.75 })), fall: l.filter(o => o.fall > 0.3 && o.power > 0.05).sort((a, b) => b.fall - a.fall).slice(0, 5).map(o => ({ at: o.at, power: Math.min(0.8, o.fall * 0.3 * (0.4 + o.power)) })), still: still.slice(0, 6) };
  }
  /** end まで水を引く水路。いちばん掘る量の少ない水のもとを選ぶ */
  route(end: Vec3, w = 0.6): Route | string {
    const { T, D } = this.h, R = T.R, l: { d: Vec3; level: number }[] = [], ground = groundRadius(T, end).r - R; if (T.sample(end).kind !== 'land') return '水の中です。水を引きたい、陸の場所を選んでください';
    for (const p of T.streams?.within(end, LONG + 10).pieces ?? []) if (!p.fall && p.depth > 0.3) for (let k = 0; k <= 4; k++) { const t = 0.1 + k * 0.2, d = unit(comb([p.a, 1 - t], [p.b, t])); if (near(T, d, end) < LONG + 6) l.push({ d, level: p.za + (p.zb - p.za) * t }); }
    const n = comb([[0.3, 1, 0.2], 1]), e = unit([n[1] * end[2] - n[2] * end[1], n[2] * end[0] - n[0] * end[2], n[0] * end[1] - n[1] * end[0]]), q: Vec3 = [e[1] * end[2] - e[2] * end[1], e[2] * end[0] - e[0] * end[2], e[0] * end[1] - e[1] * end[0]]; if (T.sample(end).bank < LONG + 8) for (let r = 3; r <= LONG; r += 3) for (let k = 0; k < 24; k++) { const a = k * Math.PI / 12, d = unit(comb([end, 1], [e, Math.cos(a) * r / R], [q, Math.sin(a) * r / R])), s = T.sample(d); if (s.water !== null && s.kind !== 'sea' && !(s.small && s.kind === 'river')) l.push({ d, level: s.water }); }
    let m = 0; this.P.each(c => { if (c.depth > 0.35 && m++ % 5 === 0 && near(T, c.d, end) < LONG && near(T, c.d, end) > 2.5) l.push({ d: c.d, level: c.level }); }); if (!l.length) return `${LONG} m 以内に、川や池がありません。水に近い所で試してください`;
    const cost = (s: { d: Vec3; level: number }) => { const L = near(T, s.d, end), n = Math.max(3, Math.ceil(L / 3)); let v = 0, deep = 0, bed = s.level - 0.5; for (let k = 0; k <= n; k++) { const g = groundRadius(T, unit(comb([s.d, 1 - k / n], [end, k / n]))).r - R; bed = Math.min(bed - 0.01, g - 0.6); const c = Math.max(0.3, g - bed); deep = Math.max(deep, c); v += c * (0.8 + c) * L / n; } return { s, L, v, deep }; };
    const all = l.map(cost).filter(c => c.L > 2.5).sort((a, b) => a.v - b.v), ok = all.filter(c => c.deep < D.limit.dig - 0.3); if (!ok.length) return ground > Math.max(...l.map(x => x.level)) + 2 ? 'ここは、近くの水面より高すぎて、水が流れてきません。もっと低い所を選んでください' : `間の地面が高すぎます（${D.limit.dig} m より深く掘ることになります）。別の所を選んでください`;
    let why = ''; for (const c of ok.slice(0, 4)) { const L = c.L + 1.2, z = frameAt(end, comb([end, 1], [c.s.d, -1])).z, at = unit(comb([end, 1], [z, (0.6 - L / 2) / R])), F = frameAt(at, z), h = L / 2, start = Math.round((c.s.level - 0.5) * 100) / 100, plan = D.canal(F, w, h, start); if (typeof plan === 'string') { why = plan === 'none' ? 'もう、水路ができています' : WHY[plan]; continue; } return { F, w, h, start, plan, rise: ground - c.s.level }; } return why;
  }
  private spots = new Map<string, { t: number; l: Omit<Bank, 'left'>[] }>();
  /** 釣りのできる水辺。約60 m 四方ごとに1つ、近い順 */
  banks(at: Vec3): Bank[] {
    const { T, store, now } = this.h, R = T.R, key = at.map(x => Math.round(x * R / 4)).join(), min = now() / 1000; let c = this.spots.get(key); if (!c || Math.abs(min - c.t) > 240) {
      const l: Vec3[] = [], out = new Map<string, Omit<Bank, 'left'> & { m: number }>(); for (const p of T.streams?.within(at, FISH_R).pieces ?? []) if (!p.fall && p.depth > 0.5) l.push(unit(comb([p.a, 1], [p.b, 1]))); this.P.each((q, k) => { if (q.depth > 0.5 && k % 7 === 0) l.push(q.d); });
      if (T.sample(at).bank < FISH_R + 30 || T.sample(at).height < 12) { const n = Math.abs(at[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], e = unit([n[1] * at[2] - n[2] * at[1], n[2] * at[0] - n[0] * at[2], n[0] * at[1] - n[1] * at[0]]), q: Vec3 = [e[1] * at[2] - e[2] * at[1], e[2] * at[0] - e[0] * at[2], e[0] * at[1] - e[1] * at[0]]; for (let r = 4; r <= FISH_R; r += 5) for (let k = 0; k < 16; k++) { const a = k * Math.PI / 8; l.push(unit(comb([at, 1], [e, Math.cos(a) * r / R], [q, Math.sin(a) * r / R]))); } }
      for (const d of l) { const m = near(T, d, at); if (m > FISH_R) continue; const zone = zoneOf(T, d), old = out.get(zone); if (old && old.m <= m) continue; const w = waterAt(T, d); if (!w || w.depth < 0.42 || (T.sample(d).kind === 'land' && !this.P.roomAt(d))) continue; let stand: Vec3 | null = null; for (let k = 1; k <= 30 && !stand; k++) { const q = unit(comb([d, Math.max(0, 1 - k * 0.7 / Math.max(1, m))], [at, Math.min(1, k * 0.7 / Math.max(1, m))])); if (groundRadius(T, q).water === null) stand = q; if (k * 0.7 > m) break; } if (!stand) continue; out.set(zone, { stand, at: d, zone, water: w.water, m, fish: fishAt({ water: w.water, depth: w.depth, ...this.h.climate(d) }) }); }
      if (this.spots.size > 30) this.spots.clear(); this.spots.set(key, c = { t: min, l: [...out.values()].sort((a, b) => a.m - b.m).slice(0, 6) }); } return c.l.map(b => ({ ...b, left: roomFor(store.fish, b.zone, b.water, min) }));
  }
  dispose() { void this.keep(); this.view.dispose(); this.h.T.pools = null; }
}
