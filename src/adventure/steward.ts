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
import type { Step } from './planner';
import type { VillageWork, Work } from './village';
/** 考え直す間 [遊びの分]。1回に頼む数の限り */ const EVERY = 3, BATCH = 20;
export interface StewardHost { store: WorldStore; foreman: Foreman; hamlet: VillageWork; people: People; now(): number; /** 切ってよい木のある所 */ grove(from: Vec3): Pick<Order, 'lat' | 'lon' | 'rot' | 'w' | 'h'> | null; suit(h: never, kind: string): number; wet(): boolean; oops(e: unknown): void }
const short = (i: string) => ITEMS[i].name.replace(/（.*）/, ''), foodOk = (i: string) => foodKcal(i) > 0 && !ITEMS[i].food?.rawRisk;
const VERB: Record<string, string> = { wood: '木を切っています', mine: '掘りに行っています', gather: '集めています', hunt: '狩りをしています', draw: '水をくんでいます', fish: '魚を釣っています' };
export class Steward {
  goals: Goals; /** 目標ごとの、今のようす。'food' と物の名前 */ readonly say = new Map<string, string>(); private at = 0; private busy = false;
  constructor(private h: StewardHost) { this.goals = structuredClone(h.store.goals ?? freshGoals()); }
  /** 目標を変えて保存する */
  async set(f: (g: Goals) => void) { const g = structuredClone(this.goals); f(g); g.want = g.want.filter(w => w[1] > 0); if (await this.h.store.change(q => { q.goals = g; return []; }, this.h.now())) { this.goals = g; this.at = 0; } }
  /** 自分で仕事を決める仲間 */ get crew() { return this.h.people.residents.filter(f => f.p.auto); }
  private free(f: Folk) { return !this.h.foreman.held(f); }
  private job(f: Folk, w: Work | null) { if (f.p.job !== w) { f.p.job = w as never; f.throwAt = 0; f.helpAt = 0; } }
  /** 時間がたっていたら、仕事をふり分ける */
  async tick(force = false): Promise<void> {
    const h = this.h, t = h.now() / 1000; if (this.busy || (!force && Math.abs(t - this.at) < EVERY)) return; this.at = t; const H = h.hamlet, F = h.foreman, v = H.v, G = this.goals, autos = F.active.filter(o => o.auto); if (!v) return; this.busy = true;
    try {
      if (!G.on) { this.say.clear(); H.wish = null; for (const o of autos) await F.close(o.id); return; }
      const all = this.crew, box = H.box(), idle = all.filter(f => this.free(f)).sort((a, b) => a.key < b.key ? -1 : 1); this.say.clear(); if (!box) { this.say.set('food', '物置を建てると、自動運営が始まります'); return; } if (!all.length) this.say.set('food', '「おまかせ」の仲間がいません。下で選んでください');
      const s = H.stock(), days = H.days(h.people.residents.length), hungry = days < Math.min(1.5, G.food), left = [...idle], wish = new Set<string>(), jobs = new Map<Folk, Work>();
      const take = (k: Parameters<typeof apt>[1]) => { const f = [...left].sort((a, b) => apt(b.p, k) - apt(a.p, k))[0]; if (f) left.splice(left.indexOf(f), 1); return f; }, seat = (w: Work) => { const f = left.shift(); if (f) jobs.set(f, w); return !!f; };
      const eat = (most: number) => { if (days >= G.food) return this.say.set('food', `約${days.toFixed(1)}日分。足りています`); let n = 0; const did: string[] = [], go = (w: Work, t1: string) => { if (n < most && ![...jobs.values()].includes(w) && seat(w)) { n++; did.push(t1); } }; if (H.dish()) go('cook', '料理'); if (H.farmJob((o, k) => h.suit(o as never, k), h.wet())) go('farm', '畑仕事'); if (H.penJob()) go('herd', '牧畜'); if (n < most) { for (const i of Object.keys(ITEMS)) if (foodOk(i)) wish.add(i); go('gather', '木の実あつめ'); go('hunt', '狩り'); } this.say.set('food', `約${days.toFixed(1)}日分${did.length ? `。${did.join('・')}をしています` : ''}`); };
      if (hungry) eat(Math.ceil(idle.length * 0.7));
      if (left.length && H.beds().length < h.people.residents.length && H.buildJob(h.people.residents.length)) seat('build');
      const lacks = G.want.map(([i, n]) => ({ i, n, have: s[i] ?? 0 })), short1 = lacks.filter(x => x.have < x.n).sort((a, b) => a.have / a.n - b.have / b.n); for (const x of lacks) if (x.have >= x.n) this.say.set(x.i, '足りています');
      for (const x of short1) {
        const step: Step = F.plans(x.i, x.n - x.have, v); if (step.do === 'lack') { this.say.set(x.i, `⚠️ ${step.text}`); continue; } const via = step.item === x.i ? '' : `${short(step.item)}が先にいるので、`;
        if ('need' in step) { const kind = step.do === 'make' ? 'make' as const : 'smelt' as const, on = F.active.find(o => o.auto && o.item === step.item && o.kind === kind); if (!on) { const f = left.length ? take('make') : null; if (f) await F.add({ kind, lat: v.lat, lon: v.lon, rot: 0, w: 1, h: 1, who: [f.key], box: box.id, item: step.item, auto: true, level2: step.item === x.i ? Math.min(BATCH, x.n - x.have) : Math.max(1, step.out[step.item] ?? 1) }); else { this.say.set(x.i, `${via}手のあいた仲間を待っています`); continue; } } this.say.set(x.i, `${via}${step.name}仕事をしています`); continue; }
        const r = step.do, text = `${via}${VERB[r]}`; if (r === 'gather' || r === 'hunt') { if (r === 'gather') wish.add(step.item); if ([...jobs.values()].includes(r) || seat(r)) this.say.set(x.i, text); else this.say.set(x.i, `${via}手のあいた仲間を待っています`); continue; }
        if (F.active.some(o => o.auto && o.kind === r && (r !== 'mine' || o.item === step.item))) { this.say.set(x.i, text); continue; } const f = left.length ? take(r === 'mine' ? 'dig' : r === 'draw' ? 'haul' : r) : null; if (!f) { this.say.set(x.i, `${via}手のあいた仲間を待っています`); continue; }
        const base = { lat: v.lat, lon: v.lon, rot: 0, w: 1, h: 1, who: [f.key], box: box.id, auto: true as const }, made = r === 'wood' ? (g => g && F.add({ ...base, ...g, kind: 'wood' }))(h.grove(toDir(v) as Vec3)) : r === 'mine' ? F.add({ ...base, kind: 'mine', item: step.item, level2: Math.min(BATCH, step.n + 2) }) : r === 'draw' ? F.add({ ...base, kind: 'draw' }) : F.add({ ...base, kind: 'fish', level: 5 }); if (await made) this.say.set(x.i, text); else { left.push(f); this.say.set(x.i, `⚠️ 近くに、${short(step.item)}を取れる所がありません`); }
      }
      if (!hungry) eat(left.length); H.wish = wish.size ? wish : null; for (const f of idle) if (this.free(f)) this.job(f, jobs.get(f) ?? (left.includes(f) && H.farmJob((o, k) => h.suit(o as never, k), h.wet()) ? 'farm' : null));
    } catch (e) { h.oops(e); } finally { this.busy = false; }
  }
}
export { nextGoalNumber };
/** ＋を押したときの次の数。少ないうちは細かく */
function nextGoalNumber(n: number, by: 1 | -1) { const s = by > 0 ? n < 10 ? 2 : n < 40 ? 5 : 20 : n <= 10 ? 2 : n <= 40 ? 5 : 20; return Math.max(0, Math.min(999, n + by * s)); }
