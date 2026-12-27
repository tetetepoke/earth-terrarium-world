// 村と、住んでいる仲間の仕事（画面を使わない）。食べ物も材料も無から作らない：
// 実際の草木・畑・しとめた動物から取り、物置に入れる。段階・腕前・当たりやすさは、今までの冒険のまま
import type { Vec3 } from '@et/sim/cubesphere';
import { ITEMS, type Nutrition } from '@et/game/data';
import { DISHES } from '@et/game/cooking';
import { CROPS, VILLAGE_R, villageStage } from '@et/game/village';
import { bagAdd, eatFromBag, foodKcal, learn, skillOf, type Person } from '@et/game/people';
import { CABIN_LOGS, CABIN_STAGES, HOUSES, MAX_HOUSES, ROOF, isPen, type Camp, type Fire, type House } from './camp';
import { CORD_WAYS } from './craft';
import { fodderDays, fodderOf } from './keep';
import { SOGGY, type Kind, type Nature } from './nature';
import { toDir, type GeoPos } from '../world/geo';

export type Work = 'gather' | 'farm' | 'hunt' | 'cook' | 'herd' | 'build';
export const WORKS: { id: Work; icon: string; name: string; note: string }[] = [
  { id: 'gather', icon: '🧺', name: '採集', note: '枝・草・木の実・石を集めて、物置に入れる' },
  { id: 'farm', icon: '🌱', name: '畑仕事', note: '物置の種を植え、水をやり、収穫する' },
  { id: 'hunt', icon: '🏹', name: '狩り', note: '近くのおとなしい動物を狩る。あなたが村にいる間だけ' },
  { id: 'herd', icon: '🐐', name: '牧畜', note: '囲いに物置のえさを入れ、卵を集める' },
  { id: 'cook', icon: '🍖', name: '料理', note: '物置の食材を、村の焚き火で料理する' },
  { id: 'build', icon: '🔨', name: '建築', note: '寝る所が足りなければ、物置の材料で建てる。作りかけの丸太の家も積む' },
];
export const MAX_RESIDENTS = 8;
/** 留守の間の仕事は、遊びの1時間に1回と数え、1人12回まで */
export const TRIP_MIN = 60, MAX_TRIPS = 12;
const foodOk = (id: string) => foodKcal(id) > 0 && !ITEMS[id].food?.rawRisk;
export type Loot = [string, number][];
export interface Spring { id: string; k: Kind; at: Vec3 }
const say = (l: Loot) => l.map(([i, n]) => `${ITEMS[i].name}×${n}`).join('・');
export { say as lootText };

