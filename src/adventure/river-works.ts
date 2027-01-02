// 人工河川を作って動かす：計画を記録し、区間ごとに掘る形をわたし、水・水車・畑を進める。画面には触れない
import { MAX_CHUNKS } from '../terrain/edit';
import { ITEMS } from '@et/game/data';
import type { Vec3 } from '@et/sim/cubesphere';
import { groundRadius, natural } from '../terrain/node';
import { Rivers, type Reach, type Sky } from '../terrain/rivers';
import type { WorldTerrain } from '../terrain/terrain';
import { comb, cross, unit } from '../terrain/vec';
import { toDir, toGeo } from '../world/geo';
import type { Hands, WorldStore } from '../world/store';
import type { Camp, House } from './camp';
import { WHY, frameAt, type Digging, type Plan, type Trouble } from './dig';
import { FEED, network, powerOf, type Mach } from './machines';
import { RiverPlanner, trenchAt, type Draft } from './river-plan';
import { MAX_RIVERS, MAX_WORKS, SPAN, isDug, sections, type River, type RiverWork } from './river-save';
import { seep } from './soil';

/** 設備の材料 */
export const PARTS_OF: Record<'gate' | 'weir' | 'bridge', { name: string; icon: string; need: Record<string, number>; note: string }> = {
  weir: { name: '堰（ダム）', icon: '🧱', need: { log: 4, stone: 12 }, note: '水をせき止めて、水面を高くする。すぐ下流に落差ができる' }, gate: { name: '水門', icon: '🚪', need: { log: 3, cord: 2 }, note: '開け閉めして、流す水の量を決める' }, bridge: { name: '橋', icon: '🌉', need: { log: 4, cord: 2 }, note: '川を歩いてわたれる' } };
/** 掘る人が、自分で掘れる広さ [m] */ export const REACH = 60;
/** ポンプを動かす機械小屋を探す広さ [m] */ export const PUMP_NEAR = 40;
export interface RiverHost { T: WorldTerrain; D: Digging; store: WorldStore; camp: Camp; sky: Sky; commit(work: (h: Hands) => boolean, live?: (houses: House[]) => void): Promise<boolean>; say(t: string): void; oops(e: unknown): void; /** 川の水や形が変わった */ changed(): void; rest?: () => Promise<void> }

