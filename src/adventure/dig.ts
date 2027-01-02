// 地面を変える計算：掘る・埋める・整地する。どの点を、何 mm、何の層を通って変えるかを決めるだけで、画面にも保存にも触らない。
// 仲間に頼む作業や、池・水路・段々畑も、同じ Plan を作れば動く
import { dirToFace, type Vec3 } from '@et/sim/cubesphere';
import type { EarthGeo } from '../earth/geo-data';
import { findsAt } from '../world/minerals';
import { CHUNK, DEEP, GRID, MAX_CHUNKS, TALL, chunkOf, type Edits, type Patch } from '../terrain/edit';
import { MAX_LEVEL, SEG, hash, latticeDir, nodeSize, type Climate } from '../terrain/node';
import { HARD, strataAt, type Layer, type Strata } from '../terrain/strata';
import type { WorldTerrain } from '../terrain/terrain';
import { comb, cross, unit } from '../terrain/vec';
import type { Body } from '../world/ores';
import { yieldOf } from './invent';
import { biteOf, DIGGERS, FILLERS, ORES, UNIT, YIELD, bestDigger, fillable, gain, spend, type Pile } from './dig-tools';

/** となりの点（約60 cm）との、高さの差の限り [mm]。これより急だと、くずれる */ export const STEEP = 1500;
/** 掘れる深さと、盛れる高さ [m]。元の地面から */ export const MAX_DIG = 8, MAX_PILE = 6;
/** 水路の深さ [m] */ export const CANAL_DEPTH = 0.6;
/** 文明の段階ごとの限り。進んだ道具ができたら、Digging の limit を入れ替える。保存の形は ±20 m まで入る */
export const LIMITS = { stone: { dig: MAX_DIG, pile: MAX_PILE }, bronze: { dig: 13, pile: 10 }, iron: { dig: 20, pile: 20 } } as const;
/** 整地した所のまわりの坂（1 m で 1 m） */ const BANK = 1, SKIRT = 6;
/** 四角のふちまで平らにするために、外側へ余分にならす幅 [m]（点どうしの間かく分） */ export const PAD = 0.9;
export interface Vert { f: number; i: number; j: number; d: Vec3; /** 中心から見た位置 [m] */ x: number; z: number; /** 元の高さ [m] */ base: number; /** 今と、いちばん深く掘ったときの差 [mm] */ now: number; low: number; dry: boolean }
export interface Move { v: Vert; to: number }
export interface Cut { /** 層ごとの量 [L] */ litres: Partial<Record<Layer, number>>; ores: string[]; /** かたくて、くだけてしまった鉱石の数 */ lost?: number }
/** 1つの仕事。moves を順に行えば終わる */
export interface Plan { moves: Move[]; /** 掘る量・盛る量 [m³] */ cut: number; fill: number; litres: Partial<Record<Layer, number>>; /** いちばん固い層 */ power: number; /** できあがりの高さ [m]（地球の半径から） */ level?: number; verts: Vert[] }
export type Trouble = 'edge' | 'water' | 'full' | 'steep' | 'deep' | 'high' | 'none';
export const WHY: Record<Trouble, string> = { edge: 'ここは、地図のつなぎ目に近いので変えられません', water: '川・湖・海の中や、海の高さより低い所は変えられません', full: 'これ以上、広い土地は変えられません', steep: 'まわりの坂が急すぎます。高さを変えるか、広い所で行ってください', deep: `元の地面から ${MAX_DIG} m より深くは掘れません`, high: `元の地面から ${MAX_PILE} m より高くは盛れません`, none: 'もう平らです' };
export interface Frame3 { at: Vec3; x: Vec3; z: Vec3 }
/** at に立って look を向いたときの、右（x）と奥（z） */
export const frameAt = (at: Vec3, look: Vec3): Frame3 => { const z = unit(comb([look, 1], [at, -(look[0] * at[0] + look[1] * at[1] + look[2] * at[2])])); return { at, z, x: cross(z, at) }; };