export class VillageWork {
  constructor(private camp: Camp, private nature: Pick<Nature, 'stock'> & { wet?: boolean }, private R: number, private rnd: () => number = Math.random) {}
  get v() { return this.camp.village; }
  gap(a: GeoPos, b: Vec3) { const d = toDir(a); return Math.hypot(d[0] - b[0], d[1] - b[1], d[2] - b[2]) * this.R; }
  inside(p: GeoPos, r = VILLAGE_R) { return !!this.v && this.gap(p, toDir(this.v) as Vec3) <= r; }
  houses(kind?: House['kind']) { return this.camp.houses.filter(h => (!kind || h.kind === kind) && this.inside(h)); }
  fire(): Fire | null { return this.camp.fires.filter(f => this.inside(f)).sort((a, b) => +b.lit - +a.lit)[0] ?? null; }
  /** いちばん近い物置 */
  box(from?: Vec3): House | null { return this.houses('storage').sort((a, b) => from ? this.gap(a, from) - this.gap(b, from) : a.id - b.id)[0] ?? null; }
  has(id: string, n = 1) { return this.houses('storage').some(h => (h.items?.[id] ?? 0) >= n); }
  stock(): Record<string, number> { const o: Record<string, number> = {}; for (const h of this.houses('storage')) for (const [i, n] of Object.entries(h.items ?? {})) o[i] = (o[i] ?? 0) + n; return o; }
  /** 物置から出し入れして保存する。足りなければ何もしない。taken：採った草木の残り */
  private trade(out: Loot, put: Loot, box: number, live?: (f: Fire[], h: House[]) => void, taken: () => { id: string; stock: Record<string, number> }[] | false = () => []) {
    const ids = this.houses('storage').map(h => h.id); const plan = () => { const left = new Map(this.camp.houses.filter(h => ids.includes(h.id)).map(h => [h.id, { ...h.items }])); for (const [i, n] of out) { const e = [...left.values()].find(o => (o[i] ?? 0) >= n); if (!e) return null; if (!(e[i] -= n)) delete e[i]; } const b = left.get(box); if (!b) return null; for (const [i, n] of put) b[i] = (b[i] ?? 0) + n; return left; };
    let next: ReturnType<typeof plan> = null; return this.camp.op(() => { next = plan(); return next ? taken() : false; }, (_, f, h) => { for (const x of h) { const n = next!.get(x.id); if (n) x.items = { ...n }; } live?.(f, h); });
  }
  /** 刃物なしで採れる物。木材は1つずつ。腕がよいと多く採れる（2倍まで） */
  private yieldOf(s: Spring, p: Person): { items: Loot; stock: Record<string, number> } { const stock = this.nature.stock(s.id, s.k), items: Loot = [], more = 1 + skillOf(p, 'gather'); for (const q of s.k.parts) { if (q.blade || !ITEMS[q.item] || (this.nature.wet && SOGGY.has(q.item))) continue; const n = Math.min(Math.floor(stock[q.item]), Math.round((q.axe ? 1 : q.take) * more)); if (n > 0) { stock[q.item] -= n; items.push([q.item, n]); } } return { items, stock }; }
  worth(s: Spring, p: Person) { return this.yieldOf(s, p).items.length > 0; }
  async gather(p: Person, s: Spring, box: number): Promise<Loot | null> { let got = this.yieldOf(s, p); if (!got.items.length) return null; const ok = await this.trade([], got.items, box, undefined, () => { const now = this.yieldOf(s, p); return JSON.stringify(now.items) === JSON.stringify(got.items) ? [{ id: s.id, stock: now.stock }] : false; }); if (!ok) return null; learn(p, 'gather', 0.004); return got.items; }
  /** 畑ですること。suit：その土地で育つか。wet：水をくめる所が近いか */
  farmJob(suit: (h: House, kind: string) => number, wet: boolean): { farm: House; act: 'reap' | 'water' | 'sow'; seed?: string } | null {
    const l = this.houses('farm'), ripe = l.find(h => h.crop && h.crop.growth >= 1); if (ripe) return { farm: ripe, act: 'reap' }; const dry = l.find(h => h.crop && h.crop.growth < 1 && h.crop.moist < 0.4); if (dry && (this.has('water_bark') || (wet && this.has('bark_container')))) return { farm: dry, act: 'water' };
    const empty = l.find(h => !h.crop); if (!empty) return null; const seed = Object.keys(CROPS).filter(k => this.has(CROPS[k].seed, CROPS[k].seedN)).map(k => ({ k, s: suit(empty, k) })).filter(x => x.s > 0).sort((a, b) => b.s - a.s)[0]; return seed ? { farm: empty, act: 'sow', seed: seed.k } : null;
  }
  async farm(p: Person, j: NonNullable<ReturnType<VillageWork['farmJob']>>, box: number): Promise<Loot | true | null> {
    const id = j.farm.id, now = this.camp.houses.find(h => h.id === id); if (!now) return null; const c = now.crop; let ok = false, got: Loot | true = true; const set = (f: (h: House) => void) => (_: Fire[], l: House[]) => { const h = l.find(x => x.id === id); if (h) f(h); };
    if (j.act === 'reap') { if (!c || c.growth < 1) return null; got = [[CROPS[c.kind].seed, CROPS[c.kind].yieldN]]; ok = await this.trade([], got, box, set(h => { delete h.crop; })); }
    else if (j.act === 'water') { if (!c) return null; const w = this.has('water_bark'); ok = await this.trade(w ? [['water_bark', 1]] : [], w ? [['bark_container', 1]] : [], box, set(h => { if (h.crop) h.crop = { ...h.crop, moist: 1 }; })); }
    else { if (c || !j.seed) return null; const q = CROPS[j.seed]; ok = await this.trade([[q.seed, q.seedN]], [], box, set(h => { h.crop = { kind: j.seed!, growth: 0, moist: 0.6, at: this.camp.now() }; })); }
    if (!ok) return null; learn(p, 'farm', 0.004); return got;
  }
  /** 物置の材料で、直火で作れる料理。材料の多い物から */
  dish(): (typeof DISHES)[number] | null { const s = this.stock(), f = this.fire(); if (!f || !(f.lit || s.dry_grass > 0)) return null; const size = (d: (typeof DISHES)[number]) => Object.values(d.ingredients).reduce((a: number, n) => a + (n ?? 0), 0); return [...DISHES].filter(d => d.methods.includes('grill') && Object.entries(d.ingredients).every(([i, n]) => this.has(i, n!))).sort((a, b) => size(b) - size(a))[0] ?? null; }
  async cook(p: Person, box: number): Promise<Loot | null> {
    const d = this.dish(), f = this.fire(); if (!d || !f) return null; const out: Loot = Object.entries(d.ingredients).map(([i, n]) => [i, n!]); let lit = f.lit, fuel = f.fuel; if (!lit) { out.push(['dry_grass', 1]); lit = true; fuel = Math.max(fuel, 30); } if (fuel < 60 && this.has('dry_branch', 1 + (out.find(o => o[0] === 'dry_branch')?.[1] ?? 0))) { out.push(['dry_branch', 1]); fuel += 40; }
    const made = this.rnd() < 0.6 + skillOf(p, 'cook') * 0.4 ? d.id : 'mixed_grill', got: Loot = [[made, 1]]; if (!await this.trade(out, got, box, l => { const x = l.find(y => y.id === f.id); if (x) { x.lit = lit; x.fuel = fuel; } })) return null; learn(p, 'cook', 0.004); return got;
  }
  /** 囲いの仕事：卵のある囲い、えさが2日分を切った囲い（物置にえさがあるとき） */
  penJob(): House | null { const l = this.houses().filter(isPen); return l.find(h => (h.items?.egg ?? 0) > 0) ?? l.find(h => h.herd?.length && fodderDays(h) < 2 && fodderOf(h).some(i => this.has(i))) ?? null; }
  /** えさを8つまで入れ、卵を物置へ */
  async herd(p: Person, id: number, box: number): Promise<Loot | true | null> {
    const h = this.camp.houses.find(x => x.id === id && isPen(x)); if (!h) return null; const eggs = h.items?.egg ?? 0, put: Loot = eggs ? [['egg', eggs]] : [], out: Loot = []; let left = 8; if (fodderDays(h) < 2) for (const i of fodderOf(h)) { const n = Math.min(left, ...[Math.max(0, ...this.houses('storage').map(b => b.items?.[i] ?? 0))]); if (n > 0) { out.push([i, n]); left -= n; } if (!left) break; } if (!put.length && !out.length) return null;
    const ok = await this.trade(out, put, box, (_, l) => { const x = l.find(y => y.id === id); if (!x) return; const it = { ...x.items }; delete it.egg; for (const [i, n] of out) it[i] = (it[i] ?? 0) + n; x.items = it; }, () => (this.camp.houses.find(x => x.id === id)?.items?.egg ?? 0) === eggs ? [] : false); if (!ok) return null; learn(p, 'herd', 0.004); return eggs ? put : true;
  }
  /** 留守の間に建った物の名前 */
  raised: string[] = [];
  /** 建築ですること：2人以上が寝る所に困っていれば小屋、1人なら寝床。ひもが足りなければ、繊維・樹皮・枯れ草からよる。次に、作りかけの丸太の家 */
  buildJob(residents: number): { act: 'raise'; kind: 'bed' | 'shelter' } | { act: 'cord' } | { act: 'stack'; cabin: House } | null {
    const lack = residents - this.beds().length, can = (need: object) => Object.entries(need).every(([i, n]) => this.has(i, n as number)); if (this.camp.houses.length < MAX_HOUSES) {
      if (lack >= 2) { const { cord, ...rest } = HOUSES.shelter.recipe.need; if (can(HOUSES.shelter.recipe.need)) return { act: 'raise', kind: 'shelter' }; if (can(rest) && !this.has('cord', cord!) && this.cordWay()) return { act: 'cord' }; } if (lack >= 1 && can(HOUSES.bed.recipe.need)) return { act: 'raise', kind: 'bed' };
    }
    const cabin = this.houses('cabin').find(h => (h.stage ?? 0) < CABIN_STAGES && can((h.stage ?? 0) < CABIN_LOGS ? { log: 1 } : ROOF)); return cabin ? { act: 'stack', cabin } : null;
  }
  /** 物置の材料で建てる */
  async raise(p: Person, kind: 'bed' | 'shelter', at: GeoPos, rot: number, box: number): Promise<boolean> { const ok = this.camp.houses.length < MAX_HOUSES && await this.trade(Object.entries(HOUSES[kind].recipe.need) as Loot, [], box, (_, l) => { l.push({ id: Math.max(0, ...l.map(h => h.id)) + 1, kind, lat: at.lat, lon: at.lon, rot }); }); if (ok) learn(p, 'build', 0.004); return ok; }
  /** 物置の材料でできる、ひもの作り方 */
  private cordWay() { return CORD_WAYS.find(r => Object.entries(r.need).every(([i, n]) => this.has(i, n))); }
  async cord(p: Person, box: number) { const w = this.cordWay(), ok = !!w && await this.trade(Object.entries(w.need) as Loot, [['cord', 1]], box); if (ok) learn(p, 'build', 0.004); return ok; }
  /** 丸太の家を1つ進める。でき上がったら 'done' */
  async stack(p: Person, id: number, box: number): Promise<'on' | 'done' | null> {
    const now = () => this.camp.houses.find(h => h.id === id && h.kind === 'cabin')?.stage ?? CABIN_STAGES, s = now(); if (s >= CABIN_STAGES) return null; const ok = await this.trade(s < CABIN_LOGS ? [['log', 1]] : Object.entries(ROOF) as Loot, [], box, (_, l) => { const h = l.find(x => x.id === id); if (h) h.stage = s + 1; }, () => now() === s ? [] : false); if (!ok) return null; learn(p, 'build', 0.004); return s + 1 === CABIN_STAGES ? 'done' : 'on';
  }
  /** 解体した獲物を物置に入れる */
  async bring(loot: Loot, box: number) { return await this.trade([], loot, box) ? loot : null; }
  /** おなかがすいたら、物置の食べ物を1つ食べる。生肉は食べない */
  async eat(p: Person): Promise<string | null> { const e = Object.keys(this.stock()).filter(foodOk).sort((a, b) => foodKcal(b) - foodKcal(a))[0], b = this.box(); if (!e || !b || !await this.trade([[e, 1]], [], b.id)) return null; bagAdd(p, e, 1); eatFromBag(p); return e; }
  /** 寝る所の数：寝床1、小屋と丸太の家は2 */
  beds(): { id: number; at: GeoPos }[] { return this.houses().flatMap(h => Array.from({ length: h.kind === 'bed' ? 1 : h.kind === 'shelter' || (h.kind === 'cabin' && h.stage === CABIN_STAGES) ? 2 : 0 }, () => ({ id: h.id, at: { lat: h.lat, lon: h.lon } }))); }
  stage(residents: number) { return villageStage(1 + residents, this.houses().filter(h => h.kind !== 'fence').length + this.camp.fires.filter(f => this.inside(f)).length); }
  /** 物置の食べ物は、何日分か（1人1日 2000 kcal） */
  days(residents: number) { return Object.entries(this.stock()).filter(([i]) => foodOk(i)).reduce((a, [i, n]) => a + (this.camp.foodOf(i) as Nutrition).kcal * n, 0) / (2000 * (1 + residents)); }
  /** 留守の間の仕事を、まとめて進める。springs：村のまわりの草木 */
  async catchUp(folk: Person[], springs: () => Spring[], suit: (h: House, kind: string) => number, wet: boolean, spot: (kind: 'bed' | 'shelter') => { at: GeoPos; rot: number } | null = () => null): Promise<Record<string, number>> {
    this.raised = []; const v = this.v, out: Record<string, number> = {}; if (!v) return out; const trips = Math.min(MAX_TRIPS, Math.floor((this.camp.now() - v.seen) / 60000 * 60 / TRIP_MIN * (16 / 24))); await this.camp.watch(); if (trips < 1) return out;
    for (let i = 0; i < trips; i++) for (const p of folk) {
      const b = this.box(); if (!b) return out; let got: Loot | true | null = null;
      if (p.job === 'gather') { const l = springs().filter(s => this.worth(s, p)), s = l[Math.floor(this.rnd() * l.length)]; if (s) got = await this.gather(p, s, b.id); } else if (p.job === 'farm') { const j = this.farmJob(suit, wet); if (j) got = await this.farm(p, j, b.id); } else if (p.job === 'herd') { const h = this.penJob(); if (h) got = await this.herd(p, h.id, b.id); } else if (p.job === 'cook') got = await this.cook(p, b.id); else if (p.job === 'build') { const j = this.buildJob(folk.length); if (j?.act === 'raise') { const s = spot(j.kind); if (s && await this.raise(p, j.kind, s.at, s.rot, b.id)) this.raised.push(HOUSES[j.kind].name); } else if (j?.act === 'cord') await this.cord(p, b.id); else if (j && await this.stack(p, j.cabin.id, b.id) === 'done') this.raised.push(HOUSES.cabin.name); }
      if (Array.isArray(got)) for (const [k, n] of got) out[k] = (out[k] ?? 0) + n;
    }
    return out;
  }
}