export class RiverWorks {
  list: River[]; readonly R: Rivers; readonly planner: RiverPlanner; private plans = new Map<string, Plan | Trouble>(); private vols = new Map<number, Float64Array>(); private saved = 0; private busy = new Set<number>(); private near = '';
  constructor(private h: RiverHost) {
    const T = h.T; this.list = structuredClone(h.store.rivers); this.R = T.rivers = new Rivers(T.R, h.sky, d => natural(T, d).r - T.R, r => this.pumping(r), d => { for (let r = 0; r <= 40; r += 5) for (let k = 0; k < (r ? 12 : 1); k++) { const n: Vec3 = Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], e = unit(cross(n, d)), w = T.sample(unit(comb([d, 1], [e, Math.cos(k * 0.5236) * r / T.R], [cross(d, e), Math.sin(k * 0.5236) * r / T.R]))).water; if (w !== null) return w; } return null; }); this.planner = new RiverPlanner(T, h.sky, { limit: () => h.D.limit.dig, keep: () => this.keep(), rest: h.rest, spare: () => MAX_CHUNKS - (T.edit?.size ?? 0) }); this.R.set(this.list);
  }
  /** 川がよける物：建物と焚き火 */
  private keep(): [Vec3, number][] { return [...this.h.camp.houses.filter(o => o.kind !== 'trap').map(o => [toDir(o) as Vec3, o.kind === 'hall' ? Math.hypot(o.plan!.w, o.plan!.d) / 2 + 2 : o.kind === 'pen' ? 6 : o.kind === 'fence' ? 2 : 4.5] as [Vec3, number]), ...this.h.camp.fires.map(f => [toDir(f) as Vec3, 3] as [Vec3, number])]; }
  get(id: number) { return this.list.find(r => r.id === id) ?? null; }
  reach(id: number) { return this.R.reaches.find(x => x.r.id === id) ?? null; }
  /** 記録をいっしょに書く */
  private put(h: Hands) { h.rivers = structuredClone(this.list); this.saved = this.h.camp.now(); return true; }
  async save() { return this.h.commit(h => this.put(h)); }
  private again() { this.R.set(this.list); this.plans.clear(); this.h.changed(); }
  async create(d: Draft, name: string): Promise<River | null> {
    if (this.list.length >= MAX_RIVERS) return null; const now = this.h.camp.now(), r: River = { ...structuredClone(d.river), id: Math.max(0, ...this.list.map(x => x.id)) + 1, name, made: now, at: now }; this.list.push(r); if (!await this.save()) { this.list.pop(); return null; } this.again(); return r;
  }
  /** 計画をやめる・川の記録を消す。掘った地面は、そのまま残る */
  async remove(id: number) { const old = this.list; this.list = old.filter(r => r.id !== id); if (!await this.save()) { this.list = old; return false; } this.again(); return true; }

  // ---------- 掘る ----------
  /** 今掘る区間。終わりの側から順に掘るので、水は最後に入る */
  private span(r: River): [number, number] { const n = r.pts.length, b = n - 1 - r.done * SPAN; return [Math.max(0, b - SPAN), b]; }
  private mid(x: Reach, a: number, b: number): Vec3 { return x.d[Math.floor((a + b) / 2)]; }
  place(id: number): Vec3 | null { const x = this.reach(id); return x ? this.mid(x, ...this.span(x.r)) : null; }
  plan(id: number): Plan | Trouble { const x = this.reach(id); if (!x || isDug(x.r)) return 'none'; const [a, b] = this.span(x.r), key = `${id}/${x.r.done}`, old = this.plans.get(key); if (old) return old; if (this.plans.size > 8) this.plans.clear(); const p = this.trench(x, a, b); this.plans.set(key, p); return p; }
  private trench(x: Reach, a: number, b: number): Plan | Trouble {
    const c = this.mid(x, a, b), R = this.h.T.R, hearts = x.pools.filter(o => o.k >= a && o.k <= b && (o.k > a || a === 0)).map(o => [this.R.heart(x, o), o.w.size, o.low] as [Vec3, number, number]), long = Math.hypot(...comb([x.d[a], 1], [x.d[b], -1])) * R / 2, deep = Math.max(1, ...Array.from({ length: b - a + 1 }, (_, i) => x.bank[a + i] - x.bed[a + i])), wide = x.r.w + deep / 1.1 + 4, big = Math.max(0, ...hearts.map(h => h[1] * 2 + 8)); return this.h.D.trench(frameAt(c, comb([x.d[b], 1], [x.d[a], -1])), Math.max(wide, big), Math.max(long + wide, big + long), d => trenchAt(x, hearts, R, d, a, b));
  }
  private volume(x: Reach): Float64Array { let v = this.vols.get(x.r.id); if (!v) { v = new Float64Array(x.n); for (let k = 1; k < x.n; k++) { const c = Math.max(0, natural(this.h.T, x.d[k]).r - this.h.T.R - x.bed[k]); v[k] = v[k - 1] + c * (2 * x.r.w + c / 1.1) * (x.s[k] - x.s[k - 1]); } this.vols.set(x.r.id, v); } return v; }
  /** 残りの掘る量 [m³]（見積もり） */
  left(id: number): number { const x = this.reach(id); if (!x || isDug(x.r)) return 0; let v = this.volume(x)[this.span(x.r)[1]]; for (const o of x.pools) if (o.k <= this.span(x.r)[1]) v += Math.PI * o.w.size ** 2 * Math.max(0, x.bank[o.k] - o.low) * 0.9; return Math.max(0.01, v); }
  /** 今の区間が終わった。続きがあれば、その場所。全部終われば null */
  async next(id: number): Promise<Vec3 | null | false> {
    const r = this.get(id); if (!r || this.busy.has(id)) return false; if (isDug(r)) return null; this.busy.add(id); try { let n = 0; do { r.done++; n++; } while (!isDug(r) && n < 40 && this.plan(id) === 'none'); const over = isDug(r); if (over) { r.at = this.h.camp.now(); r.fill = 0; } if (!await this.save()) { r.done -= n; return false; } if (over) { this.again(); this.h.say(`🏞 「${r.name}」を掘り終えました。水が流れてきます`); return null; } return this.place(id); } finally { this.busy.delete(id); }
  }
  trouble(p: Plan | Trouble) { return typeof p === 'string' && p !== 'none' && p !== 'water' ? WHY[p] : ''; }

  // ---------- 動かす ----------
  /** 水のもとのポンプに来ている動力 [W]。人工河川の水車の力は数えない：同じ水を回して、力が増えることはない */
  private pumping(r: River): number { const all = this.h.camp.houses, at = toDir({ lat: r.pts[0][0], lon: r.pts[0][1] }) as Vec3, l = all.filter(h => h.kind === 'mill' && h.mach === 'pump' && this.gap(toDir(h) as Vec3, at) < PUMP_NEAR); if (!l.length) return 0; const N = network(all, this.h.T.R); return l.reduce((a, h) => { const w = N.wheel.get(h.id), run = N.run.get(h.id); return a + (w && !this.owns(w) && run?.pace ? run.watts : 0); }, 0); }
  private gap(a: Vec3, b: Vec3) { return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) * this.h.T.R; }
  /** 人工河川の中に建っている水車か */
  owns(h: House) { return this.R.any && !!this.R.nearest(toDir(h) as Vec3, 2.6, true); }
  /** 今の時刻まで、水と、川の水車・畑を進める。変わったら true */
  tick(now = this.h.camp.now()): boolean {
    if (!this.list.length) return false; this.waiting(now); const moved = this.R.advance(now); if (!moved) return false; this.drive(); this.soak(); if (now - this.saved > 240_000 && !this.h.store.lazy) { this.saved = now; void this.save().catch(this.h.oops); } const k = this.R.reaches.map(x => `${Math.round(this.R.front(x) / 12)},${x.pools.map(o => Math.round((o.w.hold ?? 0) / this.R.room(o) * 25)).join()},${Math.round(x.intake * 500)}`).join(';'); if (k !== this.near) { this.near = k; this.h.changed(); } return true;
  }
  /** そこの水車に水が流れる時間の割合。上流に貯水池があれば、たまる量÷流す量 */
  part(d: Vec3): number { const p = this.R.nearest(d, 2.6, true); if (!p) return 1; const o = p.reach.pools.filter(o => p.reach.s[o.k] <= p.s + 1).pop(), out = o?.w.out ?? 0; return o && out > 0 ? Math.min(1, p.reach.q[o.k] / out) : 1; }
  private asked = -1e12;
  /** 「仕事があるときだけ流す」池：下流の水車につながった機械に、材料が入っているか */
  private waiting(now: number) {
    const l = this.R.reaches.flatMap(x => x.pools.filter(o => o.w.wait).map(o => ({ x, o }))); if (!l.length) { this.R.idle.clear(); return; } if (Math.abs(now - this.asked) < 120_000) return; this.asked = now; const all = this.h.camp.houses, N = network(all, this.h.T.R), busy = new Set(all.filter(h => h.kind === 'mill' && (h.kara && !h.mach || h.mach && (!FEED[h.mach as Mach].length || h.mach === 'pump' || FEED[h.mach as Mach].some(i => (h.items?.[i] ?? 0) > 0)))).map(h => N.wheel.get(h.id)?.id)); this.R.idle.clear();
    for (const { x, o } of l) { const on = all.some(h => h.kind === 'waterwheel' && busy.has(h.id) && (p => p?.reach === x && p.s > x.s[o.k] - 1)(this.R.nearest(toDir(h) as Vec3, 2.6, true))); if (!on) { this.R.idle.add(o.w); o.w.run = false; } else if (!o.w.run && (o.w.out ?? 0) > 0 && (o.w.hold ?? 0) > this.R.room(o) * 0.2) o.w.run = true; }
  }
  /** 近くの水路や掘った池が川から引いた分だけ、下流の水をへらす。me：主人公のいる所（水の細かい計算は、その近くだけ） */
  sip(me: Vec3) { const P = this.h.T.pools; if (!P || !this.R.any) return; for (const x of this.R.reaches) { const o = this.R.nearest(me, 45); if (!o || o.reach !== x) continue; const v = P.drawn(x.r.id), was = this.R.side.get(x.r.id)?.[1] ?? 0; if (Math.abs(v - was) < Math.max(0.0008, was * 0.1)) continue; v < 0.0005 ? this.R.side.delete(x.r.id) : this.R.side.set(x.r.id, [o.s, v]); } }
  /** 水車の力。同じ落差に何台も置くと、水を分け合う */
  private drive() {
    const l = this.h.camp.houses.filter(h => h.kind === 'waterwheel').map(h => ({ h, m: this.R.mill(toDir(h) as Vec3) })), n = new Map<string, number>(); for (const { m } of l) if (m) n.set(m.key, (n.get(m.key) ?? 0) + 1); for (const { h, m } of l) { if (!m) { if (this.owns(h) && h.watts) { h.watts = 0; h.rpm = 0; h.flow = 0; } continue; } const q = m.q / n.get(m.key)!, p = flowPower({ ...m, q }); h.watts = p.watts; h.rpm = p.rpm; h.head = Math.round(m.head * 100) / 100; h.flow = Math.round(m.speed * 100) / 100; }
  }
  /** 川から9 m までの畑は、水がしみてしめる */
  private soak() { for (const o of this.h.camp.houses) if (o.kind === 'farm') { const v = this.moisture(toDir(o) as Vec3); if (v > (o.wet ?? 0)) o.wet = Math.round(v * 100) / 100; else if (v === 0 && o.wet && this.R.nearest(toDir(o) as Vec3, 9, true)) o.wet = 0; } }
  moisture(d: Vec3): number { const p = this.R.nearest(d, 11); return p ? seep(Math.max(0, p.m - p.reach.r.w), groundRadius(this.h.T, d).r - this.h.T.R - p.level) : 0; }

  // ---------- 設備 ----------
  /** 今いる所の川。掘り終えた川だけ */
  here(d: Vec3) { return this.R.nearest(d, 9, true); }
  /** そこに置ける堰のいちばん高い高さ [m]。上流の岸から水があふれないまで */
  maxWeir(x: Reach, s: number): number { let k = 0; while (k < x.n - 1 && x.s[k] < s) k++; let top = Infinity; for (let j = k; j >= 0 && x.bed[j] < x.bed[k] + 3; j--) top = Math.min(top, x.bank[j]); return Math.max(0, Math.floor((top - x.bed[k] - 0.25) * 10) / 10); }
  /** 手もとと、村の物置から材料を使って作る */
  async build(id: number, w: RiverWork): Promise<string | null> {
    const r = this.get(id); if (!r || !isDug(r) || w.kind === 'pond') return '先に、川を掘り終えてください'; if (r.works.length >= MAX_WORKS) return 'これ以上は作れません'; if (r.works.some(o => Math.abs(o.s - w.s) < 2.5)) return 'ほかの設備に近すぎます'; const need = PARTS_OF[w.kind].need, old = r.works, lack: string[] = []; r.works = [...old, { ...w, s: Math.round(w.s * 10) / 10 }].sort((a, b) => a.s - b.s);
    const boxes = this.h.camp.houses.filter(h => h.kind === 'storage' && this.gap(toDir(h) as Vec3, toDir({ lat: r.pts[0][0], lon: r.pts[0][1] }) as Vec3) < 6000), use: [number, string, number][] = []; const ok = await this.h.commit(h => { use.length = lack.length = 0; for (const [i, n] of Object.entries(need)) { let left = n; const a = Math.min(left, h.items[i] ?? 0); left -= a; for (const b of boxes) { const k = Math.min(left, b.items?.[i] ?? 0); if (k > 0) { use.push([b.id, i, k]); left -= k; } } if (left > 0) lack.push(`${ITEMS[i].name} あと${left}`); } if (lack.length) return false; for (const [i, n] of Object.entries(need)) { const fromBox = use.filter(u => u[1] === i).reduce((a, u) => a + u[2], 0); h.items[i] = (h.items[i] ?? 0) - (n - fromBox); if (!h.items[i]) delete h.items[i]; } return this.put(h); }, l => { for (const [b, i, n] of use) { const o = l.find(x => x.id === b); if (o?.items) { o.items = { ...o.items, [i]: o.items[i] - n }; if (!o.items[i]) delete o.items[i]; } } });
    if (!ok) { r.works = old; return lack.length ? `材料が足りません：${lack.join('・')}` : '作れませんでした'; } this.again(); return null;
  }
  async drop(id: number, w: RiverWork) { const r = this.get(id); if (!r || w.kind === 'pond') return; r.works = r.works.filter(o => o !== w); await this.save(); this.again(); }
  /** 水門の開き具合・池から流す量を変える */
  async turn(id: number, w: RiverWork, set: Partial<RiverWork>) { const r = this.get(id); if (!r || !r.works.includes(w)) return; Object.assign(w, set); this.asked = -1e12; this.tick(); await this.save(); this.again(); }
  /** 川の、水がある点のうち、いちばん近い水ぎわ */
  shore(d: Vec3, far: number): Vec3 | null { let b: Vec3 | null = null, m = far; for (const x of this.R.reaches) { const f = this.R.front(x); for (let k = 0; k < x.n; k++) if (x.s[k] <= f && x.q[k] + x.intake > 1e-6) { const g = this.gap(x.d[k], d); if (g < m) { m = g; b = g < 0.01 ? x.d[k] : unit(comb([x.d[k], 1], [comb([d, 1], [x.d[k], -1]), Math.min(1, (x.r.w + 0.6) / g)])); } } } return b; }
  /** 聞こえる流れと落ちる水 */
  heard(me: Vec3, far: number) { const flow: { at: Vec3; power: number }[] = [], fall: { at: Vec3; power: number }[] = [], m = unit(me), R = this.h.T.R; if (this.R.any) for (const x of this.R.reaches) { const f = this.R.front(x); for (let k = 1; k < x.n && x.s[k] <= f; k += 1) { if (this.gap(x.d[k], m) > far || x.q[k] < 1e-4) continue; const at = comb([x.d[k], R + x.level[k]]), h = x.level[k - 1] - x.level[k]; if (h > 0.3) fall.push({ at, power: Math.min(0.8, h * 0.3 * (0.4 + Math.min(1, x.q[k] * 6))) }); else if (k % 3 === 0 && flow.length < 10) flow.push({ at, power: 0.15 + Math.min(0.6, x.q[k] * 2) }); } } return { flow, fall }; }
  where(d: Vec3) { return toGeo(d); }
  dispose() { this.h.T.rivers = null; }
}
/** 人工河川の流れから、水車の力を決める。落差があれば、水は全部、水車にかかる */
export const flowPower = (m: { q: number; head: number; speed: number; depth: number }) => powerOf(m.head > 0.15 ? { speed: m.q / 0.5, depth: 0.5, head: m.head, most: m.q } : { speed: m.speed, depth: m.depth, head: m.head, most: m.q });
export { isDug, sections };