export class Digging {
  private lat = new Map<string, { h: number; dry: boolean; near: boolean }>(); private finds = new Map<number, string[]>();
  limit: { dig: number; pile: number } = LIMITS.stone; get ores() { return this.geo?.ores ?? null; }
  constructor(readonly T: WorldTerrain, readonly E: Edits, private cl: Climate, private geo: EarthGeo | null) {}
  /** 元の地面の格子の点。同じ所を何度も調べるので覚えておく */
  private corner(f: number, a: number, b: number) { const k = `${f}/${a}/${b}`; let o = this.lat.get(k); if (!o) { if (this.lat.size > 40000) this.lat.clear(); const s = this.T.sample(latticeDir(f, a * 4, b * 4), nodeSize(this.T.R, MAX_LEVEL) / SEG); this.lat.set(k, o = { h: s.height, dry: s.kind === 'land' && s.height > 1, near: s.kind !== 'land' || s.bank < 6 }); } return o; }
  /** 描いている元の地面と、ぴったり同じ高さ。near：自然の水ぎわに近いか */
  base(f: number, i: number, j: number) { const a = i >> 2, b = j >> 2, u = (i & 3) / 4, v = (j & 3) / 4, A = this.corner(f, a, b); if (!u && !v) return A; const D = this.corner(f, a + 1, b + 1), B = u >= v ? this.corner(f, a + 1, b) : this.corner(f, a, b + 1); return { near: A.near || B.near || D.near, h: u >= v ? A.h + (B.h - A.h) * u + (D.h - B.h) * v : A.h + (D.h - B.h) * u + (B.h - A.h) * v, dry: A.dry || B.dry || D.dry }; }
  /** 水の中は変えられない。水ぎわは、すぐそばまで掘れる */
  private isDry(d: Vec3, g: { dry: boolean; near: boolean }) { if (!g.near) return g.dry; const s = this.T.sample(d, nodeSize(this.T.R, MAX_LEVEL) / SEG); return s.kind === 'land' && s.height > 1; }
  private vert(f: number, i: number, j: number, F: Frame3, w = Infinity, h = Infinity): Vert | null { const d = latticeDir(f, i, j), q = comb([d, 1], [F.at, -1]), R = this.T.R, dot = (a: Vec3) => (q[0] * a[0] + q[1] * a[1] + q[2] * a[2]) * R, x = dot(F.x), z = dot(F.z); if (Math.abs(x) > w || Math.abs(z) > h) return null; const g = this.base(f, i, j); return { f, i, j, d, x, z, base: g.h, dry: this.isDry(d, g), now: this.E.now(f, i, j), low: this.E.low(f, i, j) }; }
  /** 四角の中の点（半分の幅 w・半分の奥行き h [m]）。面のつなぎ目に近ければ null */
  verts(F: Frame3, w: number, h: number): Vert[] | null {
    const p = dirToFace(...F.at), ci = Math.round((p.s + 1) / 2 * GRID), cj = Math.round((p.t + 1) / 2 * GRID), R = this.T.R, r = Math.hypot(w, h) + 0.5, far = (a: Vec3, b: Vec3) => Math.hypot(...comb([a, 1], [b, -1])) * R;
    if (Math.min(ci, cj) < 200 || Math.max(ci, cj) > GRID - 200) return null; const o = latticeDir(p.f, ci, cj), ni = Math.ceil(r * 1.25 / far(o, latticeDir(p.f, ci + 1, cj))) + 1, nj = Math.ceil(r * 1.25 / far(o, latticeDir(p.f, ci, cj + 1))) + 1, l: Vert[] = [];
    for (let j = cj - nj; j <= cj + nj; j++) for (let i = ci - ni; i <= ci + ni; i++) { const v = this.vert(p.f, i, j, F, w, h); if (v) l.push(v); } return l;
  }
  /** 足もとの地面の下：層と深さ、出るかもしれない鉱物（図鑑の番号） */
  under(d: Vec3): { strata: Strata; ores: string[]; bodies: Body[] } { const p = dirToFace(...d), v = { f: p.f, i: Math.floor((p.s + 1) / 2 * GRID), j: Math.floor((p.t + 1) / 2 * GRID), d } as Vert; return { strata: this.strata(v), ores: this.minerals(v).map(m => m.split(':')[0]), bodies: this.bodies(v).filter(b => Math.hypot(b.d[0] - d[0], b.d[1] - d[1], b.d[2] - d[2]) * this.T.R < b.r) }; }
  /** 点1つが受け持つ広さ [m²]。まとまりごとに決まった値を使うので、掘った量と埋めた量がずれない */
  area(v: Vert) { const i = (v.i >> 6 << 6) + 32, j = (v.j >> 6 << 6) + 32, o = latticeDir(v.f, i, j), a = comb([latticeDir(v.f, i + 1, j), 1], [o, -1]), b = comb([latticeDir(v.f, i, j + 1), 1], [o, -1]); return Math.hypot(...cross(a, b)) * this.T.R ** 2; }
  private strata(v: Vert): Strata { const M = 2 ** MAX_LEVEL - 1; return strataAt(this.T, this.cl, v.f, Math.min(M, v.i >> 6), Math.min(M, v.j >> 6)); }
  /** その土地で出るかもしれない鉱物（図鑑の番号）と、出やすさ */
  private minerals(v: Vert): string[] { if (!this.geo) return []; const w = this.T.riverDir(v.d), c = this.T.grid.cellAt(w[0], w[1], w[2]); let o = this.finds.get(c); if (!o) this.finds.set(c, o = findsAt(this.geo, c).filter(x => x.how !== 'deep' && ORES[x.id]).map(x => `${x.id}:${x.how}`)); return o; }
  /** 1つの点を to [mm] まで下げたときに取れる物。あとから入れた土は、土にもどるだけ */
  cutBy(v: Vert, to: number, out: Cut = { litres: {}, ores: [] }, bite = 9): Cut {
    const A = this.area(v), add = (k: Layer, mm: number) => { if (mm > 0) out.litres[k] = (out.litres[k] ?? 0) + mm * A; }, solid = Math.min(v.now, v.low); add('soil', v.now - Math.max(to, solid)); if (to >= solid) return out;
    const s = this.strata(v); let top = 0; for (const [k, b] of s.layers) { const a0 = Math.max(top * 1000, -solid), b0 = Math.min(b * 1000, -to); if (b0 > a0) { add(k, b0 - a0); if (!(v.i & 1) && !(v.j & 1)) for (let n = Math.floor(a0 / 500); n < Math.floor(b0 / 500); n++) { const r = hash(v.i / 16, v.j / 16, n + v.f * 64); let p = 0; for (const m of this.minerals(v)) { const [id, how] = m.split(':'); if (!ORES[id].layers.includes(k)) continue; p += how === 'deposit' ? 0.2 : 0.06; if (r < p) { out.ores.push(ORES[id].item); break; } } if (r > 0.9 && k === 'rock' && s.rock === 4) out.ores.push('flint'); if (r > 0.72 && k === 'sand' && s.rock < 3) out.ores.push('iron_sand'); /* 砂鉄は岩からくずれ出る。鉱床の科学計算には無いので、岩の種類だけで決める（ゲームの決まり） */ } } top = b; } this.lode(v, solid, to, out, bite); return out;
  }
  private veins = new Map<string, Body[]>();
  /** 補完した鉱脈。約38 m 四方ごとに、とどく鉱脈を覚えておく */
  bodies(v: Pick<Vert, 'f' | 'i' | 'j'>): Body[] { const o = this.geo?.ores; if (!o) return []; const k = `${v.f}/${v.i >> 6}/${v.j >> 6}`; let l = this.veins.get(k); if (!l) { if (this.veins.size > 600) this.veins.clear(); this.veins.set(k, l = o.near(latticeDir(v.f, (v.i >> 6 << 6) + 32, (v.j >> 6 << 6) + 32), 34).map(x => x.b)); } return l; }
  /** 鉱脈を通った分の鉱石。bite：道具が鉱脈を割る力。足りないと、くだけて取れないことがある */
  private lode(v: Vert, solid: number, to: number, out: Cut, bite: number) {
    const l = this.bodies(v); if (!l.length) return; const o = this.geo!.ores!; for (let n = Math.floor(-solid / 500); n < Math.floor(-to / 500); n++) { const x = o.dig(l, v.d, v.i, v.j, (n + 0.5) / 2); if (!x) continue; const hard = l.find(b => b.sys.cap.some(q => q[0] === x) || b.sys.deep.some(q => q[0] === x))?.sys.hard ?? 2; if (hash(v.j + 3, v.i + 5, n + 91) < yieldOf(bite, hard)) out.ores.push(x); else out.lost = (out.lost ?? 0) + 1; }
  }
  /** 変える点から、仕事を作る */
  /** skip：水の中の点だけをよける。水ぎわまで掘れば、水が流れこむ */
  private plan(moves: Move[], verts: Vert[], skip = false): Plan | Trouble {
    moves = moves.filter(m => m.to !== m.v.now); if (skip) { const l = moves.filter(m => m.v.dry); if (moves.length && l.length < moves.length * 0.25) return 'water'; moves = l; } if (!moves.length) return 'none'; if (moves.some(m => !m.v.dry || m.v.base + m.to / 1000 < 0.5)) return 'water'; if (moves.some(m => m.to < -this.limit.dig * 1000 && m.to < m.v.now)) return 'deep'; if (moves.some(m => m.to > this.limit.pile * 1000 && m.to > m.v.now)) return 'high';
    if (this.E.size + new Set(moves.map(m => chunkOf(m.v.f, m.v.i, m.v.j)).filter(k => !this.E.has(k))).size > MAX_CHUNKS) return 'full';
    const o: Cut = { litres: {}, ores: [] }; let fill = 0; for (const m of moves) if (m.to < m.v.now) this.cutBy(m.v, m.to, o); else fill += (m.to - m.v.now) * this.area(m.v) / 1000;
    const L = Object.entries(o.litres) as [Layer, number][]; return { moves, verts, litres: o.litres, cut: L.reduce((a, [, n]) => a + n, 0) / 1000, fill, power: Math.max(0, ...L.map(([k, n]) => n > 1 ? HARD[k] : 0)) };
  }
  /** となりとの段が急になりすぎないように、変える高さをおさえる */
  private ease(moves: Move[]) {
    const key = (i: number, j: number) => `${i}/${j}`, m = new Map(moves.map(o => [key(o.v.i, o.v.j), o]));
    for (let n = 0; n < 3; n++) for (const o of moves) for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const i = o.v.i + a, j = o.v.j + b, q = m.get(key(i, j)), h = q ? q.v.base * 1000 + q.to : this.base(o.v.f, i, j).h * 1000 + this.E.now(o.v.f, i, j), me = o.v.base * 1000; if (o.to < o.v.now) o.to = Math.min(o.v.now, Math.max(o.to, Math.round(h - STEEP - me))); else o.to = Math.max(o.v.now, Math.min(o.to, Math.round(h + STEEP - me))); } return moves;
  }
  /** はけ：中は1、ふちはなめらかに0へ */
  private brush(v: Vert, half: number) { return Math.max(0, Math.min(1, (half + 0.35 - Math.max(Math.abs(v.x), Math.abs(v.z))) / 0.6)); }
  /** 1回掘る。固い層に当たったら、そこで止まる。hard：止めた層 */
  dig(F: Frame3, tool: string): { plan: Plan | Trouble; hard: Layer | null } {
    const t = DIGGERS[tool], half = t.width / 2, vs = this.verts(F, half + 0.4, half + 0.4); if (!vs) return { plan: 'edge', hard: null }; let hard: Layer | null = null;
    const moves = vs.map(v => { let to = v.now - Math.round(t.depth * 1000 * this.brush(v, half)); const s = this.strata(v), solid = Math.min(v.now, v.low); let top = 0; for (const [k, b] of s.layers) { if (HARD[k] > t.power) { const stop = Math.min(solid, -Math.floor(top * 1000)); if (to < stop) { hard = k; to = stop; } break; } top = b; } return { v, to }; });
    return { plan: this.plan(this.ease(moves), vs, true), hard };
  }
  /** 1回埋める・盛る。くぼんでいれば、元の地面の高さまで */
  pile(F: Frame3, tool: string): { plan: Plan | Trouble; hole: boolean } {
    const t = DIGGERS[tool], half = t.width / 2, vs = this.verts(F, half + 0.4, half + 0.4); if (!vs) return { plan: 'edge', hole: false }; const hole = vs.some(v => v.now < -40 && this.brush(v, half) > 0.5), rise = Math.max(150, t.depth * 800);
    return { plan: this.plan(this.ease(vs.map(v => { const k = this.brush(v, half); return { v, to: hole ? v.now < 0 ? Math.min(0, v.now + Math.round(rise * (k > 0 ? 1 : 0))) : v.now : v.now + Math.round(rise * k) }; })), vs, true), hole };
  }
  /** 四角い土地を平らにする。level が無ければ、掘った土で足りて、いちばん余りの少ない高さにする。w・h：半分の幅と奥行き */
  level(F: Frame3, w: number, h: number, level?: number): Plan | Trouble {
    const vs = this.verts(F, w + SKIRT, h + SKIRT); if (!vs) return 'edge'; const high = (v: Vert) => v.base + v.now / 1000, off = (v: Vert) => Math.hypot(Math.max(0, Math.abs(v.x) - w - PAD), Math.max(0, Math.abs(v.z) - h - PAD)), g = vs.map(v => ({ v, h: high(v), s: off(v) * BANK, a: this.area(v) }));
    const aim = (o: typeof g[number], H: number) => o.s === 0 ? H : Math.max(H - o.s, Math.min(H + o.s, o.h));
    if (level === undefined) { let a = Math.min(...g.filter(o => !o.s).map(o => o.h)), b = Math.max(...g.filter(o => !o.s).map(o => o.h)); const left = (H: number) => g.reduce((s, o) => s + (o.h - aim(o, H)) * o.a, 0); for (let k = 0; k < 30; k++) { const m = (a + b) / 2; if (left(m) > 0) a = m; else b = m; } level = Math.floor(a * 100) / 100; }
    if (g.some(o => o.s > SKIRT - 1.2 && Math.abs(aim(o, level!) - o.h) > 0.05)) return 'steep';
    const p = this.plan(g.map(o => ({ v: o.v, to: Math.abs(aim(o, level!) - o.h) < 0.0006 ? o.v.now : Math.round((aim(o, level!) - o.v.base) * 1000) })), vs); if (typeof p !== 'string') { p.level = level; p.moves.sort((a, b) => high(b.v) - high(a.v)); } return p;
  }
  /** 掘るだけ（底の高さ level まで）と、埋め戻すだけ（元の地面まで） */
  carve(F: Frame3, w: number, h: number, level: number): Plan | Trouble {
    const vs = this.verts(F, w + SKIRT + 2, h + SKIRT + 2); if (!vs) return 'edge'; const p = this.plan(vs.map(v => { const s = Math.hypot(Math.max(0, Math.abs(v.x) - w), Math.max(0, Math.abs(v.z) - h)) * BANK, high = v.base + v.now / 1000, to = Math.min(high, level + s); if (s > SKIRT + 1 && high - to > 0.05) return null; return { v, to: high - to < 0.0006 ? v.now : Math.round((to - v.base) * 1000) }; }).filter((m): m is Move => !!m), vs, true); if (typeof p !== 'string') p.level = level; return p;
  }
  /** 水路：F の手前のはし（水の中）から奥のはしへ、まっすぐ掘る。底は start [m] から始まり、必ず下る。元の地面が低くなれば、それに合わせて下る。元の高さだけから決まるので、途中で閉じても同じ形になる */
  canal(F: Frame3, w: number, h: number, start: number): Plan | Trouble {
    const step = 0.6, n = Math.ceil(h * 2 / step), R = this.T.R, floor: number[] = []; for (let k = 0; k <= n; k++) { const d = unit(comb([F.at, 1], [F.z, (k * step - h) / R])), p = dirToFace(...d), g = this.base(p.f, Math.round((p.s + 1) / 2 * GRID), Math.round((p.t + 1) / 2 * GRID)); floor.push(Math.min(k ? floor[k - 1] - 0.002 : start, g.near && !this.isDry(d, g) ? Infinity : g.h - CANAL_DEPTH)); }
    const vs = this.verts(F, w + 10, h); if (!vs) return 'edge'; const p = this.plan(vs.map(v => { if (!v.dry) return null; const u = Math.max(0, Math.min(n, (v.z + h) / step)), a = Math.floor(u), bed = floor[a] + ((floor[a + 1] ?? floor[a]) - floor[a]) * (u - a), off = Math.max(0, Math.abs(v.x) - w), high = v.base + v.now / 1000, to = Math.min(high, bed + off * 1.1); return high - to < 0.03 ? null : { v, to: Math.round((to - v.base) * 1000) }; }).filter((m): m is Move => !!m), vs);
    if (typeof p !== 'string') { p.level = start; p.moves.sort((a, b) => b.v.z - a.v.z); } return p; // 奥から掘るので、水は最後に入る
  }
  /** 人工河川の1区間：中心の枠 F の中で、決めた形より高い所を掘る。形は元の地面から決まるので、途中でやめても続きから掘れる */
  trench(F: Frame3, w: number, h: number, shape: (d: Vec3) => number | null): Plan | Trouble {
    const vs = this.verts(F, w, h); if (!vs) return 'edge'; return this.plan(vs.flatMap(v => { if (!v.dry) return []; const t = shape(v.d); if (t === null) return []; const high = v.base + v.now / 1000; return high - t < 0.03 ? [] : [{ v, to: Math.round((t - v.base) * 1000) }]; }), vs);
  }
  restore(F: Frame3, w: number, h: number): Plan | Trouble { const vs = this.verts(F, w, h); return vs ? this.plan(vs.map(v => ({ v, to: v.now < 0 ? 0 : v.now })), vs) : 'edge'; }
  /** 同じ点の、今の高さで作り直す */
  fresh(v: Vert): Vert { return { ...v, now: this.E.now(v.f, v.i, v.j), low: this.E.low(v.f, v.i, v.j) }; }
  /** かかる秒数。層ごとに、持っている中でいちばん速い道具を使う。掘れない層があれば null */
  time(p: Plan, bag: Record<string, number>): number | null {
    let s = 0; for (const [k, l] of Object.entries(p.litres) as [Layer, number][]) { if (l < 1) continue; const t = bestDigger(bag, HARD[k]); if (!t) return null; s += l / 1000 / DIGGERS[t].rate; } return s + p.fill / DIGGERS[bestDigger(bag, 0)!].rate;
  }
  /** 終わったあとの土の出入り：足りない量 [L] と、増える（減る）物 */
  balance(p: Plan, pile: Pile): { short: number; after: Pile } {
    const after: Pile = { items: { ...pile.items }, loose: { ...pile.loose } }; for (const [k, l] of Object.entries(p.litres) as [Layer, number][]) gain(after, YIELD[k], l); const need = p.fill * 1000, short = Math.max(0, need - fillable(after)); if (short <= 0.01) spend(after, need); return { short: short <= 0.01 ? 0 : short, after };
  }
  /** 変えたあとの、まとまりごとの中身 */
  patches(moves: Move[]): Patch[] {
    const m = new Map<string, Map<number, [number, number]>>(), old = new Map<string, Set<number>>();
    for (const { v, to } of moves) { const k = chunkOf(v.f, v.i, v.j); let c = m.get(k); if (!c) { m.set(k, c = new Map()); const g = this.E.patch(k), o = g.cells; old.set(k, new Set((g.heal ?? 0) >= 1 ? o.filter((_, q) => q % 3 === 0) : g.old)); for (let q = 0; q < o.length; q += 3) c.set(o[q], [o[q + 1], o[q + 2]]); } old.get(k)!.delete((v.j & 63) * CHUNK + (v.i & 63)); c.set((v.j & 63) * CHUNK + (v.i & 63), [Math.min(TALL, to), Math.max(-DEEP, Math.min(v.low, to))]); }
    return [...m].map(([key, c]) => ({ key, cells: [...c].sort((a, b) => a[0] - b[0]).flatMap(([q, [a, b]]) => [q, a, b]), ...(old.get(key)!.size && { old: [...old.get(key)!] }) }));
  }
}

