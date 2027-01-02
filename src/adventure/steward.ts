// 集落の自動運営（画面を使わない）。備蓄の目標と今の在庫をくらべ、足りない物から順に、「おまかせ」の仲間へ仕事をふり分ける。
// 仕事そのものは、遊ぶ人が頼むのと同じ指示（orders.ts）と村の仕事（village.ts）。ここでは、だれが何をするかを決めるだけ
import type { Vec3 } from '@et/sim/cubesphere';
import { ITEMS } from '@et/game/data';
import { foodKcal } from '@et/game/people';
import { toDir, toGeo } from '../world/geo';
import type { WorldStore } from '../world/store';
import type { Order } from './order-save';
import { freshGoals, type Goals } from './order-save';
import type { Foreman } from './orders';
import { apt } from './orders';
import type { Folk, People } from './people';
import { DUG, amountOf, type Step } from './planner';
import { DIGGERS } from './dig-tools';
import { HOUSES, type House, type HouseKind, CABIN_LOGS, CABIN_STAGES, ROOF } from './camp';
import { GRIST, MACHINES, MAKES, isMach, type Mach } from './machines';
import { isRod } from './fish';
import { isAxe } from './invent';
import { CROPS } from '@et/game/village';
import { bestCrop, plotsFor, spareFor, supports, teams } from './plan';
import type { Place, Sites } from './scout';
import { MAX_RESIDENTS, type VillageWork, type Work } from './village';
/** ためておきたい食べ物 [日分]。目標（はじめは3日分）は最低の線で、手があればここまでためる */ const AIM = 7;
/** 食べ物が足りない間も続ける、道具づくり */ const FOODWORK = new Set(['bark_container', 'rod_wood', 'flour']);
/** 余裕のあるときに集めておく材料と、1人あたりの数 */ const RESERVE: [string, number][] = [['branch', 1.5], ['dry_grass', 2], ['dry_branch', 1], ['stone', 0.5]];
/** みんなの分が足りて、ほとんどの人が休んでいる間は、考え直すのもゆっくり [遊びの分] */ const CALM = 12;
/** 考え直す間 [遊びの分]。1回に頼む数の限り */ const EVERY = 3, BATCH = 20;
export interface StewardHost { store: WorldStore; foreman: Foreman; hamlet: VillageWork; people: People; now(): number; /** 切ってよい木のある所 */ grove(from: Vec3): Pick<Order, 'lat' | 'lon' | 'rot' | 'w' | 'h'> | null; suit(h: never, kind: string): number; wet(): boolean; /** 畑の場所の、気温・育ちやすさ・土のよさ */ field?(h: House | null, kind: string): { tempC: number; suit: number; soil: number }; /** まわりの草木から採れる物 */ wild?(): Set<string>; /** 歩いて行ける水ぎわ */ shore?(): Vec3 | null; /** 炉・水車・機械小屋を建てる所。無ければ、建てない */ sites?: Pick<Sites, 'wheel' | 'mill' | 'cogs'> & { furnace(): Place | null; bench?(): Place | null; cabin?(): Place | null }; oops(e: unknown): void }
const short = (i: string) => ITEMS[i].name.replace(/（.*）/, ''), foodOk = (i: string) => foodKcal(i) > 0 && !ITEMS[i].food?.rawRisk;
const VERB: Record<string, string> = { wood: '木を切っています', mine: '掘りに行っています', gather: '集めています', hunt: '狩りをしています', draw: '水をくんでいます', fish: '魚を釣っています' };
/** 建てる物：材料と場所、そのわけ */ interface Project { kind: HouseKind; at: Place; need: Record<string, number>; mach?: Mach; cogs?: number; name: string; why: string }
/** 機械を作るほどの量か。これより多く作るとき、人の手より機械がよい */ const WORTH: Record<Mach, number> = { saw: 15, forge: 8, grind: 6, pump: 6, blow: 1 };
/** 食べ物と家がそろったら、遊ぶ人の目標が無くても、自分たちで進める工房づくり。上から順に、まだ無い物を1つずつ。数は [基本, 1人あたり]。材料や場所が無ければ飛ばし、2日後にまた試す */
const GROW: { i: string; n: [number, number]; why: string }[] = [
  { i: 'workbench', n: [1, 0], why: '道具を作る場所' }, { i: 'stone_axe', n: [1, 0.05], why: '木を切る道具' }, { i: 'bark_container', n: [2, 0.1], why: '水や木の実を運ぶ入れ物' }, { i: 'stone_shovel', n: [1, 0], why: '畑を深く耕す道具' }, { i: 'bow', n: [1, 0], why: '狩りの道具' }, { i: 'arrow', n: [4, 0.2], why: '狩りの道具' },
  { i: 'cabin', n: [1, 0.06], why: 'じょうぶな家' }, { i: 'charcoal', n: [6, 0], why: '熱い火の燃料' }, { i: 'hammer', n: [1, 0], why: '金属をたたく道具' }, { i: 'stone_anvil', n: [1, 0], why: '金属をたたく台' }, { i: 'copper_bar', n: [2, 0], why: '金属の道具のもと' }
];
const PLACES = new Set(['workbench', 'cabin']);
export class Steward {
  goals: Goals; /** 目標ごとの、今のようす。'food' と物の名前 */ readonly say = new Map<string, string>(); private at = 0; private busy = false; /** 食べ物が足りず、工房を休んでいるか */ private tight = false; private day = -1; /** この土地で育つ、食べられる作物 */ private sown: string[] = []; private calm = false; private crop: { t: number; v: ReturnType<typeof bestCrop> } | null = null; private seeds = new Set<string>(); private noFish = 0; /** 食べ物と住まいに余裕があり、住む人を集めているか */ calling = false; /** しばらく飛ばす工房づくり */ private later = new Map<string, number>(); private grown: (typeof GROW)[number] | null = null;
  constructor(private h: StewardHost) { const g = structuredClone(h.store.goals ?? freshGoals()); this.goals = g.all ? g : { ...g, on: true, food: Math.max(3, g.food), all: true }; }
  /** 住民を、全員「おまかせ」にする。遊ぶ人が仕事を決めた人（own）は、そのまま */
  enlist() { if (this.goals.on && this.goals.all) for (const f of this.h.people.residents) if (!f.p.auto && !f.p.own) f.p.auto = true; }
  /** 目標を変えて保存する */
  async set(f: (g: Goals) => void) { const g = structuredClone(this.goals); f(g); g.want = g.want.filter(w => w[1] > 0); if (await this.h.store.change(q => { q.goals = g; return []; }, this.h.now())) { this.goals = g; this.at = 0; } }
  /** 自分で仕事を決める仲間 */ get crew() { return this.h.people.residents.filter(f => f.p.auto); }
  private free(f: Folk) { return !this.h.foreman.held(f); }
  private job(f: Folk, w: Work | null) { if (f.p.job !== w) { f.p.job = w as never; f.throwAt = 0; f.helpAt = 0; } }
  /** 備蓄の目標のために、いま建てるとよい物を1つ選ぶ。lacks：足りない物と、そのわけ */
  private project(lacks: { i: string; n: number; step?: Step }[], days: number): Project | string | null {
    const h = this.h, X = h.sites, v = h.hamlet.v!, G = this.goals; if (!X || G.still || !lacks.length && days >= G.food && !PLACES.has(this.grown?.i ?? '')) return null; const all = h.hamlet.houses(), P = h.foreman.placeOf(v), stock = h.hamlet.stock();
    if (this.grown?.i === 'cabin') { const on = all.find(o => o.kind === 'cabin' && (o.stage ?? 0) < CABIN_STAGES), at = on ? { lat: on.lat, lon: on.lon, rot: on.rot } : X.cabin?.(), logs = Math.max(0, CABIN_LOGS - (on?.stage ?? 0)); if (at) return { kind: 'cabin', at, need: { ...ROOF, ...(logs && { log: logs }) } as Record<string, number>, name: '丸太の家', why: 'じょうぶな家に住むため' }; this.later.set('cabin', h.now() / 1000 + 2880); return null; }
    if (this.grown?.i === 'workbench') { const at = X.bench?.(); if (at) return { kind: 'workbench', at, need: HOUSES.workbench.recipe.need as Record<string, number>, name: '作業台', why: '道具を作るため' }; this.later.set('workbench', h.now() / 1000 + 2880); return null; }
    if (lacks.some(x => x.step?.do === 'lack' && x.step.item === 'furnace') && !P.furnace) { const at = X.furnace(); return at ? { kind: 'furnace', at, need: HOUSES.furnace.recipe.need as Record<string, number>, name: '炉', why: '精錬するため' } : '炉を建てる平らな所が、村にありません'; }
    const mills = this.around('mill'), has = (m: Mach) => mills.some(o => o.mach === m), many = (m: Mach) => lacks.reduce((a, x) => a + amountOf(x.i, x.n, MAKES[m]!, P), 0), grist = GRIST.reduce((a, i) => a + (stock[i] ?? 0), 0);
    const list = (['saw', 'forge', 'grind', 'pump'] as Mach[]).filter(m => !has(m) && (many(m) >= WORTH[m] || (m === 'grind' && days < G.food && grist >= 20 && !!h.hamlet.fire()) || (m === 'pump' && all.filter(o => o.kind === 'farm' && !((o.wet ?? 0) > 0)).length >= 2))); if (P.furnace && !P.wind && !has('blow') && lacks.some(x => x.step?.do === 'lack' && x.step.item === 'heat')) list.unshift('blow'); if (!list.length) return null; const m = list[0], M = MACHINES[m];
    const wheels = this.around('waterwheel'), empty = mills.find(o => !isMach(o.mach) && X.cogs(o, m) !== null), why = `${M.name}を動かすため`;
    if (empty) { const cogs = X.cogs(empty, m)!; return { kind: 'mill', at: { lat: empty.lat, lon: empty.lon, rot: empty.rot }, need: { ...M.need, ...(cogs && { gear: cogs * 2 }) }, mach: m, cogs, name: M.name, why: '仕事を速くするため' }; }
    const spot = wheels.length ? X.mill(m) : null; if (spot) return { kind: spot.kind, at: spot, need: HOUSES[spot.kind].recipe.need as Record<string, number>, name: HOUSES[spot.kind].name, why }; if (wheels.length > 2) return null;
    const w = X.wheel(); return w === undefined ? '水車を建てる水辺を探しています' : w ? { kind: 'waterwheel', at: w, need: HOUSES.waterwheel.recipe.need as Record<string, number>, name: '水車', why } : null;
  }
  /** 村と、そのまわりの建物 */ private around(k: HouseKind): House[] { return this.h.hamlet.near(k, 110); }
  /** 水やりの入れ物や釣り竿のために、いま作っている途中の物（石の刃・ひもなど）。食べ物が足りなくても、やめない */ private vital = new Set<string>(); private rodless = false; private sea: { t: number; at: { lat: number; lon: number } } | null = null;
  /** 釣りのできる水辺と、今釣れる場所の数 */
  private pool(): { at: { lat: number; lon: number }; n: number } | null {
    const h = this.h, v = h.hamlet.v!, t = h.now() / 1000, count = (p: { lat: number; lon: number }) => h.foreman.banks(toDir(p) as Vec3).filter(b => b.left > 3 && b.fish.length).length; if (!this.sea || Math.abs(t - this.sea.t) > 1440) { const c = h.shore?.(); this.sea = { t, at: c && !h.foreman.banks(toDir(v) as Vec3).length ? toGeo(c) : { lat: v.lat, lon: v.lon } }; } const n = count(this.sea.at); return n ? { at: this.sea.at, n } : null;
  }
  /** 時間がたっていたら、仕事をふり分ける */
  tick(force = false): Promise<void> { return this.busy ? force ? this.run.then(() => this.tick(true)) : this.run : this.run = this.share(force); }
  private run: Promise<void> = Promise.resolve();
  private async share(force: boolean): Promise<void> {
    const h = this.h, t = h.now() / 1000; if (this.busy || (!force && Math.abs(t - this.at) < (this.calm ? CALM : EVERY))) return; this.at = t; const H = h.hamlet, F = h.foreman, v = H.v, G = this.goals, autos = F.active.filter(o => o.auto); if (!v) return; this.busy = true;
    try {
      if (!G.on) { this.say.clear(); H.wish = null; H.spare = H.plots = H.roofs = 0; H.hearth = H.lean = false; H.keep = {}; H.mix = 0.5; this.calling = this.tight = false; for (const o of autos) await F.close(o.id); return; }
      this.enlist(); const all = this.crew, box = H.box(); this.say.clear(); if (!box) { this.say.set('food', '物置を建てると、自動運営が始まります'); return; } if (!all.length) this.say.set('food', '「おまかせ」の仲間がいません。下で選んでください');
      // ---- 集落全体のようす：ここで1回だけ計算して、ひとりひとりは、割り当てられた仕事をするだけ
      const pop = h.people.residents.length, s = H.stock(), days = H.days(pop), min = G.food, aim = min ? Math.max(AIM, min) : 0, suit = (o: House, k: string) => h.suit(o as never, k), farms = H.houses('farm').length, fire = !!H.fire(); this.tight = min > 0 && (days < Math.min(1.5, min) || (this.tight && days < Math.min(3, min)));
      const today = Math.floor(t / 1440); if (this.day !== today) { this.day = today; this.seeds = h.wild?.() ?? new Set(); }
      // 食べ物が足りない間は、工房・採鉱・設備の仕事を休み、手をあける（釣りと、畑や釣りの道具づくりは続ける）
      if (this.tight) for (const o of autos) if (!['fish', 'draw', 'wood'].includes(o.kind) && !FOODWORK.has(o.item ?? '') && !this.vital.has(o.item ?? '') && o.state !== 'done') await F.close(o.id);
      if (!this.crop || force || Math.abs(t - this.crop.t) > 60) this.crop = { t, v: bestCrop(k => { const q = CROPS[k].seed as string, own = H.houses('farm').some(o => o.crop?.kind === k); return own || (s[q] ?? 0) >= CROPS[k].seedN || this.seeds.has(q); }, k => h.field?.(null, k) ?? { tempC: 20, suit: suit(all[0] as never, k), soil: 1 }) }; if (this.crop.t === t) { for (const i of [...this.vital]) if (!F.active.some(o => o.auto && o.item === i)) this.vital.delete(i); this.sown = Object.keys(CROPS).filter(k => foodKcal(CROPS[k].seed) > 0 && bestCrop(q => q === k, q => h.field?.(null, q) ?? { tempC: 20, suit: suit(all[0] as never, q), soil: 1 })); } const crop = this.crop.v, build = !G.still;
      const grow = build && pop < MAX_RESIDENTS && days >= Math.max(5, min) ? Math.min(6, Math.ceil(pop * 0.2)) : 0, goal = build && min && crop ? plotsFor((1 + pop + grow) * (days < aim ? 1.2 : 1), crop.kcal, farms, all.length, days > aim * 1.3 && farms >= pop * 0.7) : 0; /* 種が無ければ、畑だけ作ってもまけない。今まける数より2面だけ多く作る */ const seed = crop && CROPS[crop.kind].seed, sow = crop ? H.houses('farm').filter(o => o.crop).length + Object.values(CROPS).reduce((a, c) => a + (foodKcal(c.seed) ? Math.floor((s[c.seed] ?? 0) / c.seedN) : 0), 0) + 2 : 0; H.plots = seed && !this.seeds.has(seed) ? Math.max(farms, Math.min(goal, sow)) : goal; H.lean = this.tight; /* 土地が養える人数をこえたら、自分たちからは、寝床をふやして人を呼ばない（遊ぶ人が家を建てて誘うのは、じゃましない） */ const full = pop >= supports(crop?.kcal ?? 0); H.spare = build && !full ? spareFor(pop, days, min) : 0; H.roofs = build ? pop + H.spare : 0; H.hearth = min > 0 && !fire; H.keep = crop ? { [CROPS[crop.kind].seed]: CROPS[crop.kind].seedN * (Math.max(0, goal - farms) + H.houses('farm').filter(o => !o.crop).length + 2) } : {};
      // 育つ作物の種は、今ある空き地とこれから作る畑の分だけ、どれも残す（料理にも使わない）
      if (this.sown) for (const k of this.sown) { const c = CROPS[k], n = c.seedN * Math.min(12, Math.max(0, H.plots - farms) + H.houses('farm').filter(o => !o.crop).length); if (n) H.keep[c.seed] = Math.max(H.keep[c.seed] ?? 0, n); }
      const beds = H.beds().length, bare = pop - beds; H.first = farms < H.plots * (days < min ? 1 : bare > 0 ? 0.5 : 0.8) ? 'farm' : 'home'; this.calling = build && !full && pop < MAX_RESIDENTS && days >= (crop && H.houses('farm').filter(o => o.crop).length >= pop * 0.5 ? Math.max(this.calling ? 5 : 6, min) : Math.max(AIM, min)) && beds > pop && H.covered() > pop;
      // 食べ物が最低の線をこえ、半分より多くの人に屋根があれば、工房づくりも進める。「建てない」のときと、遊ぶ人の目標が残っている間は、しない
      const ok = build && min > 0 && !this.tight && days >= min && H.covered() >= pop * 0.5 && !!h.sites && G.want.every(([i, n]) => (s[i] ?? 0) >= n); this.grown = ok ? GROW.find(g => (this.later.get(g.i) ?? -1) < t && (g.i === 'workbench' ? !this.around('workbench').length : g.i === 'cabin' ? H.houses('cabin').filter(o => o.stage === CABIN_STAGES).length < Math.ceil(g.n[0] + pop * g.n[1]) : (s[g.i] ?? 0) < Math.ceil(g.n[0] + pop * g.n[1]))) ?? null : null; const grown = this.grown;
      const idle = all.filter(f => this.free(f)).sort((a, b) => a.key < b.key ? -1 : 1), left = [...idle], wish = new Set<string>(), jobs = new Map<Folk, Work>(), N = idle.length;
      const take = (k: Parameters<typeof apt>[1]) => { const f = [...left].sort((a, b) => apt(b.p, k) - apt(a.p, k))[0]; if (f) left.splice(left.indexOf(f), 1); return f; };
      /** その仕事を、今もしている人・得意な人から順に選ぶ */
      let spare = 0; const seat = (w: Work) => { if (left.length <= spare) return false; let n = -1, v = -1; left.forEach((f, i) => { const q = (f.p.job === w ? 0.5 : 0) + (f.p.life?.best === w ? 0.25 : 0) + ((f.p.skill as Record<string, number> | undefined)?.[w] ?? 0); if (q > v) { v = q; n = i; } }); if (n < 0) return false; jobs.set(left.splice(n, 1)[0], w); return true; }, seats = (w: Work, n: number) => { let k = 0; while (k < n && seat(w)) k++; return k; };
      const want = H.needs(pop, 3 + Math.ceil(pop / 5)), miss = Object.keys(want), lackN = miss.reduce((a, i) => a + want[i], 0), ahead = H.ahead(pop), due = ahead.farm + (H.lean ? 0 : ahead.shelter + ahead.bed) + (H.hearth ? 1 : 0), work = days > AIM * 4 ? 0 : H.farmWork(suit, h.wet()), raw = ['raw_meat', 'raw_fish', 'egg'].reduce((a, i) => a + (s[i] ?? 0), 0), /* 備蓄の目標がまだなら、その仕事の人も残す */ aside = !this.tight && days >= min * 0.6 && all.length >= 3 && N && (grown || G.want.some(([i, n]) => (s[i] ?? 0) < n)) ? Math.min(N, Math.max(0, Math.max(1, Math.floor(all.length * 0.15)) - F.active.filter(o => o.auto && !['fish', 'draw'].includes(o.kind) && (o.kind !== 'wood' || grown || G.want.some(([i, n]) => i === 'log' && (s.log ?? 0) < n)) && !this.vital.has(o.item ?? '')).reduce((a, o) => a + o.who.length, 0))) : 0, T = teams({ n: N - aside, pop, days, min, aim, tight: this.tight, work, raw: H.dish(true) ? Math.max(1, raw) : 0, pen: !!H.penJob(), due, ready: !!H.buildJob(pop), lack: lackN, bare: farms < H.plots * 0.7, dry: H.resting('food') && (!fire || H.resting('hunt')) && t < this.noFish }); const did: string[] = []; spare = aside;
      // 1. 食べ物：焼く・畑・牧畜
      if (seats('cook', T.cook)) did.push('料理'); if (seats('farm', T.farm)) did.push('畑仕事'); if (seats('herd', T.herd)) did.push('牧畜');
      // 2. 収穫までのつなぎ：釣り・狩り・採集
      const fishing = F.active.filter(o => o.auto && o.kind === 'fish'); for (const o of fishing) if (/減って|いません|ありません/.test(F.why.get(o.id) ?? '')) { this.noFish = t + 720; await F.close(o.id); } let food = T.food;
      if (food > 0 && fire && t > this.noFish) { const sea = this.pool(), rods = (Object.keys(s).filter(isRod).reduce((a, i) => a + s[i], 0)) + all.filter(f => f.p.bag.some(b => isRod(b[0]))).length; if (sea) { let n = Math.min(sea.n, Math.ceil(pop / 8), food, rods) - fishing.length; while (n-- > 0 && left.length) { const f = take('fish'); if (!f) break; if (!await F.add({ kind: 'fish', lat: sea.at.lat, lon: sea.at.lon, rot: 0, w: 1, h: 1, who: [f.key], box: box.id, auto: true, level: 10 })) { left.push(f); this.noFish = t + 720; break; } food--; } this.rodless = rods < Math.min(sea.n, Math.ceil(pop / 8)); } else this.rodless = false; } if (F.active.some(o => o.auto && o.kind === 'fish')) did.push('釣り');
      if (food > 0 && fire && !H.resting('hunt')) { const k = seats('hunt', H.resting('gather') || H.resting('food') ? food : Math.min(food, Math.max(1, Math.ceil(food * 0.5)))); food -= k; if (k) did.push('狩り'); } let pick = 0;
      if (food > 0 && !H.resting('gather') && !H.resting('food')) { pick = seats('gather', food); if (pick) did.push('木の実あつめ'); } if (T.food > 0) { for (const i of Object.keys(ITEMS)) if (foodOk(i) || (fire && foodKcal(i) > 0)) wish.add(i); if (fire && (s.dry_grass ?? 0) < 4) wish.add('dry_grass'); } if (crop && (s[CROPS[crop.kind].seed] ?? 0) < (H.keep[CROPS[crop.kind].seed] ?? 0)) wish.add(CROPS[crop.kind].seed);
      // 3. 畑と家：材料があれば建て、無ければ集める
      // 枝がたくさん要るときは、木を切る。1本で、拾い集めるより多く取れる
      if ((want.branch ?? 0) >= 12 && left.length > 1 + spare && !F.active.some(o => o.auto && o.kind === 'wood') && ((s.stone_axe ?? 0) > 0 || all.some(f => f.p.bag.some(b => isAxe(b[0]))))) { const g = h.grove(toDir(v) as Vec3), k = Math.min(4, 1 + Math.floor(pop / 15)), who: Folk[] = []; while (g && who.length < k && left.length) who.push(take('wood')!); if (g && !await F.add({ ...g, kind: 'wood', who: who.map(f => f.key), box: box.id, auto: true })) left.push(...who); }
      let mats = 0; for (let k = 0; k < T.build; k++) if (!seat('build')) break; if (miss.length) { for (const i of miss) wish.add(i); mats = seats('gather', T.mats); } H.mix = pick + mats ? Math.max(0.15, Math.min(0.9, mats / (pick + mats))) : 0.5;
      if (min) this.say.set('food', `約${days.toFixed(1)}日分${days >= aim ? '。たくわえも十分です' : did.length ? `。${did.join('・')}をしています` : ''}${this.tight ? '。足りないので、工房は休んでいます' : ''}`);
      if (min && !crop && build) { const any = bestCrop(() => true, k => h.field?.(null, k) ?? { tempC: 20, suit: 1, soil: 1 }); this.say.set('farm', any ? `⚠️ 植える種が、物置にも近くにもありません。${short(CROPS[any.kind].seed)}を物置に入れると、畑を始められます` : `⚠️ この土地の気候では、食べられる作物が育ちません。狩りや採集だけで暮らせる人数は、多くありません${h.wet() ? '。雨が少ない土地なら、水路を引くと育つ物がふえます' : ''}`); }
      if (min && crop && (goal || farms)) this.say.set('farm', !build ? `${farms}面。「建てない」にしているので、ふやしません` : farms < goal && farms >= H.plots ? `${farms} / ${goal}面。種（${short(seed!)}）がふえたら、広げます` : farms >= goal ? `${farms}面。今の人数と、これから来る人の分があります` : H.resting('farm') ? `⚠️ ${farms} / ${goal}面。村の中に、畑にできる所がありません` : `${farms} / ${goal}面。${ahead.farm && miss.length ? `材料（${miss.slice(0, 3).map(short).join('・')}）を集めています` : '作っています'}`);
      if (build && (ahead.shelter || ahead.bed)) this.say.set('home', `屋根の下で寝られるのは${Math.min(pop, H.covered())} / ${pop}人。${H.lean ? '食べ物が3日分たまってから建てます' : miss.length ? '材料を集めています' : '小屋を建てています'}`); else if (bare > 0) this.say.set('home', H.resting('shelter') ? '⚠️ 村の中に、家を建てる所がありません' : `寝る所があと${bare}`);
      if (H.hearth) this.say.set('fire', H.buildJob(pop)?.act === 'hearth' ? '狩りと釣りの獲物を焼くために、焚き火を作っています' : '狩りと釣りのために、焚き火の材料（石・枯れ枝・枯れ草）を集めています');
      if (full && build && pop < MAX_RESIDENTS) this.say.set('people', `この土地の食べ物で、ずっと暮らせるのは約${supports(crop?.kcal ?? 0)}人です。これより多くは、自分たちからは呼びません`);
      if (this.calling) this.say.set('people', '食べ物と家に余裕があるので、住みたい人を迎えています');
      spare = 0; const lacks = G.want.map(([i, n]) => ({ i, n, have: s[i] ?? 0 })); if (grown && !PLACES.has(grown.i)) lacks.push({ i: grown.i, n: Math.ceil(grown.n[0] + pop * grown.n[1]), have: s[grown.i] ?? 0 }); const digs = F.active.some(o => o.kind === 'river' && o.state === 'on') ? ['stone_pick', 'stone_shovel'] : []; for (const i of digs) if (!lacks.some(x => x.i === i)) lacks.push({ i, n: 3, have: s[i] ?? 0 }); /* 川の工事の道具は、村に残る人が作り足す */ const own = (x: { i: string }) => digs.includes(x.i) || G.want.some(w => w[0] === x.i), short1 = lacks.filter(x => x.have < x.n).sort((a, b) => a.have / a.n - b.have / b.n); for (const x of lacks) if (x.have >= x.n) this.say.set(x.i, '足りています');
      /** 手があいていれば、あと2人まで、いっしょに働く */ const crowd = (k: Parameters<typeof apt>[1]) => Array.from({ length: Math.min(2, Math.floor((left.length - 1) / 4)) }, () => left.length > 1 ? take(k)?.key : undefined).filter((x): x is string => !!x);
      /** 足りない物を1つ、そろえる仕事をはじめる。key：ようすを書く所 */
      const supply = async (x: { i: string; n: number; have: number }, step: Step, key = x.i, pre = ''): Promise<void> => {
        const tell = (t: string) => { this.say.set(key, pre && t.startsWith('⚠️') ? `⚠️ ${pre}${t.slice(3)}` : `${pre}${t}`); };
        if ((key === 'water' || key === 'fish') && 'need' in step) this.vital.add(step.item); if (step.do === 'lack') return tell(`⚠️ ${step.text}`); const via = step.item === x.i ? '' : `${short(step.item)}が先にいるので、`;
        if ('need' in step) { const kind = step.do === 'make' || step.do === 'run' ? step.do : 'smelt' as const, on = F.active.find(o => o.auto && o.item === step.item && o.kind === kind); if (!on) { const f = left.length ? take('make') : null, more = (step.n ?? 0) >= 4 || x.n - x.have >= 4 ? crowd('make') : []; if (f) await F.add({ kind, lat: v.lat, lon: v.lon, rot: 0, w: 1, h: 1, who: [f.key, ...more], box: box.id, item: step.item, auto: true, level2: step.item === x.i ? Math.min(BATCH, x.n - x.have) : Math.max(1, Math.min(BATCH, step.n ?? 0), step.out[step.item] ?? 1) }); else { tell(`${via}手のあいた仲間を待っています`); return; } } tell(`${via}${step.name}仕事をしています`); return; }
        // 鉱石は岩の中にある。つるはしが無ければ、先に作る（無いまま掘りに行くと、土だけ掘って終わる）
        if (step.do === 'mine' && !DUG.has(step.item) && !all.some(f => f.p.bag.some(b => (DIGGERS[b[0]]?.power ?? 0) >= 2)) && !Object.keys(s).some(i => (DIGGERS[i]?.power ?? 0) >= 2)) return supply({ i: 'stone_pick', n: 1, have: 0 }, F.plans('stone_pick', 1, v), key, pre);
        const r = step.do, text = `${via}${VERB[r]}`; if (r === 'gather' || r === 'hunt') { if (r === 'gather') wish.add(step.item); if ([...jobs.values()].includes(r) || seat(r)) tell(text); else tell(`${via}手のあいた仲間を待っています`); return; }
        if (F.active.some(o => o.auto && o.kind === r && (r !== 'mine' || o.item === step.item))) { tell(text); return; } const f = left.length ? take(r === 'mine' ? 'dig' : r === 'draw' ? 'haul' : r) : null, more = f && (r === 'mine' || r === 'wood') ? crowd(r === 'mine' ? 'dig' : 'wood') : []; if (!f) { tell(`${via}手のあいた仲間を待っています`); return; }
        const base = { lat: v.lat, lon: v.lon, rot: 0, w: 1, h: 1, who: [f.key, ...more], box: box.id, auto: true as const }, made = r === 'wood' ? (g => g && F.add({ ...base, ...g, kind: 'wood' }))(h.grove(toDir(v) as Vec3)) : r === 'mine' ? F.add({ ...base, kind: 'mine', item: step.item, level2: Math.min(BATCH, step.n + 2) }) : r === 'draw' ? F.add({ ...base, kind: 'draw' }) : F.add({ ...base, kind: 'fish', level: 5 }); if (await made) tell(text); else { left.push(f); tell(`⚠️ 近くに、${short(step.item)}を取れる所がありません`); }
      };
      // 畑の水やりの入れ物と、釣り竿は、食べ物のために先に作る
      if (min && left.length && farms && h.wet() && !(s.bark_container > 0) && !(s.water_bark > 0) && !all.some(f => f.p.bag.some(b => b[0] === 'bark_container'))) await supply({ i: 'bark_container', n: 1, have: 0 }, F.plans('bark_container', 1, v), 'water', '水やりの入れ物を作ります。'); if (min && left.length && days < aim && this.rodless) await supply({ i: 'rod_wood', n: 1, have: 0 }, F.plans('rod_wood', 1, v), 'fish', '釣り竿を作ります。');
      // 作りかけの設備は、目標がそろっても、最後まで作る
      const begun = this.around('waterwheel').length > 0 && !this.around('mill').some(o => isMach(o.mach)), plans = short1.map(x => ({ x, step: F.plans(x.i, x.n - x.have, v) })), job = this.project(begun ? lacks.map(x => ({ i: x.i, n: x.n, step: plans.find(q => q.x.i === x.i)?.step })) : plans.map(({ x, step }) => ({ i: x.i, n: x.n, step })), days), first = typeof job === 'object' && !!job && ['furnace'].includes(job.kind), stuck = plans.some(p => p.step.do === 'lack');
      const found = async () => { if (!job) return; if (typeof job === 'string') return void this.say.set('work', job); const on = F.active.find(o => o.auto && o.kind === 'build'); if (on) return void this.say.set('work', `${job.name}を建てています`); const miss = Object.entries(job.need).map(([i, n]) => ({ i, n, have: s[i] ?? 0 })).find(q => q.have < q.n); if (miss) return supply(miss, F.plans(miss.i, miss.n - miss.have, v), 'work', `${job.why}、${job.name}の材料をそろえています。${short(miss.i)} ${miss.have}/${miss.n}：`);
        const f = left.length ? take('make') : null; if (!f) return void this.say.set('work', `${job.name}を建てる仲間を待っています`); const { lat, lon, rot } = job.at, o = await F.add({ kind: 'build', lat, lon, rot, w: Math.max(1, HOUSES[job.kind].w / 2), h: Math.max(1, HOUSES[job.kind].d / 2), who: [f.key], box: box.id, item: job.kind, auto: true, ...(job.mach && { mach: job.mach, cogs: job.cogs }) }); if (!o) left.push(f); this.say.set('work', o ? `${job.name}を建てています` : `⚠️ ${job.name}を建てる所が、ふさがっています`); };
      if (!this.tight || left.length > N * 0.5) { if (first || (stuck && plans.every(p => p.step.do === 'lack'))) await found(); for (const { x, step } of plans) if (own(x)) await supply(x, step); else if (step.do !== 'lack' || step.item !== 'furnace') { await supply(x, step, 'work', `${grown!.why}（${short(x.i)}）をそろえています。`); if (this.say.get('work')?.startsWith('⚠️')) { this.later.set(x.i, t + 2880); this.say.delete('work'); } } if (!this.say.has('work')) await found(); if (grown && this.say.get('work')?.startsWith('⚠️')) { this.later.set(grown.i, t + 2880); this.say.delete('work'); } } else for (const { x } of plans) if (own(x)) this.say.set(x.i, '食べ物を先に集めています');
      // 木の実がたまっていて、食べ物が足りなければ、粉にする（パンが焼ける）
      if (days < G.food && left.length && H.fire() && (s.flour ?? 0) < 6 && F.placeOf(v).mills?.some(m => m.mach === 'grind') && !F.active.some(o => o.auto && o.item === 'flour')) { const st = F.plans('flour', 6 - (s.flour ?? 0), v); if ('need' in st) await supply({ i: 'flour', n: 6, have: s.flour ?? 0 }, st, 'flour'); }
      // 4. まだ手のあいている人：食べ物を aim 日分まで、そのあと、これから使う材料を少し。それもそろっていれば、休む
      if (left.length && min && days < aim) { /* 最低の線をこえたら、4割の人は、材料集めや休みにまわす */ const hands = days < min ? left.length : Math.ceil(left.length * 0.6); if (fire && !H.resting('hunt')) seats('hunt', Math.ceil(hands * 0.3)); if (!H.resting('gather') && !H.resting('food')) { for (const i of Object.keys(ITEMS)) if (foodOk(i) || (fire && foodKcal(i) > 0)) wish.add(i); seats('gather', Math.ceil(hands * 0.7)); } }
      if (left.length && miss.length && !H.resting('gather')) { seats('gather', Math.ceil(lackN / 2)); H.mix = Math.max(H.mix, 0.7); }
      if (left.length && build && !H.resting('gather')) { const low = RESERVE.filter(([i, k]) => (s[i] ?? 0) < Math.min(200, 10 + pop * k)).map(x => x[0]); if (low.length) { for (const i of low) wish.add(i); seats('gather', Math.ceil(left.length * 0.5)); } }
      // みんな足りているときも、4人に1人くらいは、薪や草や石をゆっくり集めておく（あとの建築に使える）。ほかの人は休む
      const busy = [...jobs.values()].length, lazy = days < aim ? 0.5 : 0.25; if (left.length && build && busy < N * lazy && !H.resting('gather')) { const low = RESERVE.filter(([i, k]) => (s[i] ?? 0) < Math.min(600, 40 + pop * k * 5)).map(x => x[0]); if (low.length) { for (const i of low) wish.add(i); seats('gather', Math.ceil(N * lazy) - busy); } }
      this.calm = days >= aim && left.length > N * 0.5 && !F.active.some(o => o.auto);
      if (left.length > N * 0.4 && days >= min) this.say.set('rest', `${left.length}人は休んでいます。${days >= aim ? '備蓄の目標を足すと、その仕事をします' : '近くの食べ物は採りつくしたので、畑の実りを待っています'}`);
      H.wish = wish.size ? wish : null; for (const f of idle) if (this.free(f)) this.job(f, jobs.get(f) ?? null);
    } catch (e) { h.oops(e); } finally { this.busy = false; }
  }
}
export { nextGoalNumber };
/** ＋を押したときの次の数。少ないうちは細かく */
function nextGoalNumber(n: number, by: 1 | -1) { const s = by > 0 ? n < 10 ? 2 : n < 40 ? 5 : 20 : n <= 10 ? 2 : n <= 40 ? 5 : 20; return Math.max(0, Math.min(999, n + by * s)); }
