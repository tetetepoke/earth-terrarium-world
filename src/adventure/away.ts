// 目の前にいない仲間の、暮らしと仕事（画面を使わない）。500 m より遠くの人と、アプリを閉じていた間の分を、同じ計算で進める。
// 1歩ずつは動かさず、「歩く時間＋作業の時間」がたったら結果を出す。結果を出す所は、近くにいるときと同じ部品（orders.ts・village.ts）なので、材料は増えも消えもしない。
// 同じ時間を2回進めないしくみ：1人ずつ「ここまで進めた時刻」（p.seen）を持ち、結果といっしょに1回で保存する。途中の作業は、着いて終わるまで何も起きない
import type { Vec3 } from '@et/sim/cubesphere';
import { ITEMS } from '@et/game/data';
import { PLANT_CATALOG, type SpeciesDef } from '@et/game/catalog';
import { foodKcal, skillOf, stepNeeds } from '@et/game/people';
import { comb, cross, flat, unit } from '../terrain/vec';
import { canonical } from '../world/ids';
import { toDir, toGeo, type GeoPos } from '../world/geo';
import type { WorldStore } from '../world/store';
import { clock as world } from '../world/clock';
import { MAX_FOUND, MAX_NEWS, MAX_SITES, MAX_WHY, type Away as Saved, type Report, type Site } from './away-save';
import { CABIN_STAGES, HOUSES, hourAt, type Camp, type House } from './camp';
import { DAY_MS, type Nature } from './nature';
import type { Foreman, Order } from './orders';
import { ACTIVE, body, chat, type Folk, type People } from './people';
import { GATHER_R, WORKS, lootText, type Loot, type Spring, type VillageWork } from './village';
import { styleOf } from './weapons';
import type { Plant } from './wild';

/** 留守の分として進める上限 [遊びの日]。これより長い留守は、最後の分だけ進める（実時間で12時間） */
export const MAX_DAYS = 30;
/** これより長くこまが止まっていたら、閉じていたとみなす [ms]。近くに戻ったとみなす距離 [m]。歩く速さ [m/秒] */
/** 1回の投げや矢が当たる割合。道具・勇気・腕・いっしょに狩る人数（1人5%、3人まで）で上がる */ export const chase = (aim: number, brave: number, skill: number, pals: number) => 0.15 + (aim - 0.2) * 0.6 + brave * 0.15 + skill * 0.3 + Math.min(3, pals) * 0.05;
const GAP = 30_000, NEAR = ACTIVE - 60, WALK = 1.9, MIN = 1000, NAP = 20 * MIN, HOME_R = GATHER_R;
export interface AwayHost {
  R: number; store: WorldStore; camp: Camp; people: People; foreman: Foreman; hamlet: VillageWork; nature: Nature;
  /** 主人公の場所と、画面の時計 [秒] */ me(): Vec3; clock(): number; /** まわりの草木・石 */ around(d: Vec3, r: number): Plant[]; /** 備蓄の目標に合わせて、仕事をふり分ける */ manage?(): Promise<void>; /** ならんでいる保存が、全部終わるまで待つ */ settled(): Promise<void>;
  suit(h: House, kind: string): number; /** 水をくめる所が村に近いか */ wet(): boolean; /** who が建てる所 */ site(kind: 'bed' | 'shelter' | 'farm', who: string): { at: GeoPos; rot: number } | null;
  /** 狩れる動物。まだ読めていなければ null */ game(d: Vec3): SpeciesDef[] | null; rain(d: Vec3, min: number): boolean;
  /** 畑・囲い・わなを、計算の中の時刻まで進める */ tend(): void; /** 進めてよいか（動物の一覧などが読めたか） */ ready(): boolean;
  /** 1まとまり進んだあと、画面を直す */ shown(): void; /** 知らせる物ができた */ told(s: Site): void; oops(e: unknown): void;
}
/** 1つの用事：way を順に歩き、sec 秒の作業のあとで end をする */
interface Step { way: Vec3[]; sec: number; end: () => Promise<unknown>; eat?: boolean; text: string }
interface Mind { f: Folk; /** 用事に出かけた所 */ from: Vec3; /** 次に決める時刻と、体を進めた時刻 [ms] */ t: number; last: number; step: Step | null; idle: number }
const fresh = (t: number): Report => ({ from: t, to: t, news: [], got: {}, ate: {}, used: {}, found: [], why: [], folk: [] });
const isTool = (i: string) => ['tool', 'weapon', 'armor'].includes(ITEMS[i]?.category), put = (o: Record<string, number>, i: string, n: number) => { if (n > 0) o[i] = (o[i] ?? 0) + n; };
const NAMES = new Map<string, string>();
/** 図鑑の番号から名前 */
function nameOf(id: string): string | null { if (!NAMES.size) { for (const i of Object.values(ITEMS)) if (i.atlasId) NAMES.set(canonical(i.atlasId), i.name); for (const p of PLANT_CATALOG) if (p.id) NAMES.set(canonical(p.id), p.name); } return NAMES.get(id) ?? null; }
/** 仲間のようす */
export function mood(p: Folk['p']): string { const l = [(p.hp ?? 100) < 40 ? '弱っている' : '', p.kcal < 500 ? 'おなかがすいている' : '', (p.water ?? 3) < 0.5 ? 'のどがかわいている' : '', p.energy < 15 ? '疲れている' : ''].filter(Boolean); return l.join('・') || (p.doing === 'sleep' ? '元気（眠っている）' : '元気'); }

