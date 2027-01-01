// 仲間が、村の中で建てる所を探す（画面を使わない）。遊ぶ人が建てるときと同じ決まり：水の上・急な坂・木や岩のそば・ほかの物の上には建てられない
import type { Vec3 } from '@et/sim/cubesphere';
import { VILLAGE_R } from '@et/game/village';
import type { WorldTerrain } from '../terrain/terrain';
import { groundRadius } from '../terrain/node';
import { comb, cross, dot, flat, unit } from '../terrain/vec';
import { toDir, toGeo, type GeoPos } from '../world/geo';
import { HOUSES, type Camp, type HouseKind } from './camp';
import type { Nature } from './nature';
import type { Wild } from './wild';
import { tooClose, type Yard } from './yard';

export interface Site { d: Vec3; at: GeoPos; rot: number }
/** 正面を、face の反対（建てる人の側）に向けたときの角度 */
export function facing(at: Vec3, face: Vec3) { const north = flat(Math.abs(at[1]) < 0.9999 ? [0, 1, 0] : [0, 0, -1], at), back = flat(comb([face, -1]), at); return Math.atan2(dot(back, cross(north, at)), dot(back, north)) * 180 / Math.PI; }
/** 候補：村の中心から、輪をえがいて外へ。となりとの間 [m] */
const FIRST = 6, RING = 3.8;
export class Siting {
  /** 候補ごとの、地面と木の調べの結果。地面を変えたときと、1日ごとに調べ直す */ private memo = new Map<string, string | null>(); private key = ''; private at = 0; private spots: { d: Vec3; face: Vec3 }[] = [];
  /** だれかが建てに向かっている所 */ private held: { d: Vec3; who: string; until: number }[] = [];
  constructor(private h: { T: WorldTerrain; camp: Camp; yard: Yard; wild: Wild; nature: Nature; center(): Vec3 | null }) {}
  private gap(a: Vec3, b: Vec3) { return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) * this.h.T.R; }
  /** 地面：水と坂と、木や岩 */
  private land(kind: HouseKind, at: Vec3, face: Vec3, crowd?: () => boolean): string | null {
    const { T, wild, nature } = this.h, h = HOUSES[kind], R = T.R, side = cross(face, at), g = groundRadius(T, at); if (g.water !== null) return '水の上には建てられません';
    const rim = [0, 1, 2, 3, 4, 5, 6, 7].map(k => { const a = k * Math.PI / 4, q = groundRadius(T, unit(comb([at, 1], [face, Math.cos(a) * h.d / 2 / R], [side, Math.sin(a) * h.w / 2 / R]))); return { r: q.r, wet: q.water !== null }; }), hs = rim.map(x => x.r);
    return rim.some(x => x.wet) ? '水の上には建てられません' : Math.max(...hs) - Math.min(...hs) > h.maxRise + 0.3 ? '坂が急です。掘り棒かシャベルを持って「⛰️ 整地」で平らにすると、建てられます' : (crowd ? crowd() : wild.crowded(wild.around(this.h.center() ?? at, VILLAGE_R + 45), at, Math.max(h.w, h.d) / 2, i => nature.felled(i))) ? '木や岩が近すぎます。開けた所で建ててください' : null;
  }
  private close(kind: HouseKind, at: Vec3) { const { T, camp, yard } = this.h; return tooClose(kind, at, camp.houses, camp.fires.map(f => toDir(f) as Vec3), yard, T.R) ? 'ほかの物に近すぎます' : null; }
  /** そこに建てられない理由。建てられるなら null。crowd：木や岩の調べ方 */
  problem(kind: HouseKind, at: Vec3, face: Vec3, crowd?: () => boolean): string | null { return this.land(kind, at, face, crowd) ?? this.close(kind, at); }
  /** who が建てに向かう間、ほかの人が同じ所を選ばないようにする */
  hold(d: Vec3, who: string, min = 150) { const now = this.h.camp.now(); this.held = this.held.filter(x => x.who !== who && x.until > now); this.held.push({ d, who, until: now + min * 1000 }); }
  /** 村の中で、建てられる所。畑は家の外がわから探す */
  find(kind: HouseKind, ok: (d: Vec3) => boolean, who = ''): Site | null {
    const c = this.h.center(); if (!c) return null; const R = this.h.T.R, now = this.h.camp.now(), key = `${toGeo(c).lat.toFixed(6)}/${toGeo(c).lon.toFixed(6)}/${this.h.T.edit?.size ?? 0}`;
    if (key !== this.key || Math.abs(now - this.at) > 1440e3) { this.key = key; this.at = now; this.memo.clear(); this.spots = []; const n = flat([0.3, 1, 0.2], c), e = cross(n, c); for (let r = FIRST; r <= VILLAGE_R - 4; r += RING) { const k = Math.floor(2 * Math.PI * r / RING); for (let a = 0; a < k; a++) { const an = a / k * Math.PI * 2 + r * 0.37, out = comb([n, Math.cos(an)], [e, Math.sin(an)]), d = unit(comb([c, 1], [out, r / R])); this.spots.push({ d, face: flat(out, d) }); } } }
    const held = this.held.filter(x => x.who !== who && x.until > now), l = this.spots, from = kind === 'farm' ? l.findIndex(s => this.gap(s.d, c) > 13) : 0;
    for (let i = 0; i < l.length; i++) { const k = (i + from) % l.length, { d, face } = l[k]; if (!ok(d) || held.some(x => this.gap(x.d, d) < 3.6) || this.close(kind, d)) continue; const id = `${kind}/${k}`; let bad = this.memo.get(id); if (bad === undefined) this.memo.set(id, bad = this.land(kind, d, face)); if (!bad) return { d, at: toGeo(d), rot: facing(d, face) }; } return null;
  }
}
