// 村と、住んでいる仲間の仕事（画面を使わない）。食べ物も材料も無から作らない：
// 実際の草木・畑・しとめた動物から取り、物置に入れる。段階・腕前・当たりやすさは、今までの冒険のまま
import type { Vec3 } from '@et/sim/cubesphere';
import { ITEMS, type Nutrition } from '@et/game/data';
import { DISHES } from '@et/game/cooking';
import { cropKcal, harvestOf, likes, poured } from './soil';
import { CROPS, VILLAGE_R, villageStage } from '@et/game/village';
import { bagAdd, eatFromBag, foodKcal, learn, skillOf, type Person } from '@et/game/people';
import { CABIN_LOGS, CABIN_STAGES, FIRE_RECIPE, HOUSES, MAX_FIRES, MAX_HOUSES, ROOF, isPen, type Camp, type Fire, type House } from './camp';
import { bladeIn } from './invent';
import { CORD_WAYS, digBonus, digger } from './craft';
import { fodderDays, fodderOf } from './keep';
import { SOGGY, type Kind, type Nature } from './nature';
import { toDir, type GeoPos } from '../world/geo';
import { givable, styleOf } from './weapons';

export type Work = 'gather' | 'farm' | 'hunt' | 'cook' | 'herd' | 'build';
export const WORKS: { id: Work; icon: string; name: string; note: string }[] = [
  { id: 'gather', icon: '🧺', name: '採集', note: '枝・草・木の実・石を集めて、物置に入れる' },
  { id: 'farm', icon: '🌱', name: '畑仕事', note: '物置の種を植え、水をやり、収穫する' },
  { id: 'hunt', icon: '🏹', name: '狩り', note: '近くのおとなしい動物を狩って、肉や皮を物置に入れる' },
  { id: 'herd', icon: '🐐', name: '牧畜', note: '囲いに物置のえさを入れ、卵を集める' },
  { id: 'cook', icon: '🍖', name: '料理', note: '物置の食材を、村の焚き火で料理する' },
  { id: 'build', icon: '🔨', name: '建築', note: '寝る所が足りなければ、物置の材料で建てる。作りかけの丸太の家も積む' },
];
/** 採集に行く広さ [m]。村の端から95 m先まで */ export const GATHER_R = VILLAGE_R + 95;
/** 計算と保存のための上限。ふだんは、寝床と食べ物の量で決まる。FREE_ROOM 人をこえると、寝床と蓄えが無いと増やせない */
export const MAX_RESIDENTS = 40, FREE_ROOM = 12;
const foodOk = (id: string) => foodKcal(id) > 0 && !ITEMS[id].food?.rawRisk;
export type Loot = [string, number][];
export interface Spring { id: string; k: Kind; at: Vec3 }
/** 同じ物をまとめる */ const add = (l: Loot): Loot => { const o: Record<string, number> = {}; for (const [i, n] of l) o[i] = (o[i] ?? 0) + n; return Object.entries(o); };
const say = (l: Loot) => l.map(([i, n]) => `${ITEMS[i].name}×${n}`).join('・');
export { say as lootText };