export class AwayLife {
  data: Saved; private minds = new Map<string, Mind>(); private real = 0; private ctx: { t: number; site: Site | null } | null = null; private job: Promise<void> | null = null; private prey = new Map<string, SpeciesDef[]>(); private sorted = new Map<string, Spring[]>(); private why = new Map<string, string>(); private heard = new Set<string>();
  /** 計算のとちゅうか */ get working() { return !!this.job; }
  /** 閉じていた間の分を進めている間だけ */ catching: { from: number; to: number; env: number; /** 早送り：画面の前でも、全員をこの計算で進める */ flow?: true } | null = null; /** 早送りの間だけ true（time-flow.ts が入れる） */ flowing = false;
  constructor(private h: AwayHost, private rnd: () => number = Math.random) { this.data = structuredClone(h.store.away ?? { sites: [] }); }
  /** 今、計算の中か。知らせは note に集める */ get busy() { return !!this.ctx; }
  /** 計算の中での、画面の時計 */ get clock() { return this.ctx ? this.h.clock() + (this.ctx.t - this.realNow()) / 1000 : null; }
  private realNow() { return this.h.camp.real(); }
  /** 一時停止からもどったとき：止まっていた間を、閉じていた間と数えない */ resync() { this.real = this.h.camp.real() - this.h.camp.clock.skew; }
  /** now までに、まだ決めていない用事があるか */ due(now: number) { for (const m of this.minds.values()) if (m.t <= now) return true; return false; }
  /** 早送りの間の、今いるはずの所に立たせる（見た目だけ。計算には使わない） */
  pose(clock: number) { const now = this.realNow(); for (const m of this.minds.values()) { const f = m.f; if (!m.step) { f.speed = 0; continue; } const old = f.d; f.d = this.along(m, (now - m.last) / 1000 * this.pace(f)); const g = this.gap(f.d, old); if (g > 0.02) { f.h = flat(comb([f.d, 1], [old, -1]), f.d); f.speed = WALK; } else { f.speed = 0; if (m.step.sec > 4) { f.anim = m.step.eat ? 'Eat' : 'PickUp'; f.animUntil = clock + 0.5; } } } }
  /** 主人公や仲間が、村の物置から食べた分を、報告に入れる */ ate(i: string, n: number) { const r = this.data.sites.find(s => s.id === 'v')?.report; if (r && !r.read) put(r.ate, i, n); }
  private gap(a: Vec3, b: Vec3) { return Math.hypot(...comb([a, 1], [b, -1])) * this.h.R; }
  private member(f: Folk) { return f.p.role === 'resident' || !!this.h.foreman.of(f); }
  /** 進み具合 0〜1 */
  get progress() { const c = this.catching; return c ? Math.max(0, Math.min(1, (Math.min(c.to, ...[...this.minds.values()].map(m => m.last)) - c.from) / Math.max(1, c.to - c.from))) : 1; }

