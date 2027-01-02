// 【試作・ゲームには入れていない】遠くの集落を、1日1回の簡単な計算で進める。人口・食べ物・技術・産物・交易。docs/WORLD_SETTLEMENTS.md の数字のもと
import { RULES, Settlement, type Land, type Rules } from './settlement-model';
import { mulberry } from '@et/game/rng';
export interface Spec { id: number; land: Land; pop: number; /** その土地の産物 */ goods: string[]; /** はじめから知っていること */ arts: string[]; x: number; y: number }
/** 新しいことを思いつく割合（1人・1日あたり）と、近くの村から伝わる割合（1日あたり）。仮の値 */
const IDEA = 0.00004, SPREAD = 0.004, TRADE_DAYS = 6, MAX_STOCK = 200;
const seed = (id: number, day: number) => (id * 73856093 ^ day * 19349663) >>> 0;
export class World {
  day = 0; readonly v: { s: Spec; S: Settlement; arts: Set<string>; stock: Record<string, number>; near: number[]; log: [number, string][] }[]; private r: () => number = () => 0;
  constructor(specs: Spec[], readonly ARTS: string[], R: Rules = RULES, links = 4) { const rnd = () => this.r(); this.v = specs.map(s => { this.r = mulberry(seed(s.id, 0)); return { s, S: new Settlement(s.land, { ...R }, s.pop, rnd), arts: new Set(s.arts), stock: Object.fromEntries(s.goods.map(g => [g, 10])), near: [], log: [] }; }); this.v.forEach((a, i) => { a.near = this.v.map((b, j) => ({ j, m: Math.hypot(a.s.x - b.s.x, a.s.y - b.s.y) })).filter(x => x.j !== i).sort((p, q) => p.m - q.m || p.j - q.j).slice(0, links).map(x => x.j); }); }
  /** 何日分でも、まとめて進める。1日ずつでも、まとめてでも、同じ結果になる */
  advance(days: number) { for (let k = 0; k < days; k++) { this.day++; for (const a of this.v) { this.r = mulberry(seed(a.s.id, this.day)); a.S.step(); const pop = a.S.pop; for (const g of a.s.goods) a.stock[g] = Math.min(MAX_STOCK, (a.stock[g] ?? 0) + pop * 0.02); if (this.r() < 1 - Math.exp(-pop * IDEA)) this.learn(a, this.ARTS[Math.floor(this.r() * this.ARTS.length)]); }
    if (this.day % TRADE_DAYS === 0) for (let i = 0; i < this.v.length; i++) { const a = this.v[i]; this.r = mulberry(seed(a.s.id + 9999991, this.day)); for (const j of a.near) { if (j < i && this.v[j].near.includes(i)) continue; const b = this.v[j], p = Object.keys(a.stock).filter(g => a.stock[g] > 20 && (b.stock[g] ?? 0) < 5)[0], q = Object.keys(b.stock).filter(g => b.stock[g] > 20 && (a.stock[g] ?? 0) < 5)[0]; if (p && q) { const n = 5; a.stock[p] -= n; b.stock[p] = (b.stock[p] ?? 0) + n; b.stock[q] -= n; a.stock[q] = (a.stock[q] ?? 0) + n; } for (const [from, to] of [[a, b], [b, a]] as const) for (const t of from.arts) if (!to.arts.has(t) && this.r() < SPREAD * TRADE_DAYS) this.learn(to, t); } } } }
  private learn(a: World['v'][number], t: string) { if (a.arts.has(t)) return; a.arts.add(t); a.log.push([this.day, t]); if (a.log.length > 60) a.log.shift(); }
  /** 保存する形。人は年齢5歳ごとの人数にまとめる */
  save() { return this.v.map(a => [a.s.id, this.day, Array.from({ length: 21 }, (_, k) => a.S.age.slice(k * 5, k * 5 + 5).reduce((x, y) => x + y[0] + y[1], 0)), Math.round(a.S.stock), a.S.farms, Math.round(a.S.beds), [...a.arts], Object.fromEntries(Object.entries(a.stock).map(([k, n]) => [k, Math.round(n * 10) / 10])), a.log]); }
}