/** 時間のかかる仕事。少しずつ進め、進んだ分だけ、土の出入りと地面を変える。途中でやめても、そこまでの分が残る */
export class Job {
  private cuts: Move[]; private fills: Move[]; readonly total: number; done = 0; stop = '';
  constructor(private D: Digging, readonly plan: Plan) { this.cuts = plan.moves.filter(m => m.to < m.v.now); this.fills = plan.moves.filter(m => m.to > m.v.now).reverse(); this.total = plan.moves.length; }
  get over() { return !!this.stop || !(this.cuts.length + this.fills.length); }
  /** sec 秒ぶん進める。変える点と、道具を使った量 [m³] を返す。pile は、その場で書きかえる */
  step(sec: number, pile: Pile): { moves: Move[]; used: Record<string, number>; ores: string[] } {
    const moves: Move[] = [], used: Record<string, number> = {}, ores: string[] = [];
    while (sec > 0 && !this.over) {
      const f = this.fills[0], need = f ? (f.to - f.v.now) * this.D.area(f.v) : Infinity;
      if (f && fillable(pile) + 0.01 >= need) { spend(pile, need); sec -= need / 1000 / DIGGERS[bestDigger(pile.items, 0)!].rate; moves.push(this.fills.shift()!); continue; }
      const c = this.cuts[0]; if (!c) { this.stop = '土がたりなくなりました'; break; } const rock = bestDigger(pile.items, 2), o = this.D.cutBy(c.v, c.to, undefined, biteOf(rock ?? bestDigger(pile.items, 0)!)); let ok = true;
      for (const [k, l] of Object.entries(o.litres) as [Layer, number][]) { if (l < 0.01) continue; const t = bestDigger(pile.items, HARD[k]); if (!t) { ok = false; break; } used[t] = (used[t] ?? 0) + l / 1000; sec -= l / 1000 / DIGGERS[t].rate; } if (!ok) { this.stop = '固い所に当たりました。使える道具がありません'; break; }
      for (const [k, l] of Object.entries(o.litres) as [Layer, number][]) gain(pile, YIELD[k], l); for (const i of o.ores) { pile.items[i] = (pile.items[i] ?? 0) + 1; ores.push(i); } moves.push(this.cuts.shift()!);
    }
    this.done += moves.length; return { moves, used, ores };
  }
  /** 保存できなかったときに、進めた分をもどす */
  undo(moves: Move[]) { for (const m of moves.slice().reverse()) (m.to < m.v.now ? this.cuts : this.fills).unshift(m); this.done -= moves.length; this.stop = ''; }
}
export { FILLERS, UNIT };