  // ---------- だれを進めるか ----------
  /** 毎こま呼ぶ。budget：計算に使ってよい時間 [ms] */
  tick(budget = 4): void {
    const h = this.h, now = h.camp.now(), wall = now - h.camp.clock.skew, first = !this.real, gone = first || wall - this.real > GAP; this.real = wall; const l = h.people.all.filter(f => this.member(f)), v = h.camp.village;
    for (const f of l) f.p.seen ??= f.p.role === 'resident' && v ? v.seen : now;
    if (this.flowing && !this.catching) this.catching = { from: now, to: now, env: now, flow: true };
    if (gone && !this.catching) { const late = l.filter(f => now - f.p.seen! > GAP); if (this.data.off) { for (const f of late) f.p.seen = now; for (const m of this.minds.values()) { m.t += Math.max(0, now - Math.max(m.last, m.t)); m.last = now; } } if (!this.data.off && late.length) { for (const f of late) if (!f.away) this.take(f, now); this.catching = { from: Math.min(...late.map(f => this.minds.get(f.key)!.last)), to: now, env: 0 }; } }
    const me = h.me(); for (const f of l) { if (f.away) continue; if (this.flowing || this.gap(f.d, me) > ACTIVE) this.take(f, now); else f.p.seen = Math.max(f.p.seen!, now); }
    if (v) v.seen = Math.max(v.seen, Math.min(now, ...l.filter(f => f.p.role === 'resident').map(f => f.p.seen!)));
    for (const m of [...this.minds.values()]) if (!this.job && (!this.member(m.f) || !h.people.all.includes(m.f) || (!this.catching && m.t > now && this.gap(m.f.d, me) < NEAR))) this.give(m, now);
    if (this.catching && !h.ready()) return; const c = this.catching; if (c) c.to = Math.max(c.to, now);
    if (!this.job && [...this.minds.values()].some(m => m.t <= now)) this.job = this.slice(now, budget).catch(e => h.oops(e)).finally(() => { this.job = null; });
    else if (c && !this.job && !this.flowing) { this.catching = null; if (c.flow) for (const s of this.data.sites) this.heard.add(s.id); this.done(!c.flow); void h.store.flush().catch(h.oops); }
    if (!this.catching && !this.job) for (const s of this.data.sites) { const r = s.report, close = this.gap(toDir(s) as Vec3, me) < 110; if (!close) this.heard.delete(s.id); else if (r && !r.read && !this.heard.has(s.id)) { this.heard.add(s.id); this.sum(s); if (r.to - r.from >= 120 * MIN && this.told(r)) h.told(s); } }
  }
  /** 画面を閉じる：もう進めない */ stop() { this.minds.clear(); this.catching = null; }
  /** 計算が終わるまで待つ（確認用） */ async idle() { while (this.job) await this.job; }
  private told(r: Report) { return r.news.length + r.found.length + r.why.length + Object.keys(r.got).length + Object.keys(r.ate).length > 0; }
  private take(f: Folk, now: number) { const t = Math.min(now, Math.max(f.p.seen ?? now, now - MAX_DAYS * DAY_MS)); f.away = true; f.task = null; f.goal = null; f.speed = 0; f.tool = undefined; this.h.foreman.drop(f); this.minds.set(f.key, { f, from: f.d, t, last: t, step: null, idle: 0 }); }
  /** 近くに戻った人を、目の前の暮らしに返す。とちゅうの用事はやめ、今いるはずの所に立つ */
  private give(m: Mind, now: number) { const f = m.f; this.minds.delete(f.key); f.away = false; this.h.foreman.drop(f); if (m.step && m.last <= now) f.d = this.along(m, (now - m.last) / 1000 * this.pace(f)); if (!this.member(f)) delete f.p.seen; /* 作業が終わって待っている人は、ここから先を進めない */ else if (now > m.last) this.live(m, now); f.throwAt = 0; f.animUntil = 0; f.task = null; f.p.think = 2; }
  private along(m: Mind, go: number): Vec3 { let a = m.from; for (const b of m.step!.way) { const g = this.gap(a, b); if (go < g) return unit(comb([a, 1 - go / g], [b, go / g])); go -= g; a = b; } return a; }
  /** 道のり [m] を歩く時間 [分]。村のまわり350 m までは画面の速さ、その先は旅人と同じ1日32 km（15時間歩く）。画面の中の速さは、1分を1秒に縮めて見せるための物 */
  private trek(way: number, f: Folk) { const near = Math.min(way, 350), far = way - near; return near / this.pace(f) + far / (32000 / 900 * (f.p.kcal < 500 ? 0.6 : 1)); }
  private pace(f: Folk) { return WALK * (f.p.kcal < 500 ? 0.6 : 1); }

