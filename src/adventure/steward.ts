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
import { broken, GRIST, MACHINES, MAKES, isMach, type Mach } from './machines';
import { FULL_WHY, MEND, lineOf, type Line } from './lines';
import type { Place, Sites } from './scout';
import type { VillageWork, Work } from './village';
/** 考え直す間 [遊びの分]。1回に頼む数の限り */ const EVERY = 3, BATCH = 20;
export interface StewardHost { /** 建築現場に、まだ運ぶ物。無ければ null */ owed?(id: number): { name: string; need: [string, number][] } | null; store: WorldStore; foreman: Foreman; hamlet: VillageWork; people: People; now(): number; /** 切ってよい木のある所 */ grove(from: Vec3): Pick<Order, 'lat' | 'lon' | 'rot' | 'w' | 'h'> | null; suit(h: never, kind: string): number; wet(): boolean; /** 炉・水車・機械小屋を建てる所。無ければ、建てない */ sites?: Pick<Sites, 'wheel' | 'mill' | 'cogs'> & { furnace(): Place | null }; oops(e: unknown): void }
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
  /** 建築現場に、まだ運ぶ物 */ owes = new Map<number, { name: string; need: [string, number][] }>();
  /** 故障した機械を直す。材料が無ければ、先にそろえる */
  private async repair(v: { lat: number; lon: number }, box: number, left: Folk[], take: (k: 'make') => Folk | undefined, supply: (x: { i: string; n: number; have: number }, step: Step, key?: string, pre?: string) => Promise<void>, s: Record<string, number>) {
    const F = this.h.foreman, m = this.around('mill').find(o => isMach(o.mach) && broken(o)); this.say.delete('mend'); if (!m) return; const name = MACHINES[m.mach as Mach].name; if (F.active.some(o => o.kind === 'mend' && o.from === m.id)) return void this.say.set('mend', `${name}を直しています`);
    const miss = Object.entries(MEND).map(([i, n]) => ({ i, n, have: s[i] ?? 0 })).find(q => q.have < q.n); if (miss) return supply(miss, F.plans(miss.i, miss.n - miss.have, v), 'mend', `${name}を直すため、${short(miss.i)}を用意しています：`); const f = left.length ? take('make') : undefined; if (!f) return void this.say.set('mend', `⚠️ ${name}が故障しています。直す仲間を待っています`);
    const o = await F.add({ kind: 'mend', lat: m.lat, lon: m.lon, rot: 0, w: 1, h: 1, who: [f.key], box, item: 'mill', from: m.id, auto: true }); if (!o) left.push(f); this.say.set('mend', `${name}を直しています`);
  }
  /** 生産ライン：目標と建築現場ごとの、道すじと今のようす */
  lines(): Line[] {
    const h = this.h, F = h.foreman, v = h.hamlet.v; if (!v) return []; const s = h.hamlet.stock(), p = F.placeOf(v), full = F.full(v), jobs = h.people.residents.map(f => f.p.job as string), busy = (item: string, how: string) => F.active.some(o => o.who.length > 0 && !F.why.has(o.id) && ((o.item === item && (o.kind === how || (how === 'beat' && o.kind === 'smelt') || o.kind === 'mine')) || (item === 'log' && o.kind === 'wood') || (how === 'draw' && o.kind === 'draw') || (how === 'fish' && o.kind === 'fish'))) || (this.goals.on && (how === 'gather' || how === 'hunt') && jobs.includes(how) && !!h.hamlet.wish?.has(item));
    const make = (i: string, n: number, to: string, icon: string) => { const have = s[i] ?? 0; return lineOf(i, have, n, to, icon, p, have < n ? F.plans(i, n - have, v) : null, busy, this.say.get(i), full && have < n); }; return [...[...this.owes.values()].flatMap(x => x.need.slice(0, 3).map(([i, n]) => make(i, n, x.name, '🏗️'))), ...this.goals.want.map(([i, n]) => make(i, n, '物置', '📦'))];
  }
  private run: Promise<void> = Promise.resolve();
  private async share(force: boolean): Promise<void> {
    const h = this.h, t = h.now() / 1000; if (this.busy || (!force && Math.abs(t - this.at) < EVERY)) return; this.at = t; const H = h.hamlet, F = h.foreman, v = H.v, G = this.goals, autos = F.active.filter(o => o.auto); if (!v) return; this.busy = true;
    try {
      if (!G.on) { this.say.clear(); H.wish = null; for (const o of autos) await F.close(o.id); return; }
      const all = this.crew, box = H.box(), idle = all.filter(f => this.free(f)).sort((a, b) => a.key < b.key ? -1 : 1); this.say.clear(); if (!box) { this.say.set('food', '物置を建てると、自動運営が始まります'); return; } if (!all.length) this.say.set('food', '「おまかせ」の仲間がいません。下で選んでください');
      const s = H.stock(), days = H.days(h.people.residents.length), hungry = days < Math.min(1.5, G.food), left = [...idle], wish = new Set<string>(), jobs = new Map<Folk, Work>();
      const take = (k: Parameters<typeof apt>[1]) => { const f = [...left].sort((a, b) => apt(b.p, k) - apt(a.p, k))[0]; if (f) left.splice(left.indexOf(f), 1); return f; }, seat = (w: Work) => { const f = left.shift(); if (f) jobs.set(f, w); return !!f; };
      const eat = (most: number) => { if (days >= G.food) return this.say.set('food', `約${days.toFixed(1)}日分。足りています`); let n = 0; const did: string[] = [], go = (w: Work, t1: string) => { if (n < most && ![...jobs.values()].includes(w) && seat(w)) { n++; did.push(t1); } }; if (H.dish()) go('cook', '料理'); if (H.farmJob((o, k) => h.suit(o as never, k), h.wet())) go('farm', '畑仕事'); if (H.penJob()) go('herd', '牧畜'); if (n < most) { for (const i of Object.keys(ITEMS)) if (foodOk(i)) wish.add(i); go('gather', '木の実あつめ'); go('hunt', '狩り'); } this.say.set('food', `約${days.toFixed(1)}日分${did.length ? `。${did.join('・')}をしています` : ''}`); };
      if (hungry) eat(Math.ceil(idle.length * 0.7));
      if (left.length && H.beds().length < h.people.residents.length && H.buildJob(h.people.residents.length)) seat('build');
      const full = F.full(v), need = new Map<string, number>(); this.owes = new Map();
      for (const o of F.active.filter(q => q.kind === 'build' && q.item === 'hall' && H.inside(q, 90))) { const x = h.owed?.(o.from ?? 0) ?? null; if (x) { this.owes.set(o.from!, x); for (const [i, n] of x.need) need.set(i, (need.get(i) ?? 0) + n); } }
      // 建築現場で要る物は、目標より先にそろえる
      const lacks = [...[...need].map(([i, n]) => ({ i, n: n + (G.want.find(w => w[0] === i)?.[1] ?? 0), have: s[i] ?? 0 })), ...G.want.filter(([i]) => !need.has(i)).map(([i, n]) => ({ i, n, have: s[i] ?? 0 }))], short1 = lacks.filter(x => x.have < x.n).sort((a, b) => +need.has(b.i) - +need.has(a.i) || a.have / a.n - b.have / b.n); for (const x of lacks) if (x.have >= x.n) this.say.set(x.i, '足りています');
      /** 足りない物を1つ、そろえる仕事をはじめる。key：ようすを書く所 */
      const supply = async (x: { i: string; n: number; have: number }, step: Step, key = x.i, pre = ''): Promise<void> => {
        const tell = (t: string) => { this.say.set(key, pre && t.startsWith('⚠️') ? `⚠️ ${pre}${t.slice(3)}` : `${pre}${t}`); };
        if (step.do === 'lack') return tell(`⚠️ ${step.text}`); if (full && step.do !== 'gather') return tell(`⚠️ ${FULL_WHY}`); const via = step.item === x.i ? '' : `${short(step.item)}が先にいるので、`;
        if ('need' in step) { const kind = step.do === 'make' || step.do === 'run' ? step.do : 'smelt' as const, on = F.active.find(o => o.auto && o.item === step.item && o.kind === kind); if (!on) { const f = left.length ? take('make') : null; if (f) await F.add({ kind, lat: v.lat, lon: v.lon, rot: 0, w: 1, h: 1, who: [f.key], box: box.id, item: step.item, auto: true, level2: step.item === x.i ? Math.min(BATCH, x.n - x.have) : Math.max(1, Math.min(BATCH, step.n ?? 0), step.out[step.item] ?? 1) }); else { tell(`${via}手のあいた仲間を待っています`); return; } } tell(`${via}${step.name}仕事をしています`); return; }
        const r = step.do, text = `${via}${VERB[r]}`; if (r === 'gather' || r === 'hunt') { if (r === 'gather') wish.add(step.item); if ([...jobs.values()].includes(r) || seat(r)) tell(text); else tell(`${via}手のあいた仲間を待っています`); return; }
        if (F.active.some(o => o.auto && o.kind === r && (r !== 'mine' || o.item === step.item))) { tell(text); return; } const f = left.length ? take(r === 'mine' ? 'dig' : r === 'draw' ? 'haul' : r) : null; if (!f) { tell(`${via}手のあいた仲間を待っています`); return; }
        const base = { lat: v.lat, lon: v.lon, rot: 0, w: 1, h: 1, who: [f.key], box: box.id, auto: true as const }, made = r === 'wood' ? (g => g && F.add({ ...base, ...g, kind: 'wood' }))(h.grove(toDir(v) as Vec3)) : r === 'mine' ? F.add({ ...base, kind: 'mine', item: step.item, level2: Math.min(BATCH, step.n + 2) }) : r === 'draw' ? F.add({ ...base, kind: 'draw' }) : F.add({ ...base, kind: 'fish', level: 5 }); if (await made) tell(text); else { left.push(f); tell(`⚠️ 近くに、${short(step.item)}を取れる所がありません`); }
      };
      // 作りかけの設備は、目標がそろっても、最後まで作る
      const begun = this.around('waterwheel').length > 0 && !this.around('mill').some(o => isMach(o.mach)), plans = short1.map(x => ({ x, step: F.plans(x.i, x.n - x.have, v) })), job = this.project(begun ? lacks.map(x => ({ i: x.i, n: x.n, step: plans.find(q => q.x.i === x.i)?.step })) : plans.map(({ x, step }) => ({ i: x.i, n: x.n, step })), days), first = typeof job === 'object' && !!job && ['furnace'].includes(job.kind), stuck = plans.some(p => p.step.do === 'lack');
      const found = async () => { if (!job) return; if (typeof job === 'string') return void this.say.set('work', job); const on = F.active.find(o => o.auto && o.kind === 'build'); if (on) return void this.say.set('work', `${job.name}を建てています`); const miss = Object.entries(job.need).map(([i, n]) => ({ i, n, have: s[i] ?? 0 })).find(q => q.have < q.n); if (miss) return supply(miss, F.plans(miss.i, miss.n - miss.have, v), 'work', `${job.why}、${job.name}の材料をそろえています。${short(miss.i)} ${miss.have}/${miss.n}：`);
        const f = left.length ? take('make') : null; if (!f) return void this.say.set('work', `${job.name}を建てる仲間を待っています`); const { lat, lon, rot } = job.at, o = await F.add({ kind: 'build', lat, lon, rot, w: Math.max(1, HOUSES[job.kind].w / 2), h: Math.max(1, HOUSES[job.kind].d / 2), who: [f.key], box: box.id, item: job.kind, auto: true, ...(job.mach && { mach: job.mach, cogs: job.cogs }) }); if (!o) left.push(f); this.say.set('work', o ? `${job.name}を建てています` : `⚠️ ${job.name}を建てる所が、ふさがっています`); };
      await this.repair(v, box.id, left, take, supply, s); if (first || (stuck && plans.every(p => p.step.do === 'lack'))) await found(); for (const { x, step } of plans) await supply(x, step); if (!this.say.has('work')) await found();
      // 木の実がたまっていて、食べ物が足りなければ、粉にする（パンが焼ける）
      if (days < G.food && left.length && H.fire() && (s.flour ?? 0) < 6 && F.placeOf(v).mills?.some(m => m.mach === 'grind') && !F.active.some(o => o.auto && o.item === 'flour')) { const st = F.plans('flour', 6 - (s.flour ?? 0), v); if ('need' in st) await supply({ i: 'flour', n: 6, have: s.flour ?? 0 }, st, 'flour'); }
      if (!hungry) eat(left.length); H.wish = wish.size ? wish : null; for (const f of idle) if (this.free(f)) this.job(f, jobs.get(f) ?? (left.includes(f) && H.farmJob((o, k) => h.suit(o as never, k), h.wet()) ? 'farm' : null));
    } catch (e) { h.oops(e); } finally { this.busy = false; }
  }
}
export { nextGoalNumber };
/** ＋を押したときの次の数。少ないうちは細かく */
function nextGoalNumber(n: number, by: 1 | -1) { const s = by > 0 ? n < 10 ? 2 : n < 40 ? 5 : 20 : n <= 10 ? 2 : n <= 40 ? 5 : 20; return Math.max(0, Math.min(999, n + by * s)); }
