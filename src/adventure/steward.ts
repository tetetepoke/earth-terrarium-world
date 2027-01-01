// 集落の自動運営（画面を使わない）。備蓄の目標と今の在庫をくらべ、足りない物から順に、「おまかせ」の仲間へ仕事をふり分ける。
// 仕事そのものは、遊ぶ人が頼むのと同じ指示（orders.ts）と村の仕事（village.ts）。ここでは、だれが何をするかを決めるだけ
import type { Vec3 } from '@et/sim/cubesphere';
import { ITEMS } from '@et/game/data';
import { foodKcal } from '@et/game/people';
import { toDir } from '../world/geo';
import type { WorldStore } from '../world/store';
import type { Order } from './order-save';
import { freshGoals, type Goals } from './order-save';
import type { Foreman } from './orders';
import { apt } from './orders';
import type { Folk, People } from './people';
import { amountOf, type Step } from './planner';
import { HOUSES, type House, type HouseKind } from './camp';
import { GRIST, MACHINES, MAKES, isMach, type Mach } from './machines';
import type { Place, Sites } from './scout';
import type { VillageWork, Work } from './village';
/** 住民の分より多く用意しておく寝床 */ export const SPARE = 2;
/** 考え直す間 [遊びの分]。1回に頼む数の限り */ const EVERY = 3, BATCH = 20;
export interface StewardHost { store: WorldStore; foreman: Foreman; hamlet: VillageWork; people: People; now(): number; /** 切ってよい木のある所 */ grove(from: Vec3): Pick<Order, 'lat' | 'lon' | 'rot' | 'w' | 'h'> | null; suit(h: never, kind: string): number; wet(): boolean; /** 炉・水車・機械小屋を建てる所。無ければ、建てない */ sites?: Pick<Sites, 'wheel' | 'mill' | 'cogs'> & { furnace(): Place | null }; oops(e: unknown): void }
const short = (i: string) => ITEMS[i].name.replace(/（.*）/, ''), foodOk = (i: string) => foodKcal(i) > 0 && !ITEMS[i].food?.rawRisk;
const VERB: Record<string, string> = { wood: '木を切っています', mine: '掘りに行っています', gather: '集めています', hunt: '狩りをしています', draw: '水をくんでいます', fish: '魚を釣っています' };
/** 建てる物：材料と場所、そのわけ */ interface Project { kind: HouseKind; at: Place; need: Record<string, number>; mach?: Mach; cogs?: number; name: string; why: string }
/** 機械を作るほどの量か。これより多く作るとき、人の手より機械がよい */ const WORTH: Record<Mach, number> = { saw: 15, forge: 8, grind: 6, pump: 6, blow: 1 };
export class Steward {
  goals: Goals; /** 目標ごとの、今のようす。'food' と物の名前 */ readonly say = new Map<string, string>(); private at = 0; private busy = false;
  constructor(private h: StewardHost) { this.goals = structuredClone(h.store.goals ?? freshGoals()); }
  /** 目標を変えて保存する */
  async set(f: (g: Goals) => void) { const g = structuredClone(this.goals); f(g); g.want = g.want.filter(w => w[1] > 0); if (await this.h.store.change(q => { q.goals = g; return []; }, this.h.now())) { this.goals = g; this.at = 0; } }
  /** 自分で仕事を決める仲間 */ get crew() { return this.h.people.residents.filter(f => f.p.auto); }
  private free(f: Folk) { return !this.h.foreman.held(f); }
  private job(f: Folk, w: Work | null) { if (f.p.job !== w) { f.p.job = w as never; f.throwAt = 0; f.helpAt = 0; } }
  /** 備蓄の目標のために、いま建てるとよい物を1つ選ぶ。lacks：足りない物と、そのわけ */
  private project(lacks: { i: string; n: number; step?: Step }[], days: number): Project | string | null {
    const h = this.h, X = h.sites, v = h.hamlet.v!, G = this.goals; if (!X || G.still || !lacks.length && days >= G.food) return null; const all = h.hamlet.houses(), P = h.foreman.placeOf(v), stock = h.hamlet.stock();
    if (lacks.some(x => x.step?.do === 'lack' && x.step.item === 'furnace') && !P.furnace) { const at = X.furnace(); return at ? { kind: 'furnace', at, need: HOUSES.furnace.recipe.need as Record<string, number>, name: '炉', why: '精錬するため' } : '炉を建てる平らな所が、村にありません'; }
    const mills = this.around('mill'), has = (m: Mach) => mills.some(o => o.mach === m), many = (m: Mach) => lacks.reduce((a, x) => a + amountOf(x.i, x.n, MAKES[m]!, P), 0), grist = GRIST.reduce((a, i) => a + (stock[i] ?? 0), 0);
    const list = (['saw', 'forge', 'grind', 'pump'] as Mach[]).filter(m => !has(m) && (many(m) >= WORTH[m] || (m === 'grind' && days < G.food && grist >= 20 && !!h.hamlet.fire()) || (m === 'pump' && all.filter(o => o.kind === 'farm' && !((o.wet ?? 0) > 0)).length >= 2))); if (P.furnace && !P.wind && !has('blow') && lacks.some(x => x.step?.do === 'lack' && x.step.item === 'heat')) list.unshift('blow'); if (!list.length) return null; const m = list[0], M = MACHINES[m];
    const wheels = this.around('waterwheel'), empty = mills.find(o => !isMach(o.mach) && X.cogs(o, m) !== null), why = `${M.name}を動かすため`;
    if (empty) { const cogs = X.cogs(empty, m)!; return { kind: 'mill', at: { lat: empty.lat, lon: empty.lon, rot: empty.rot }, need: { ...M.need, ...(cogs && { gear: cogs * 2 }) }, mach: m, cogs, name: M.name, why: '仕事を速くするため' }; }
    const spot = wheels.length ? X.mill(m) : null; if (spot) return { kind: spot.kind, at: spot, need: HOUSES[spot.kind].recipe.need as Record<string, number>, name: HOUSES[spot.kind].name, why }; if (wheels.length > 2) return null;
    const w = X.wheel(); return w === undefined ? '水車を建てる水辺を探しています' : w ? { kind: 'waterwheel', at: w, need: HOUSES.waterwheel.recipe.need as Record<string, number>, name: '水車', why } : null;
  }
  /** 村と、そのまわりの建物 */ private around(k: HouseKind): House[] { return this.h.hamlet.near(k, 110); }
  /** 時間がたっていたら、仕事をふり分ける */
  tick(force = false): Promise<void> { return this.busy ? force ? this.run.then(() => this.tick(true)) : this.run : this.run = this.share(force); }
  private run: Promise<void> = Promise.resolve();
  private async share(force: boolean): Promise<void> {
    const h = this.h, t = h.now() / 1000; if (this.busy || (!force && Math.abs(t - this.at) < EVERY)) return; this.at = t; const H = h.hamlet, F = h.foreman, v = H.v, G = this.goals, autos = F.active.filter(o => o.auto); if (!v) return; this.busy = true;
    try {
      if (!G.on) { this.say.clear(); H.wish = null; H.spare = 0; for (const o of autos) await F.close(o.id); return; }
      const all = this.crew, box = H.box(), idle = all.filter(f => this.free(f)).sort((a, b) => a.key < b.key ? -1 : 1); this.say.clear(); if (!box) { this.say.set('food', '物置を建てると、自動運営が始まります'); return; } if (!all.length) this.say.set('food', '「おまかせ」の仲間がいません。下で選んでください');
      const pop = h.people.residents.length; H.spare = G.still ? 0 : SPARE; const s = H.stock(), days = H.days(h.people.residents.length), hungry = days < Math.min(1.5, G.food), left = [...idle], wish = new Set<string>(), jobs = new Map<Folk, Work>();
      const take = (k: Parameters<typeof apt>[1]) => { const f = [...left].sort((a, b) => apt(b.p, k) - apt(a.p, k))[0]; if (f) left.splice(left.indexOf(f), 1); return f; }, seat = (w: Work) => { const f = left.shift(); if (f) jobs.set(f, w); return !!f; };
      const eat = (most: number) => { if (days >= G.food) return this.say.set('food', `約${days.toFixed(1)}日分。足りています`); let n = 0; const did: string[] = [], go = (w: Work, t1: string, top: number) => { while (n < most && [...jobs.values()].filter(x => x === w).length < top && seat(w)) { n++; if (!did.includes(t1)) did.push(t1); } }; if (H.dish()) go('cook', '料理', 1 + Math.floor(pop / 12)); if (H.farmJob((o, k) => h.suit(o as never, k), h.wet())) go('farm', '畑仕事', Math.ceil(H.houses('farm').length / 5)); if (H.penJob()) go('herd', '牧畜', 1); if (n < most) { for (const i of Object.keys(ITEMS)) if (foodOk(i)) wish.add(i); go('gather', '木の実あつめ', 1); go('hunt', '狩り', Math.ceil(pop / 8)); go('gather', '木の実あつめ', Math.ceil(pop / 3)); } /* 係の数は、人数に合わせてふやす */ const plots = H.farmLack(pop); this.say.set('food', `約${days.toFixed(1)}日分${did.length ? `。${did.join('・')}をしています` : ''}${plots ? `。畑があと${plots}つあると、安定します` : ''}`); };
      if (hungry) eat(Math.ceil(idle.length * 0.7));
      // 寝る所：住民の分と、来る人の分（SPARE）。材料が無ければ、先に集める
      const short0 = pop + H.spare - H.beds().length; if (left.length && short0 > 0) { const miss = H.bedLacks(pop); if (H.buildJob(pop)) seat('build'); else if (miss.length) { for (const i of miss) wish.add(i); for (let k = 0; k < Math.max(1, Math.ceil(Math.min(short0, pop) / 6)); k++) seat('gather'); } this.say.set('home', miss.length ? `寝床があと${short0}。材料を集めています` : H.buildJob(pop) ? `寝床があと${short0}。建てています` : `寝床があと${short0}`); }
      const lacks = G.want.map(([i, n]) => ({ i, n, have: s[i] ?? 0 })), short1 = lacks.filter(x => x.have < x.n).sort((a, b) => a.have / a.n - b.have / b.n); for (const x of lacks) if (x.have >= x.n) this.say.set(x.i, '足りています');
      /** 足りない物を1つ、そろえる仕事をはじめる。key：ようすを書く所 */
      const supply = async (x: { i: string; n: number; have: number }, step: Step, key = x.i, pre = ''): Promise<void> => {
        const tell = (t: string) => { this.say.set(key, pre && t.startsWith('⚠️') ? `⚠️ ${pre}${t.slice(3)}` : `${pre}${t}`); };
        if (step.do === 'lack') return tell(`⚠️ ${step.text}`); const via = step.item === x.i ? '' : `${short(step.item)}が先にいるので、`;
        if ('need' in step) { const kind = step.do === 'make' || step.do === 'run' ? step.do : 'smelt' as const, on = F.active.find(o => o.auto && o.item === step.item && o.kind === kind); if (!on) { const f = left.length ? take('make') : null; if (f) await F.add({ kind, lat: v.lat, lon: v.lon, rot: 0, w: 1, h: 1, who: [f.key], box: box.id, item: step.item, auto: true, level2: step.item === x.i ? Math.min(BATCH, x.n - x.have) : Math.max(1, Math.min(BATCH, step.n ?? 0), step.out[step.item] ?? 1) }); else { tell(`${via}手のあいた仲間を待っています`); return; } } tell(`${via}${step.name}仕事をしています`); return; }
        const r = step.do, text = `${via}${VERB[r]}`; if (r === 'gather' || r === 'hunt') { if (r === 'gather') wish.add(step.item); if ([...jobs.values()].includes(r) || seat(r)) tell(text); else tell(`${via}手のあいた仲間を待っています`); return; }
        if (F.active.some(o => o.auto && o.kind === r && (r !== 'mine' || o.item === step.item))) { tell(text); return; } const f = left.length ? take(r === 'mine' ? 'dig' : r === 'draw' ? 'haul' : r) : null; if (!f) { tell(`${via}手のあいた仲間を待っています`); return; }
        const base = { lat: v.lat, lon: v.lon, rot: 0, w: 1, h: 1, who: [f.key], box: box.id, auto: true as const }, made = r === 'wood' ? (g => g && F.add({ ...base, ...g, kind: 'wood' }))(h.grove(toDir(v) as Vec3)) : r === 'mine' ? F.add({ ...base, kind: 'mine', item: step.item, level2: Math.min(BATCH, step.n + 2) }) : r === 'draw' ? F.add({ ...base, kind: 'draw' }) : F.add({ ...base, kind: 'fish', level: 5 }); if (await made) tell(text); else { left.push(f); tell(`⚠️ 近くに、${short(step.item)}を取れる所がありません`); }
      };
      // 作りかけの設備は、目標がそろっても、最後まで作る
      const begun = this.around('waterwheel').length > 0 && !this.around('mill').some(o => isMach(o.mach)), plans = short1.map(x => ({ x, step: F.plans(x.i, x.n - x.have, v) })), job = this.project(begun ? lacks.map(x => ({ i: x.i, n: x.n, step: plans.find(q => q.x.i === x.i)?.step })) : plans.map(({ x, step }) => ({ i: x.i, n: x.n, step })), days), first = typeof job === 'object' && !!job && ['furnace'].includes(job.kind), stuck = plans.some(p => p.step.do === 'lack');
      const found = async () => { if (!job) return; if (typeof job === 'string') return void this.say.set('work', job); const on = F.active.find(o => o.auto && o.kind === 'build'); if (on) return void this.say.set('work', `${job.name}を建てています`); const miss = Object.entries(job.need).map(([i, n]) => ({ i, n, have: s[i] ?? 0 })).find(q => q.have < q.n); if (miss) return supply(miss, F.plans(miss.i, miss.n - miss.have, v), 'work', `${job.why}、${job.name}の材料をそろえています。${short(miss.i)} ${miss.have}/${miss.n}：`);
        const f = left.length ? take('make') : null; if (!f) return void this.say.set('work', `${job.name}を建てる仲間を待っています`); const { lat, lon, rot } = job.at, o = await F.add({ kind: 'build', lat, lon, rot, w: Math.max(1, HOUSES[job.kind].w / 2), h: Math.max(1, HOUSES[job.kind].d / 2), who: [f.key], box: box.id, item: job.kind, auto: true, ...(job.mach && { mach: job.mach, cogs: job.cogs }) }); if (!o) left.push(f); this.say.set('work', o ? `${job.name}を建てています` : `⚠️ ${job.name}を建てる所が、ふさがっています`); };
      if (first || (stuck && plans.every(p => p.step.do === 'lack'))) await found(); for (const { x, step } of plans) await supply(x, step); if (!this.say.has('work')) await found();
      // 木の実がたまっていて、食べ物が足りなければ、粉にする（パンが焼ける）
      if (days < G.food && left.length && H.fire() && (s.flour ?? 0) < 6 && F.placeOf(v).mills?.some(m => m.mach === 'grind') && !F.active.some(o => o.auto && o.item === 'flour')) { const st = F.plans('flour', 6 - (s.flour ?? 0), v); if ('need' in st) await supply({ i: 'flour', n: 6, have: s.flour ?? 0 }, st, 'flour'); }
      if (!hungry) eat(left.length); H.wish = wish.size ? wish : null; for (const f of idle) if (this.free(f)) this.job(f, jobs.get(f) ?? (left.includes(f) && H.farmJob((o, k) => h.suit(o as never, k), h.wet()) ? 'farm' : null));
    } catch (e) { h.oops(e); } finally { this.busy = false; }
  }
}
export { nextGoalNumber };
/** ＋を押したときの次の数。少ないうちは細かく */
function nextGoalNumber(n: number, by: 1 | -1) { const s = by > 0 ? n < 10 ? 2 : n < 40 ? 5 : 20 : n <= 10 ? 2 : n <= 40 ? 5 : 20; return Math.max(0, Math.min(999, n + by * s)); }