  // ---------- 進める ----------
  /** budget [ms] の間、時刻の早い用事から順に進める。書き込みは手もとにまとめ、終わりに人の様子とそろえる */
  private async slice(now: number, budget: number) {
    const h = this.h, t0 = performance.now(); let any = false;
    for (;;) {
      let m: Mind | null = null; for (const x of this.minds.values()) if (!m || x.t < m.t) m = x; if (!m || m.t > now) break; await h.settled(); const wet = h.nature.wet, t = m.t; any = true;
      h.store.lazy = true; h.camp.at = t; h.nature.wet = h.rain(m.f.d, t / 1000); this.ctx = { t, site: this.siteOf(m.f) }; h.store.fresh.length = 0; this.report();
      try { const c = this.catching; if (c && !c.flow && t - c.env >= 30 * MIN) { this.burn(c.env ? (t - c.env) / MIN : 0); c.env = t; h.tend(); } await this.event(m, t); await h.settled(); for (const id of h.store.fresh.splice(0)) { const r = this.report(), n = nameOf(id); if (r && n && r.found.length < MAX_FOUND && !r.found.includes(n)) r.found.push(n); } } finally { this.ctx = null; h.camp.at = null; h.nature.wet = wet; h.store.lazy = false; }
      if (performance.now() - t0 > budget) break;
    }
    if (any) { await h.settled(); h.store.lazy = true; const p = h.store.change(q => { q.people = h.people.snap(); q.away = this.snap(); if (this.flowing && h.camp.clock.min >= 0) q.clock = { ...h.camp.clock, at: Math.round(world.now()) }; /* 人と時計を、いつも同じ時刻で残す */ return []; }, h.camp.now()); h.store.lazy = false; await p; h.shown(); }
  }
  /** 閉じていた間も、村で料理する人がいれば火を使う。その分のまきが減る */
  private burn(min: number) { if (!min || !this.h.people.residents.some(f => f.p.job === 'cook')) return; for (const f of this.h.camp.fires) if (f.lit && this.h.hamlet.inside(f)) { f.fuel = Math.max(0, f.fuel - min); if (!f.fuel) f.lit = false; } }
  /** でき上がっている建物の数 */ private tally() { const o = new Map<string, number>(); for (const h of this.h.camp.houses) if (h.kind !== 'cabin' || h.stage === CABIN_STAGES) o.set(h.kind, (o.get(h.kind) ?? 0) + 1); return o; }
  private live(m: Mind, t: number) {
    const p = m.f.p, c = this.h.camp, lon = toGeo(m.f.d).lon, now = this.realNow(); for (let a = m.last; a < t;) { const b = Math.min(t, a + NAP), min = (b - a) / MIN; stepNeeds(p, min, hourAt(c.clock.min - (now - b) / 1000, lon)); body(p, min, !!m.step); a = b; } m.last = t; p.seen = Math.max(p.seen ?? 0, t);
  }
  private async event(m: Mind, t: number) {
    const f = m.f, F = this.h.foreman; if (!this.member(f)) { m.t = t + 60 * MIN; return; } this.live(m, t); const s = m.step;
    if (s) { m.step = null; f.d = s.way[s.way.length - 1] ?? f.d; const old = this.h.camp.houses.filter(x => x.kind === 'storage').map(x => [x, x.items] as const), bag = s.eat ? new Map(f.p.bag.map(([i, n]) => [i as string, n])) : null, heap = this.heaps(f), o = this.h.foreman.of(f), made = o && ['make', 'smelt', 'run'].includes(o.kind) ? { id: o.id, i: o.item!, n: o.done } : null, was = this.tally(); await s.end(); await this.h.settled(); { const r = this.report(), now = this.tally(); if (r) { for (const [k, n] of now) if (n > (was.get(k) ?? 0)) put(r.built ??= {}, k, n - (was.get(k) ?? 0)); const n = made ? (this.h.foreman.list.find(x => x.id === made.id)?.done ?? made.n) - made.n : 0; if (n > 0) put(r.made ??= {}, made!.i, n); } } this.count(old, bag, f, !!s.eat, heap); }
    if (f.p.doing === 'sleep') { if (!F.camps(f)) f.d = f.home; f.task = null; F.drop(f); m.t = t + NAP; return; }
    if ((f.p.auto || f.p.role === 'resident') && this.h.manage) { await this.h.manage(); await this.h.settled(); }
    const n = this.plan(f); await this.h.settled(); f.task = null; if ((f.p.doing as string) === 'sleep') { m.t = t + NAP; return; }
    if (!n && f.p.role === 'resident' && this.gap(f.d, f.home) > 60) { m.from = f.d; m.step = { way: [f.home], sec: 1, text: '村へもどる', end: async () => {} }; m.t = t + Math.max(1, this.trek(this.gap(f.d, f.home), f)) * MIN; return; } /* 用がすんだら、その場に残らず、家のほうへもどる */
    if (!n) { if (f.p.role === 'resident' && this.h.people.residents.length > 1) chat(f.p); /* 手があくと、だれかと話して過ごす */ m.t = t + Math.min(f.p.auto ? 45 : 300, 8 * 1.7 ** m.idle++) * MIN; return; } /* 「おまかせ」の人は、新しい仕事ができていないか、早めに見に来る */ m.idle = 0; m.step = n; let way = 0, a = f.d; m.from = f.d; for (const b of n.way) { way += this.gap(a, b); a = b; } m.t = t + Math.max(1, this.trek(way, f) + n.sec) * MIN;
  }
  /** 次にすること：体 → 頼まれた作業 → 村の仕事。「おまかせ」の人の仕事は、steward.ts が先に決めている */
  private plan(f: Folk): Step | null {
    const F = this.h.foreman, duty = !!F.of(f), t = duty ? F.next(f) : F.needs(f); if (t?.quick) { const at = t.at() ?? f.d; return { way: [this.gap(at, f.d) > t.stop ? at : f.d], ...t.quick }; }
    return duty || f.p.doing === 'sleep' || f.p.role !== 'resident' ? null : this.work(f);
  }
  private springs(c: Vec3, from: House): Spring[] { const d = toDir(from) as Vec3, key = `${from.id}/${this.h.store.land.size}`; let l = this.sorted.get(key); if (!l) this.sorted.set(key, l = this.h.around(c, HOME_R).filter((p): p is Plant & Spring => !!p.k).sort((a, b) => this.gap(a.at, d) - this.gap(b.at, d))); return l; }
  /** 村の仕事。近くにいるときと同じ手順を、1つの用事にまとめる */
  private work(f: Folk): Step | null {
    const h = this.h, H = h.hamlet, p = f.p, v = h.camp.village, stop = (s: string) => { this.why.set(f.key, s); return null; }; this.why.delete(f.key); const none = (w: string, s: string, min = 240) => { H.rest(w, min); return stop(s); }; if (!v || !p.job) return null; const c = toDir(v) as Vec3, b = H.box(f.d); if (!b) return stop('物置がありません'); const box = toDir(b) as Vec3, think = 5;
    if (p.job === 'gather') {
      let want: (s: Spring) => boolean = () => true; const l: Spring[] = [], poor = H.days(h.people.residents.length) < 2, all = this.springs(c, b), find = (food: boolean) => { for (const s of all) { if (h.nature.felled(s.id) || (food && !s.k.parts.some(q => !q.blade && foodKcal(q.item) > 0 && h.nature.stock(s.id, s.k)[q.item] >= 1)) || !H.worth(s, p)) continue; l.push(s); if (l.length > 5) break; } }; if (H.wish) for (const ok of [H.aim(this.rnd()), null]) { if (!l.length && !ok) H.gone(); if (!l.length) for (const s of all) { if (h.nature.felled(s.id) || !(ok ? ok(s) : H.wished(s)) || !H.open(s, f.key) || !H.worth(s, p)) continue; want = ok ?? (x => H.wished(x)); l.push(s); if (l.length > 5) break; } } if (!l.length && poor) find(true); if (!l.length) find(false); const s = l[Math.floor(this.rnd() * l.length)]; // 食べ物が少ないときは、木の実を先に
      const w = s ? H.round(s, p, f.key, all, x => !h.nature.felled(x.id) && want(x)) : [];
      return s ? { way: [...w.map(x => x.at), box], sec: 1.1 + w.length * 1.6 + think, text: '採集', end: async () => { if (await H.gather(p, w, b.id)) for (const x of w) await h.nature.record(x.k, x.k.parts.filter(q => !q.blade).map(q => [q.item, 1]), x.at); } } : none('gather', 'まわりに、今採れる物がありません', 90);
    }
    if (p.job === 'farm') { const j = H.farmJob((o, k) => h.suit(o, k), h.wet(), f.key, f.d); if (j) H.hold(`plot:${j.farm.id}`, f.key); if (!j) return H.houses('farm').length ? H.houses('farm').some(x => !x.crop) ? stop('畑に植える種が、物置にありません') : H.houses('farm').some(x => x.crop && x.crop.moist < 0.15) ? stop('畑にやる水がありません。樹皮の入れ物を物置に入れてください') : null : stop('畑がありません'); return { way: [toDir(j.farm) as Vec3, ...(j.act === 'reap' ? [box] : [])], sec: 2.9 + think, text: '畑仕事', end: () => H.farm(p, j, b.id) }; }
    if (p.job === 'herd') { const o = H.penJob(); return o ? { way: [toDir(o) as Vec3, box], sec: 2.7 + think, text: '牧畜', end: () => H.herd(p, o.id, b.id) } : null; }
    if (p.job === 'cook') { const o = H.fire(), s = H.stock(); if (!o) return stop('村に焚き火がありません'); if (!H.dish()) return o.lit || s.dry_grass > 0 ? stop('料理する食材が、物置にありません') : stop('火をつける枯れ草が、物置にありません'); return { way: [toDir(o) as Vec3, box], sec: 2.6 + H.batch(p) * 1.5 + think, text: '料理', end: () => H.cook(p, b.id) }; }
    if (p.job === 'build') {
      const n = h.people.residents.length, j = H.buildJob(n, f.key); if (!j) return H.beds().length < n ? stop('寝る所を建てる材料が、物置にたりません') : null; if (j.act === 'cord') return { way: [box], sec: 1.6 + think, text: '建築', end: () => H.cord(p, b.id) };
      if (j.act === 'hearth') { const s = h.site('bed', f.key), id = `hearth:${f.key}`; if (s) H.hold(id, f.key); return s ? { way: [box, toDir(s.at) as Vec3], sec: 4 + think, text: '焚き火づくり', end: async () => { const ok = await H.kindle(p, s.at, b.id); H.drop(id); if (ok) this.note(`🔥 ${p.name}が、焚き火を作りました`); } } : none('hearth', '村の中に、焚き火を作れる平らな所がありません', 1440); }
      if (j.act === 'stack') return { way: [box, toDir(j.cabin) as Vec3], sec: 2.4 + think, text: '建築', end: async () => { if (await H.stack(p, j.cabin.id, b.id) === 'done') this.note(`🔨 ${p.name}が、${HOUSES.cabin.name}を建て終わりました`); } };
      const s = h.site(j.kind, f.key), id = `${j.kind}:${f.key}`; if (s) H.hold(id, f.key); return s ? { way: [box, toDir(s.at) as Vec3], sec: 3 + think, text: '建築', end: async () => { const q = H.buildJob(h.people.residents.length, f.key), ok = q?.act === 'raise' && q.kind === j.kind && await H.raise(p, j.kind, s.at, s.rot, b.id); H.drop(id); if (ok) this.note(`${j.kind === 'farm' ? '🌱' : '🔨'} ${p.name}が、${HOUSES[j.kind].name}を${j.kind === 'farm' ? '作りました' : '建てました'}`); } } : none(j.kind, '村の中に、建てられる平らな所がありません', 1440);
    }
    return this.hunt(f, c, box, b.id, stop);
  }
  /** 目の前の村の人が、見えている獲物がいないときに、少し遠くまで狩りに出る。獲物の数と当たりやすさは、留守の間と同じ計算 */
  prowl(f: Folk, c: Vec3, box: Vec3, id: number): { way: Vec3[]; sec: number; end: () => Promise<unknown> } | null { const old = this.ctx; this.ctx = { t: this.h.camp.now(), site: this.siteOf(f) }; try { return this.hunt(f, c, box, id, () => null); } finally { this.ctx = old; } }
  /** 狩り：獲物の数は、実際に近くにいる動物の数まで。とると減り、少しずつ戻る */
  private hunt(f: Folk, c: Vec3, box: Vec3, id: number, stop: (s: string) => null): Step | null {
    const h = this.h, p = f.p, s = this.ctx?.site, k = c.map(x => x.toFixed(6)).join(); let l = this.prey.get(k); if (!l) { const g = h.game(c); if (!g) return stop('動物のようすが分かりません'); this.prey.set(k, l = g); } if (!l.length || !s) { if (s) h.hamlet.rest('hunt', 720); return stop('近くに、狩れる動物がいません'); }
    const all = l, t = this.ctx!.t, g = s.game ??= { n: l.length, at: t }; g.n = Math.min(l.length, g.n + Math.max(0, t - g.at) / DAY_MS * l.length * 0.12); g.at = Math.max(g.at, t); if (g.n < 1) { h.hamlet.rest('hunt', 240); return stop('近くの動物が減っています。増えるのを待っています'); }
    const n = flat([0.3, 1, 0.2], c), a = this.rnd() * 6.283, r = 60 + this.rnd() * 160, at = unit(comb([c, 1], [n, Math.cos(a) * r / h.R], [cross(n, c), Math.sin(a) * r / h.R])), S = styleOf(p.arm && !styleOf(p.arm).close ? p.arm : h.hamlet.bow()?.id), pals = h.people.residents.filter(x => x !== f && x.p.job === 'hunt' && x.p.doing !== 'sleep').length;
    return { way: [at, box], sec: 40 / Math.sqrt(g.n / all.length), text: '狩り', end: async () => {
      const q = skillOf(p, 'hunt'); p.skill = { ...p.skill, hunt: Math.min(1, q + 0.008) }; if (g.n < 1 || this.rnd() > 1 - (1 - chase(S.aim, p.traits.brave, q, pals)) ** 2) return; const sp = all[Math.min(all.length - 1, Math.floor(this.rnd() * all.length))], loot = (Object.entries(sp.yields) as Loot).filter(([, x]) => x > 0);
      if (!await h.hamlet.bring(loot, id)) return; g.n -= 1; if (await h.store.discover(sp.atlasId, 'got', toGeo(at))) { const r = this.report(); if (r && r.found.length < MAX_FOUND) r.found.push(sp.name); } this.note(`🏹 ${p.name}が、${sp.name}をしとめました`);
    } };
  }