export class VillageWork {
  constructor(private camp: Camp, private nature: Pick<Nature, 'stock'> & { wet?: boolean }, private R: number, private rnd: () => number = Math.random) {}
  /** 集落の目標で、先に集めたい物 */ wish: Set<string> | null = null;
  /** 住民の分より多く用意しておく寝床（自動運営のとき）。来た人が、すぐ住めるように */ spare = 0;
  /** 自動運営が決めること。畑の数・屋根の下で寝られる人数・先に建てる物・採集のうち材料を探す割合 */ plots = 0; roofs = 0; /** 焚き火が無いので、作る（肉や魚を焼けないと、狩りも釣りもできない） */ hearth = false; /** 食べ物がとても足りないので、家は後回し */ lean = false; first: 'farm' | 'home' = 'home'; mix = 0.5;
  /** まいておく種。これより減らしては食べない */ keep: Record<string, number> = {};
  // だれかが引き受けた畑・建てる所。同じ所へ2人で行かない。時間がたったら、ほかの人が代わる
  private held = new Map<string, { who: string; until: number }>(); private none = new Map<string, number>();
  hold(id: string, who: string, min = 150) { const now = this.camp.now(); if (this.held.size > 300) for (const [k, h] of this.held) if (h.until < now) this.held.delete(k); this.held.set(id, { who, until: now + min * 1000 }); }
  drop(id: string) { this.held.delete(id); }
  private taken(id: string, who: string) { const h = this.held.get(id), now = this.camp.now(); return !!h && h.who !== who && h.until > now && h.until - now < 1e6; }
  private others(kind: string, who: string) { let n = 0; const now = this.camp.now(); for (const [k, h] of this.held) if (k.startsWith(`${kind}:`) && h.who !== who && h.until > now && h.until - now < 1e6) n++; return n; }
  /** その仕事は、しばらくできない（獲物がいない・建てる所がない など）。min [遊びの分] たったら、また試す */ rest(w: string, min = 240) { this.none.set(w, this.camp.now() + min * 1000); }
  resting(w: string) { const t = this.none.get(w) ?? 0, now = this.camp.now(); return t > now && t - now < 3e6; }
  /** 今回の採集で探す物を決める。食べ物と材料を交代で：近い木の実ばかり採って、少し遠い葉や枝が、いつまでも集まらないのを防ぐ */
  aim(r: number): (s: Spring) => boolean { const all = [...this.wish ?? []], m = all.filter(i => !foodKcal(i)), food = all.filter(i => foodKcal(i)), one = m.length && (r < this.mix || !food.length || this.resting('food')) ? [m[Math.floor(r < this.mix ? r / this.mix * m.length : (r * 97 % 1) * m.length)]] : food, set = new Set(one); this.seek = one === food && food.length ? 'food' : 'mats'; return s => this.wished(s, set); }
  /** aim で決めた探し物 */ seek: 'food' | 'mats' = 'mats';
  /** 探した物が、1つも無かった */ gone() { if (this.seek === 'food') this.rest('food', 120); }
  /** 樹皮や繊維を切る刃が、物置にあるか */ private blade() { return this.houses('storage').some(h => !!bladeIn(h.items ?? {})); }
  /** ほしい物が今採れるか */ wished(s: Spring, wish = this.wish) { const st = this.nature.stock(s.id, s.k), b = this.blade(); return !!wish && s.k.parts.some(q => (!q.blade || b) && wish.has(q.item) && st[q.item] >= 1); }
  get v() { return this.camp.village; }
  gap(a: GeoPos, b: Vec3) { const d = toDir(a); return Math.hypot(d[0] - b[0], d[1] - b[1], d[2] - b[2]) * this.R; }
  inside(p: GeoPos, r = VILLAGE_R) { return !!this.v && this.gap(p, toDir(this.v) as Vec3) <= r; }
  // 建物は動かないので、村の中心までの距離を覚えておく
  private far = new WeakMap<House, { lat: number; lon: number; v: GeoPos; vlat: number; vlon: number; m: number }>();
  private reach(h: House): number { const v = this.v; if (!v) return Infinity; let c = this.far.get(h); if (!c || c.v !== v || c.lat !== h.lat || c.lon !== h.lon || c.vlat !== v.lat || c.vlon !== v.lon) this.far.set(h, c = { lat: h.lat, lon: h.lon, v, vlat: v.lat, vlon: v.lon, m: this.gap(h, toDir(v) as Vec3) }); return c.m; }
  houses(kind?: House['kind']) { return this.camp.houses.filter(h => (!kind || h.kind === kind) && this.reach(h) <= VILLAGE_R); }
  /** 村の中心から r [m] までの建物。水辺の水車など、村の少し外の物も入る */ near(kind: House['kind'], r: number) { return this.camp.houses.filter(h => h.kind === kind && this.inside(h, r)); }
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
  private yieldOf(s: Spring, p: Person): { items: Loot; stock: Record<string, number> } { const stock = this.nature.stock(s.id, s.k), items: Loot = [], more = 1 + skillOf(p, 'gather'), b = this.blade(); for (const q of s.k.parts) { if ((q.blade && !b) || !ITEMS[q.item] || (this.nature.wet && SOGGY.has(q.item))) continue; const n = Math.min(Math.floor(stock[q.item]), Math.round((q.axe ? 1 : q.take) * more)); if (n > 0) { stock[q.item] -= n; items.push([q.item, n]); } } return { items, stock }; }
  worth(s: Spring, p: Person) { return this.yieldOf(s, p).items.length > 0; }
  /** ほかの人が向かっている草木は選ばない */ open(s: Spring, who: string) { return !this.taken(`s:${s.id}`, who); }
  /** 1回の採集で回る草木の数。手で持てる分で3か所。樹皮の入れ物かつぼがあると2つ、慣れると2つまでふえる */
  stops(p: Person) { return 3 + (['bark_container', 'ware', 'jar'].some(i => this.has(i)) ? 2 : 0) + Math.round(skillOf(p, 'gather') * 2); }
  /** はじめの草木から、25 m ずつ近い所をつないで、1回で回る道すじを決める。l：まわりの草木。ok：採りたい物か */
  round(first: Spring, p: Person, who: string, l: readonly Spring[], ok: (s: Spring) => boolean): Spring[] {
    const way = [first], dist = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) * this.R, near = l.map(s => ({ s, d: dist(s.at, first.at) })).filter(x => x.s.id !== first.id && x.d < 45).sort((a, b) => a.d - b.d).slice(0, 24).map(x => x.s);
    for (const n = this.stops(p); way.length < n;) { const at = way[way.length - 1].at, s = near.map(x => ({ x, d: dist(x.at, at) })).filter(q => q.d < 25 && !way.includes(q.x)).sort((a, b) => a.d - b.d).find(q => this.open(q.x, who) && ok(q.x) && this.worth(q.x, p))?.x; /* 近い順に調べ、見つかったらやめる */ if (!s) break; way.push(s); } for (const s of way) this.hold(`s:${s.id}`, who, 20); return way;
  }
  async gather(p: Person, s: Spring | Spring[], box: number): Promise<Loot | null> {
    const l = [s].flat(), pick = () => l.map(x => ({ id: x.id, ...this.yieldOf(x, p) })).filter(x => x.items.length), got = pick(); for (const x of l) this.drop(`s:${x.id}`); if (!got.length) return null; const sum = add(got.flatMap(x => x.items)), sign = (g: typeof got) => JSON.stringify(g.map(x => [x.id, x.items]));
    const ok = await this.trade([], sum, box, undefined, () => { const now = pick(); return sign(now) === sign(got) ? now.map(x => ({ id: x.id, stock: x.stock })) : false; }); if (!ok) return null; learn(p, 'gather', 0.003 + got.length * 0.001); return sum;
  }
  /** 畑ですること。suit：その土地で育つか。wet：水をくめる所が近いか。who：引き受ける人（ほかの人が向かっている畑は選ばない）。from：いちばん近い所から */
  farmJob(suit: (h: House, kind: string) => number, wet: boolean, who = '', from?: Vec3): { farm: House; act: 'reap' | 'water' | 'sow'; seed?: string } | null {
    const l = this.houses('farm').filter(h => !this.taken(`plot:${h.id}`, who)); if (from) l.sort((a, b) => this.gap(a, from) - this.gap(b, from)); const ripe = l.find(h => h.crop && h.crop.growth >= 1); if (ripe) return { farm: ripe, act: 'reap' }; const dry = l.find(h => this.thirsty(h)); if (dry && this.canWater(wet)) return { farm: dry, act: 'water' };
    const empty = l.find(h => !h.crop), seed = empty && this.seedFor(empty, suit); return seed ? { farm: empty, act: 'sow', seed } : null;
  }
  private thirsty(h: House) { return !!h.crop && h.crop.growth < 1 && h.crop.moist < likes(h.crop.kind)[0] && (h.wet ?? 0) < likes(h.crop.kind)[0]; }
  private canWater(wet: boolean) { return this.has('water_bark') || (wet && this.has('bark_container')); }
  /** 物置にある種のうち、食べ物がいちばんたくさん取れる作物 */
  private seedFor(h: House, suit: (h: House, kind: string) => number): string | null { return Object.keys(CROPS).filter(k => this.has(CROPS[k].seed, CROPS[k].seedN)).map(k => ({ k, s: suit(h, k) })).filter(x => x.s > 0).map(x => ({ k: x.k, v: x.s * (100 + cropKcal(x.k)) })).sort((a, b) => b.v - a.v)[0]?.k ?? null; }
  /** 畑の仕事の数：収穫・水やり・種まき */
  farmWork(suit: (h: House, kind: string) => number, wet: boolean): number { const l = this.houses('farm'), empty = l.filter(h => !h.crop); return l.filter(h => h.crop && h.crop.growth >= 1).length + (this.canWater(wet) ? l.filter(h => this.thirsty(h)).length : 0) + (empty.length && this.seedFor(empty[0], suit) ? empty.length : 0); }
  async farm(p: Person, j: NonNullable<ReturnType<VillageWork['farmJob']>>, box: number): Promise<Loot | true | null> {
    const id = j.farm.id, now = this.camp.houses.find(h => h.id === id); if (!now) return null; const c = now.crop, t = this.camp.now(); let ok = false, got: Loot | true = true; const set = (f: (h: House) => void) => (_: Fire[], l: House[]) => { const h = l.find(x => x.id === id); if (h) f(h); };
    if (j.act === 'reap') { if (!c || c.growth < 1) return null; const dig = digger(this.stock()); got = [[CROPS[c!.kind].seed, harvestOf(c!.kind, { soil: this.camp.soil(now), well: c!.well, tool: dig ? digBonus(dig) : 0, skill: skillOf(p, 'farm') })]]; ok = await this.trade([], got, box, set(h => { delete h.crop; })); }
    else if (j.act === 'water') { if (!c) return null; const w = this.has('water_bark'); ok = await this.trade(w ? [['water_bark', 1]] : [], w ? [['bark_container', 1]] : [], box, set(h => { if (h.crop) h.crop = { ...h.crop, moist: poured(h.crop.kind, h.crop.moist) }; })); }
    else { if (c || !j.seed) return null; const q = CROPS[j.seed]; ok = await this.trade([[q.seed, q.seedN]], [], box, set(h => { h.crop = { kind: j.seed!, growth: 0, moist: 0.6, at: t }; })); }
    this.drop(`plot:${id}`); if (!ok) return null; learn(p, 'farm', 0.004); return got;
  }
  /** 物置の材料で、直火で作れる料理。食べられる分がいちばん増える物から（生の肉や魚は、焼くと食べられる）。good：食べられる分が増える物だけ */
  dish(good = false): (typeof DISHES)[number] | null { const s = this.stock(), f = this.fire(); if (!f || !(f.lit || s.dry_grass > 0)) return null; const gain = (d: (typeof DISHES)[number]) => foodKcal(d.id) - Object.entries(d.ingredients).reduce((a, [i, n]) => a + (foodOk(i) ? foodKcal(i) * n! : 0), 0); return DISHES.filter(d => d.methods.includes('grill') && Object.entries(d.ingredients).every(([i, n]) => this.has(i, n! + this.seeds(i)))).map(d => ({ d, v: gain(d) })).filter(x => !good || x.v >= 60).sort((a, b) => b.v - a.v)[0]?.d ?? null; }
  /** 1回に火にかける数。3つから、慣れると6つまで。材料のある分だけ */
  batch(p: Person, d = this.dish()): number { let k = d ? 3 + Math.round(skillOf(p, 'cook') * 3) : 0; while (k > 1 && !Object.entries(d!.ingredients).every(([i, n]) => this.has(i, n! * k + this.seeds(i)))) k--; return k; }
  async cook(p: Person, box: number): Promise<Loot | null> {
    const d = this.dish(), f = this.fire(); if (!d || !f) return null; const k = this.batch(p, d), out: Loot = Object.entries(d.ingredients).map(([i, n]) => [i, n! * k]); let lit = f.lit, fuel = f.fuel; if (!lit) { out.push(['dry_grass', 1]); lit = true; fuel = Math.max(fuel, 30); } if (fuel < 60 && this.has('dry_branch', 1 + (out.find(o => o[0] === 'dry_branch')?.[1] ?? 0))) { out.push(['dry_branch', 1]); fuel += 40; }
    const made = Array.from({ length: k }, () => [this.rnd() < 0.6 + skillOf(p, 'cook') * 0.4 ? d.id : 'mixed_grill', 1] as [string, number]), got = add(made); if (!await this.trade(out, got, box, l => { const x = l.find(y => y.id === f.id); if (x) { x.lit = lit; x.fuel = fuel; } })) return null; learn(p, 'cook', 0.003 + k * 0.001); return got;
  }
  /** 囲いの仕事：卵のある囲い、えさが2日分を切った囲い（物置にえさがあるとき） */
  penJob(): House | null { const l = this.houses().filter(isPen); return l.find(h => (h.items?.egg ?? 0) > 0) ?? l.find(h => h.herd?.length && fodderDays(h) < 2 && fodderOf(h).some(i => this.has(i))) ?? null; }
  /** えさを8つまで入れ、卵を物置へ */
  async herd(p: Person, id: number, box: number): Promise<Loot | true | null> {
    const h = this.camp.houses.find(x => x.id === id && isPen(x)); if (!h) return null; const eggs = h.items?.egg ?? 0, put: Loot = eggs ? [['egg', eggs]] : [], out: Loot = []; let left = 8; if (fodderDays(h) < 2) for (const i of fodderOf(h)) { const n = Math.min(left, ...[Math.max(0, ...this.houses('storage').map(b => b.items?.[i] ?? 0))]); if (n > 0) { out.push([i, n]); left -= n; } if (!left) break; } if (!put.length && !out.length) return null;
    const ok = await this.trade(out, put, box, (_, l) => { const x = l.find(y => y.id === id); if (!x) return; const it = { ...x.items }; delete it.egg; for (const [i, n] of out) it[i] = (it[i] ?? 0) + n; x.items = it; }, () => (this.camp.houses.find(x => x.id === id)?.items?.egg ?? 0) === eggs ? [] : false); if (!ok) return null; learn(p, 'herd', 0.004); return eggs ? put : true;
  }
  /** 寝る所のうち、屋根の下の数 */ covered() { return this.houses().reduce((a, h) => a + (h.kind === 'shelter' || (h.kind === 'cabin' && h.stage === CABIN_STAGES) ? 2 : h.kind === 'bed' && h.hall !== undefined ? 1 : 0), 0); }
  /** 建築ですること：2人以上が寝る所に困っていれば小屋、1人なら寝床。自動運営では、屋根の下で寝られるまで小屋を、食べ物が足りるまで畑も作る。ひもが足りなければ、繊維・樹皮・枯れ草からよる。次に、作りかけの丸太の家 */
  buildJob(residents: number, who = ''): { act: 'hearth' } | { act: 'raise'; kind: 'bed' | 'shelter' | 'farm' } | { act: 'cord' } | { act: 'stack'; cabin: House } | null {
    if (this.hearth && !this.fire() && this.camp.fires.length < MAX_FIRES && !this.others('hearth', who) && !this.resting('hearth') && Object.entries(FIRE_RECIPE.need).every(([i, n]) => this.has(i, n))) return { act: 'hearth' };
    const can = (need: object, k = 1) => Object.entries(need).every(([i, n]) => this.has(i, (n as number) * k)); if (this.camp.houses.length < MAX_HOUSES) {
      const huts = this.others('shelter', who), plots = this.others('farm', who), farmNeed = this.bedNeed('farm') as Record<string, number>, more = this.plots > this.houses('farm').length + plots && !this.resting('farm'), plus = (a: Record<string, number>, b: Record<string, number>) => Object.fromEntries([...new Set([...Object.keys(a), ...Object.keys(b)])].map(i => [i, (a[i] ?? 0) + (b[i] ?? 0)]));
      // 後回しの物は、先に建てる物の材料をとっておけるときだけ
      const keep: Record<string, number> = more && this.first === 'farm' ? farmNeed : {}, home = (): ReturnType<VillageWork['buildJob']> => { if (this.lean) return null;
        const lack = residents + this.spare - this.beds().length - huts * 2 - this.others('bed', who), roof = this.roofs - this.covered() - huts * 2, hut = !this.resting('shelter'); if ((lack >= 2 || roof > 0) && hut) { const all = this.bedNeed('shelter'), { cord, ...rest } = all; if (can(all, huts + 1) && can(plus(all, keep))) return { act: 'raise', kind: 'shelter' }; if (can(plus(rest, keep)) && !this.has('cord', cord! * (huts + 1)) && this.cordWay()) return { act: 'cord' }; }
        return (this.roofs ? !hut && lack > this.spare : lack >= 1) && !this.resting('bed') && can(plus(this.bedNeed('bed'), keep)) ? { act: 'raise', kind: 'bed' } : null; // 自動運営では、屋根のある小屋を建てる。場所が無いときだけ寝床
      }, wantHut = this.first === 'home' && this.roofs > this.covered() + huts * 2 && !this.resting('shelter'), farm = (): ReturnType<VillageWork['buildJob']> => more && can(farmNeed, plots + 1) && (!wantHut || can(plus(farmNeed, this.bedNeed('shelter')))) ? { act: 'raise', kind: 'farm' } : null;
      const j = this.first === 'farm' ? farm() ?? home() : home() ?? farm(); if (j) return j;
    }
    const cabin = this.houses('cabin').find(h => (h.stage ?? 0) < CABIN_STAGES && can((h.stage ?? 0) < CABIN_LOGS ? { log: 1 } : ROOF)); return cabin ? { act: 'stack', cabin } : null;
  }
  /** 村で建てるときの材料。葉が足りなければ、枯れ草で屋根や敷き物を作る */
  private bedNeed(kind: 'bed' | 'shelter' | 'farm'): Record<string, number> { const { leaves = 0, ...rest } = HOUSES[kind].recipe.need as Record<string, number>; return !leaves ? rest : this.has('leaves', leaves) ? { leaves, ...rest } : { ...rest, dry_grass: leaves }; }
  /** これから建てる物の数：畑・小屋・寝床 */
  ahead(residents: number): { farm: number; shelter: number; bed: number } { const lack = residents + this.spare - this.beds().length, roof = this.roofs - this.covered(), hut = Math.max(0, Math.ceil(Math.max(lack >= 2 ? lack : 0, roof) / 2)); return { farm: this.resting('farm') ? 0 : Math.max(0, this.plots - this.houses('farm').length), shelter: this.resting('shelter') ? 0 : hut, bed: this.resting('bed') || (this.roofs ? !this.resting('shelter') : hut > 0) ? 0 : Math.max(0, lack) }; }
  /** 次に建てる物の材料で、足りない物とその数。top：何軒分まで先に集めるか */
  needs(residents: number, top = 3): Record<string, number> {
    if (this.camp.houses.length >= MAX_HOUSES) return {}; const s = this.stock(), a = this.ahead(residents), sum: Record<string, number> = {}, out: Record<string, number> = {};
    // 焚き火の材料は、いちばん先に集める
    if (this.hearth && !this.fire() && !this.resting('hearth')) { for (const [i, n] of Object.entries({ ...FIRE_RECIPE.need, dry_grass: 4 } as Record<string, number>)) if (n > (s[i] ?? 0)) out[i] = n - (s[i] ?? 0); if (Object.keys(out).length) return out; } for (const k of ['farm', 'shelter', 'bed'] as const) for (const [i, n] of Object.entries(this.bedNeed(k))) { const m = this.lean && k !== 'farm' ? 0 : Math.min(top, a[k]) * n; if (m) sum[i] = (sum[i] ?? 0) + m; }
    for (const [i, n] of Object.entries(sum)) { const m = n - (s[i] ?? 0); if (m <= 0) continue; if (i !== 'cord') out[i] = m; else if (!this.cordWay()) for (const [q, c] of CORD_WAYS.flatMap(w => Object.entries(w.need))) out[q] = Math.max(out[q] ?? 0, c! * m - (s[q] ?? 0)); } return Object.fromEntries(Object.entries(out).filter(x => x[1] > 0));
  }
  /** 物置の材料で建てる */
  /** 村に焚き火を作る */
  async kindle(p: Person, at: GeoPos, box: number): Promise<boolean> { if (this.fire() || this.camp.fires.length >= MAX_FIRES) return false; const id = Math.max(0, ...this.camp.fires.map(f => f.id)) + 1, ok = await this.trade(Object.entries(FIRE_RECIPE.need) as Loot, [], box, f => { f.push({ id, lat: at.lat, lon: at.lon, lit: false, fuel: 120 }); }); if (ok) learn(p, 'build', 0.004); return ok; }
  async raise(p: Person, kind: 'bed' | 'shelter' | 'farm', at: GeoPos, rot: number, box: number): Promise<boolean> { const ok = this.camp.houses.length < MAX_HOUSES && await this.trade(Object.entries(this.bedNeed(kind)) as Loot, [], box, (_, l) => { l.push({ id: Math.max(0, ...l.map(h => h.id)) + 1, kind, lat: at.lat, lon: at.lon, rot }); }); if (ok) learn(p, 'build', 0.004); return ok; }
  /** 物置の材料でできる、ひもの作り方 */
  private cordWay() { return CORD_WAYS.find(r => Object.entries(r.need).every(([i, n]) => this.has(i, n))); }
  async cord(p: Person, box: number) { const w = this.cordWay(), ok = !!w && await this.trade(Object.entries(w.need) as Loot, [['cord', 1]], box); if (ok) learn(p, 'build', 0.004); return ok; }
  /** 丸太の家を1つ進める。でき上がったら 'done' */
  async stack(p: Person, id: number, box: number): Promise<'on' | 'done' | null> {
    const now = () => this.camp.houses.find(h => h.id === id && h.kind === 'cabin')?.stage ?? CABIN_STAGES, s = now(); if (s >= CABIN_STAGES) return null; const ok = await this.trade(s < CABIN_LOGS ? [['log', 1]] : Object.entries(ROOF) as Loot, [], box, (_, l) => { const h = l.find(x => x.id === id); if (h) h.stage = s + 1; }, () => now() === s ? [] : false); if (!ok) return null; learn(p, 'build', 0.004); return s + 1 === CABIN_STAGES ? 'done' : 'on';
  }
  /** 解体した獲物を物置に入れる */
  async bring(loot: Loot, box: number) { const a = this.bow()?.ammo, out: Loot = a ? [[a, 1]] : []; return await this.trade(out, loot, box) || (a && await this.trade([], loot, box)) ? loot : null; }
  /** 狩りに借りて行ける弓など。矢があるときだけ。しとめるたびに、矢を1本使う */
  bow(): { id: string; ammo: string } | null { const s = this.stock(); return givable(s).map(id => ({ id, S: styleOf(id) })).filter(x => !x.S.close && x.S.flies && x.S.flies !== 'spear' && s[x.S.flies] > 0).sort((a, b) => b.S.aim - a.S.aim).map(x => ({ id: x.id, ammo: x.S.flies! }))[0] ?? null; }
  /** 来た人に出す、食べ物1食分。いちばん多くある物から */ async meal(): Promise<boolean> { const s = this.stock(), e = Object.keys(s).filter(i => foodOk(i) && foodKcal(i) > 0 && s[i] - Math.ceil(400 / foodKcal(i)) > this.seeds(i)).sort((a, b) => s[b] * foodKcal(b) - s[a] * foodKcal(a))[0], b = this.box(); return !!e && !!b && await this.trade([[e, Math.ceil(400 / foodKcal(e))]], [], b.id); }
  /** その食べ物を、食べずに種としてとっておく数。食べる物がほかに無いときだけ、食べてしまう */ seeds(i: string) { return this.keep[i] ?? 0; }
  /** おなかがすいたら、物置の食べ物を1つ食べる。生肉は食べない */
  async eat(p: Person): Promise<string | null> { const e = Object.keys(this.stock()).filter(foodOk).sort((a, b) => foodKcal(b) - foodKcal(a))[0], b = this.box(); if (!e || !b || !await this.trade([[e, 1]], [], b.id)) return null; bagAdd(p, e, 1); eatFromBag(p); return e; }
  /** 寝る所の数：寝床1、小屋と丸太の家は2。屋根の下が先 */
  beds(): { id: number; at: GeoPos }[] { return this.houses().sort((a, b) => +(a.kind === 'bed' && a.hall === undefined) - +(b.kind === 'bed' && b.hall === undefined)).flatMap(h => Array.from({ length: h.kind === 'bed' ? 1 : h.kind === 'shelter' || (h.kind === 'cabin' && h.stage === CABIN_STAGES) ? 2 : 0 }, () => ({ id: h.id, at: { lat: h.lat, lon: h.lon } }))); }
  stage(residents: number) { return villageStage(1 + residents, this.houses().filter(h => h.kind !== 'fence').length + this.camp.fires.filter(f => this.inside(f)).length); }
  /** 物置の食べ物は、何日分か（1人1日 2000 kcal） */
  days(residents: number) { return Object.entries(this.stock()).filter(([i]) => foodOk(i)).reduce((a, [i, n]) => a + (this.camp.foodOf(i) as Nutrition).kcal * n, 0) / (2000 * (1 + residents)); }
}