  // ---------- 報告 ----------
  private siteOf(f: Folk): Site {
    const v = this.h.camp.village, o = this.h.foreman.of(f), near = v && (!o || this.gap(toDir(o) as Vec3, toDir(v) as Vec3) < 400), id = near || !o ? 'v' : `o${o.id}`, at = id === 'v' && v ? v : o ?? toGeo(f.d); let s = this.data.sites.find(x => x.id === id);
    if (!s) { if (this.data.sites.length >= MAX_SITES) { const k = this.data.sites.findIndex(x => x.id !== 'v'); this.data.sites.splice(k, 1); } this.data.sites.push(s = { id, lat: at.lat, lon: at.lon }); } s.lat = at.lat; s.lon = at.lon; return s;
  }
  private report(): Report | null { const c = this.ctx, s = c?.site; if (!c || !s) return null; if (!s.report || s.report.read) s.report = fresh(c.t); const r = s.report; if (c.t - r.to > DAY_MS) r.from += c.t - r.to; /* 進めなかった間は数えない */ r.to = Math.max(r.to, c.t); if (this.catching && !this.catching.flow) r.offline = true; return r; }
  /** 計算の間の知らせを、報告に入れる。同じ人の同じ知らせは1回 */
  note(t: string) { const r = this.report(); if (!r || r.news.includes(t)) return; r.news.push([...t].slice(0, 150).join('')); if (r.news.length > MAX_NEWS) r.news.splice(Math.max(0, r.news.findIndex(x => x.startsWith('🏹'))), 1); }
  private heaps(f: Folk) { const o = this.h.foreman.of(f); return o && o.box === null ? { id: o.id, pile: { ...o.pile } } : null; }
  /** 物置の前と後をくらべて、入った物・食べた物・使った物に分ける */
  private count(old: (readonly [House, Record<string, number> | undefined])[], bag: Map<string, number> | null, f: Folk, eat: boolean, heap: { id: number; pile: Record<string, number> } | null) {
    const r = this.report(), haul = this.h.foreman.of(f)?.kind === 'haul'; if (!r) return; for (const [h, was] of old) { const now = h.items; if (now === was || haul) continue; for (const i of new Set([...Object.keys(was ?? {}), ...Object.keys(now ?? {})])) { const d = (now?.[i] ?? 0) - (was?.[i] ?? 0); if (!d || isTool(i)) continue; if (d > 0) put(r.got, i, d); else put(eat ? r.ate : r.used, i, -d); } }
    if (bag) for (const [i, n] of bag) { const k = n - (f.p.bag.find(b => b[0] === i)?.[1] ?? 0); if (k > 0 && !isTool(i)) put(r.ate, i, k); } if (heap) { const o = this.h.foreman.list.find(x => x.id === heap.id); for (const [i, n] of Object.entries(o?.pile ?? {})) put(r.got, i, n - (heap.pile[i] ?? 0)); }
  }
  /** 今のようすと、止まっているわけを書く */
  private sum(s: Site) {
    const r = s.report; if (!r) return; const F = this.h.foreman, l = this.h.people.all.filter(f => this.member(f) && this.siteOf(f).id === s.id); r.folk = l.slice(0, 40).map(f => { const o = F.of(f), w = WORKS.find(x => x.id === f.p.job); return [f.p.name, `${mood(f.p)}${o ? `・${F.doing.get(f.key) ?? '作業中'}` : w ? `・${w.name}` : ''}`.slice(0, 80)]; });
    const why = [...F.active.filter((o: Order) => o.state === 'on' && o.who.some(k => l.some(f => f.key === k)) && F.why.get(o.id)).map(o => F.why.get(o.id)!), ...l.filter(f => !F.of(f) && this.why.has(f.key)).map(f => `${WORKS.find(w => w.id === f.p.job)?.name ?? '仕事'}（${f.p.name}）：${this.why.get(f.key)}`)]; if (l.some(f => f.p.kcal <= 0)) why.push('食べ物がたりません'); if (l.some(f => (f.p.water ?? 3) <= 0)) why.push('水がたりません。川や湖の近くか、水入りの入れ物がいります'); r.why = [...new Set(why)].slice(0, MAX_WHY);
  }
  private done(offline: boolean) { for (const s of [...this.data.sites]) if (s.report && !s.report.read) { this.sum(s); if (offline && s.report.offline && s.report.to - s.report.from >= 300 * MIN && this.told(s.report)) { this.heard.add(s.id); this.h.told(s); } } }
  /** 報告のある所。新しい順 */
  get reports(): (Site & { report: Report })[] { return this.data.sites.filter((s): s is Site & { report: Report } => !!s.report).sort((a, b) => +!!a.report.read - +!!b.report.read || b.report.to - a.report.to); }
  /** 見る前に、今のようすに直す */ look(s: Site) { this.sum(s); return s; }
  get unread() { return this.data.sites.some(s => s.report && !s.report.read && s.report.to - s.report.from >= 30 * MIN && this.told(s.report)); }
  private snap(): Saved { return structuredClone({ ...(this.data.off && { off: true as const }), sites: this.data.sites }); }
  private save() { return this.h.store.change(q => { q.away = this.snap(); return []; }, this.h.camp.now()); }
  read(s: Site) { if (s.report) s.report.read = true; return this.save(); }
  /** 閉じている間も進めるか */
  setOff(off: boolean) { if (off) this.data.off = true; else delete this.data.off; return this.save(); }
}
/** 報告を、完成した物・作った物・増えた物・減った物に分ける。days：食べ物の増え方を、1人1日2,000 kcal で日数にした物（生の肉や魚は、まだ食べられないので数えない） */
export function digest(r: Report, pop: number): { news: string[]; plus: Record<string, number>; minus: Record<string, number>; days: number } {
  const prey = new Map<string, number>(), news: string[] = []; for (const t of r.news) { const m = /^🏹 .+?が、(.+)をしとめました$/.exec(t); if (m) prey.set(m[1], (prey.get(m[1]) ?? 0) + 1); else if (!r.built || t.startsWith('🔥') || !/が、.+(を建てました|を作りました|を建て終わりました)$|ができました$/.test(t)) news.push(t); }
  if (prey.size) news.push(`🏹 狩りの獲物：${[...prey.keys()].join('・')}`); const plus: Record<string, number> = {}, minus: Record<string, number> = {}; let kcal = 0;
  for (const i of new Set([...Object.keys(r.got), ...Object.keys(r.ate), ...Object.keys(r.used)])) { const n = (r.got[i] ?? 0) - (r.ate[i] ?? 0) - (r.used[i] ?? 0); if (n > 0) plus[i] = n; else if (n < 0) minus[i] = -n; if (!ITEMS[i]?.food?.rawRisk) kcal += foodKcal(i) * n; }
  return { news, plus, minus, days: kcal / 2000 / Math.max(1, pop) };
}
export const gotText = (o: Record<string, number>, max = 12) => { const l = Object.entries(o).filter(([i]) => ITEMS[i]).sort((a, b) => b[1] - a[1]) as Loot; return lootText(l.slice(0, max)) + (l.length > max ? `・ほか${l.length - max}種類` : ''); };
