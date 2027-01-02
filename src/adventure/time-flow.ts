// 時間の操作：一時停止・早送り・描かない早送り。画面には触れない。
// 早送りの間も、だれも特別に速く動かさない。遊びの時計を先へ進め、その分を「留守の計算」（away.ts）で進める。だから食べ物も材料も、ふつうの暮らしと同じだけ減り、同じだけ増える
import { ITEMS } from '@et/game/data';
import { foodKcal } from '@et/game/people';
import type { AwayLife } from './away';
import { CABIN_STAGES, HOUSES, eatInto, isWater, type Around, type Camp, type Fire, type House, type HouseKind } from './camp';
import { DAY_MS } from './nature';
import type { Folk, People } from './people';
import { stepNeeds } from '@et/game/people';
import { body } from './people';
import type { VillageWork } from './village';

export const RATES = [2, 5, 10] as const; export type Rate = (typeof RATES)[number];
export type Mode = 'play' | 'pause' | 'fast' | 'skip';
/** 描かない早送りで、計算に使う時間の割合（残りは休む）。熱くしないため。iPhone で測って決める仮の数 */ export const DUTY = 0.25;
/** 1回に進める長さ [遊びの分] */ export const STEP = 30;
/** 同じわけでは、この日数の間は止めない [日] */ export const AGAIN = 2;
export interface FlowHost {
  camp: Camp; away: AwayLife; people: People; hamlet: VillageWork;
  /** 休んでいる所のようす */ env(): Around; rain(f: Fire): boolean; hour(): number; /** 水を飲める所が近いか */ water(): boolean; /** 村の中にいるか */ home(): boolean;
  /** 近くの危ない動物の名前 */ foe(): string | null; /** 村に来ている旅人の組の番号 */ guests(): number[];
  /** 畑・囲い・わなを今まで進める。知らせを返す */ tend(): string[]; /** 遊びの1時間ごと：旅人・寝床など */ hourly(): void; /** 画面の時計も同じだけ進める [分] */ clock(min: number): void;
  flush(): Promise<unknown>; /** モードが変わった。why：自動でもどしたわけ */ changed(why: string): void; oops(e: unknown): void;
}
export interface Trip { /** 進んだ長さ [日] */ days: number; pop: [number, number]; food: [number, number]; /** 初めてできた物 */ first: string[]; notes: string[]; why: string }
const safe = (i: string) => !isWater(i) && foodKcal(i) > 0 && !ITEMS[i]?.food?.rawRisk, MARK = ['tool', 'weapon', 'armor'];

export class TimeFlow {
  mode: Mode; rate: Rate = 2; private owe = 0; private busy = false; private tendIn = 0; private hourIn = 0; private asleep = false; private halt = ''; private told = new Map<string, number>(); private seenHere = new Set<number>(); private starving = new Map<string, number>(); private had = new Set<string>(); private from = { at: 0, pop: 0, food: 0 };
  /** 1回に続けて計算する時間 [ms] */ slice = 12;
  first: string[] = []; notes: string[] = [];
  constructor(private h: FlowHost) { this.mode = h.camp.clock.hold === undefined ? 'play' : 'pause'; }
  /** 早送りの間、主人公は眠っているか */ get sleeping() { return this.moving && this.asleep; }
  get moving() { return this.mode === 'fast' || this.mode === 'skip'; }
  // ---------- 切りかえ ----------
  pause() { if (this.mode === 'skip') return; if (this.mode === 'fast') this.land(); this.h.camp.pause(); this.set('pause'); void this.h.camp.save().catch(this.h.oops); }
  play(why = '') {
    if (this.mode === 'skip') { this.halt = why || 'ここで止めました'; return; } if (this.mode === 'play') return; if (this.mode === 'pause') { this.h.camp.resume(); this.h.away.resync(); } else this.land(); this.set('play', why); void this.h.camp.save().catch(this.h.oops);
  }
  fast(r: Rate) { if (this.mode === 'skip') return; if (this.mode === 'pause') this.play(); this.rate = r; if (this.mode !== 'fast') this.start(); this.set('fast'); }
  private set(m: Mode, why = '') { this.mode = m; this.h.changed(why); }
  private food() { return this.h.hamlet.days(this.h.people.residents.length); }
  private start() {
    const h = this.h, t = h.camp.real(); this.owe = this.tendIn = this.hourIn = 0; this.halt = ''; this.first = []; this.notes = []; this.starving.clear(); this.asleep = false; this.had = this.things(); this.seenHere = new Set(h.guests()); this.from = { at: t, pop: h.people.residents.length, food: this.food() };
    this.told.clear(); if (h.people.residents.length && this.from.food < 1) this.told.set('food', t); /* はじめから足りないときは、それを理由にすぐ止めない */ for (const f of h.people.residents) if ((f.p.hp ?? 100) < 40) this.told.set('weak', t); h.away.flowing = true;
  }
  /** 早送りを終える。とちゅうの人は、今いるはずの所に立つ */
  private land() { this.h.away.flowing = false; this.owe = 0; this.asleep = false; }
  /** 結果のまとめ */
  trip(why = ''): Trip { return { days: (this.h.camp.real() - this.from.at) / DAY_MS, pop: [this.from.pop, this.h.people.residents.length], food: [this.from.food, this.food()], first: [...this.first], notes: [...this.notes], why }; }
  /** 知らせを1行残す */
  note(t: string) { if (!this.notes.includes(t)) this.notes.push(t); if (this.notes.length > 12) this.notes.shift(); }

  // ---------- 早送り（景色は見えたまま） ----------
  /** 毎こま。dt：実時間 [秒]。計算が間に合わない間は進めないので、重い端末では自然にゆっくりになる */
  frame(dt: number) {
    if (this.mode !== 'fast') return; this.owe = Math.min(STEP, this.owe + (this.rate - 1) * dt); const now = this.h.camp.real(); if (this.owe < 1 || this.busy || this.h.away.working || this.h.away.due(now)) return;
    const m = this.owe; this.owe = 0; this.busy = true; void this.ahead(m, false).then(w => { if (w && this.mode === 'fast') this.play(w); }).catch(this.h.oops).finally(() => { this.busy = false; });
  }
  // ---------- 描かない早送り ----------
  /** days 日先まで。events：旅人や初めての物でも止める。show：進むたびに呼ぶ */
  async skip(days: number, events: boolean, show: () => void = () => {}, rest: (ms: number) => Promise<unknown> = ms => new Promise(r => setTimeout(r, ms))): Promise<Trip> {
    const h = this.h; if (this.mode === 'skip' || this.busy) return this.trip(); if (this.mode !== 'play') this.play(); this.start(); this.set('skip'); const end = h.camp.real() + days * DAY_MS; let why = '', saved = performance.now();
    try {
      while (!why && !this.halt && end - h.camp.real() > 500) {
        const t0 = performance.now(); do { why = await this.ahead(Math.min(STEP, (end - h.camp.real()) / 1000), events); let n = 0; do { h.away.tick(200); await h.away.idle(); } while (h.away.due(h.camp.real()) && ++n < 500); } while (!why && !this.halt && end - h.camp.real() > 500 && performance.now() - t0 < this.slice);
        show(); if (performance.now() - saved > 10_000) { await h.flush(); saved = performance.now(); } await rest(Math.max(4, (performance.now() - t0) * (1 / DUTY - 1)));
      }
    } catch (e) { h.oops(e); why = '計算を続けられなかったので、止めました'; }
    const t = this.trip(why || this.halt); this.halt = ''; this.land(); for (let n = 0; n < 50 && h.away.catching; n++) { h.away.tick(200); await h.away.idle(); } this.set('play'); await h.camp.save(); await h.flush(); return t;
  }
  // ---------- 中身 ----------
  /** min 分だけ先へ進める。止めるわけがあれば返す */
  private async ahead(min: number, events: boolean): Promise<string> {
    const h = this.h; if (!(min > 0)) return ''; await this.live(min); h.clock(min); this.tendIn += min; this.hourIn += min; if (this.tendIn < STEP - 0.5) return this.danger(); this.tendIn = 0; for (const t of h.tend()) this.note(t); if (this.hourIn >= 59) { this.hourIn = 0; h.hourly(); } return this.danger() || this.news(events);
  }
  /** 村の人といっしょに休めるか */ snug() { return this.h.home() && this.h.people.residents.length > 0; }
  /** 主人公と、いっしょにいる仲間の暮らし。村では、住民と同じように村の食べ物と水で暮らす */
  private async live(min: number) {
    const h = this.h, c = h.camp, b = c.body, hour = h.hour(), night = hour < 5.5 || hour > 20.5; if (this.asleep ? b.fatigue <= 2 && !night : b.fatigue > 75 || (night && b.fatigue > 20)) this.asleep = !this.asleep;
    const home = h.home(), roof = home && h.hamlet.houses().some(x => x.kind === 'shelter' || (x.kind === 'cabin' && x.stage === CABIN_STAGES)), e = h.env(); c.run(min, this.asleep ? 'sleep' : 'rest', { ...e, shelter: e.shelter || roof, bed: e.bed || roof, wet: e.wet && !roof }, true, f => h.rain(f));
    if (roof || this.snug()) b.temp = Math.min(38, Math.max(36.2, b.temp)); // 村の人といっしょなら、暑さ寒さをしのげる（簡略化。住民も、今は寒さで弱らない）
    if (b.water < 1.4) { if (h.water()) b.water = 3; else await this.sip(home); } for (let n = 0; n < 3 && b.kcal < 1300; n++) if (!await this.dine(home)) break;
    for (const f of h.people.mates) { if (f.away) continue; const p = f.p; stepNeeds(p, min, hour); body(p, min, false); if ((p.water ?? 3) < 1 && (h.water() || b.water > 2)) p.water = 3; if (p.kcal < 1150) await this.dine(home, f); }
  }
  /** 食べる。村の物置から、無ければ持ち物から。いちばん多くある物を選ぶ */
  private async dine(home: boolean, who: Folk | null = null): Promise<boolean> {
    const c = this.h.camp, best = (o: Record<string, number> = {}) => Object.entries(o).filter(([i, n]) => n > 0 && safe(i)).map(([i, n]) => ({ i, n, k: c.foodOf(i)?.kcal || foodKcal(i) })).filter(x => x.k > 0).sort((a, z) => z.n * z.k - a.n * a.k)[0], box = home ? this.h.hamlet.houses('storage').map(h => ({ h, b: best(h.items) })).filter(x => x.b).sort((a, z) => z.b!.n * z.b!.k - a.b!.n * a.b!.k)[0] : undefined;
    const need = 2100 - (who ? who.p.kcal : c.body.kcal), take = (x: { n: number; k: number }) => Math.min(x.n, Math.max(1, Math.ceil(Math.min(900, need) / x.k))); const eat = (b: Camp['body'], i: string, n: number) => { const f = c.foodOf(i)!; if (!who) eatInto(b, { ...f, kcal: f.kcal * n, protein: f.protein * n, fat: f.fat * n, carb: f.carb * n, vitC: f.vitC * n, water: f.water * n }, false); };
    if (box) { const { i } = box.b!, n = take(box.b!), id = box.h.id; const ok = await c.op(() => (c.houses.find(x => x.id === id)?.items?.[i] ?? 0) >= n, (b, _, l: House[]) => { const o = l.find(x => x.id === id)!; o.items = { ...o.items, [i]: o.items![i] - n }; if (!o.items[i]) delete o.items[i]; eat(b, i, n); }); if (ok) { this.h.away.ate(i, n); if (who) who.p.kcal = Math.min(2600, who.p.kcal + foodKcal(i) * n); } return ok; }
    const m = best(c.bag()); if (!m) return false; const n = take(m), ok = await c.op(h => { if (!(h.items[m.i] >= n)) return false; h.items[m.i] -= n; return true; }, b => eat(b, m.i, n)); if (ok && who) who.p.kcal = Math.min(2600, who.p.kcal + foodKcal(m.i) * n); return ok;
  }
  /** 水場が遠いとき：物置か手もとの、くんだ水を飲む。入れ物は残る */
  private async sip(home: boolean): Promise<boolean> {
    const c = this.h.camp, id = home ? this.h.hamlet.houses('storage').find(x => (x.items?.water_bark ?? 0) > 0)?.id : undefined; if (id !== undefined) return c.op(() => (c.houses.find(x => x.id === id)?.items?.water_bark ?? 0) > 0, (b, _, l: House[]) => { const o = l.find(x => x.id === id)!, n = o.items!.water_bark - 1; o.items = { ...o.items, water_bark: n, bark_container: (o.items!.bark_container ?? 0) + 1 }; if (!n) delete o.items.water_bark; b.water = 3; });
    const own = ['boiled_water', 'water_bark'].find(i => (c.bag()[i] ?? 0) > 0); return !!own && await c.eat(own) !== null;
  }
  // ---------- 止めるわけ ----------
  /** 前に同じわけで止めてから、日がたっていなければ止めない */
  private once(k: string, text: string): string { const t = this.h.camp.real(), old = this.told.get(k); if (old !== undefined && t - old < AGAIN * DAY_MS) return ''; this.told.set(k, t); return text; }
  private danger(): string {
    const h = this.h, b = h.camp.body, foe = h.foe(); if (foe && this.mode === 'fast') return `${foe}が近くにいます`; if (b.hp < 40) return '体力が少なくなっています'; if (b.kcal < 150) return 'あなたの食べ物がありません'; if (b.water < 0.3) return 'あなたの飲み水がありません'; if (b.temp < 35.2) return '体が冷えきっています。服か火、屋根がいります'; if (b.temp > 39.3) return '体が熱くなりすぎています';
    const l = h.people.residents, t = h.camp.real(); for (const f of l) { if (f.p.kcal > 0) this.starving.delete(f.key); else if (!this.starving.has(f.key)) this.starving.set(f.key, t); } const weak = l.find(f => (f.p.hp ?? 100) < 40 || t - (this.starving.get(f.key) ?? t) > DAY_MS / 2); if (weak) { const w = this.once('weak', `${weak.p.name}が弱っています`); if (w) return w; }
    return l.length && this.food() < 1 ? this.once('food', '村の食べ物が、1日分より少なくなりました') : '';
  }
  /** 今ある物の種類：でき上がった建物と、道具・武器・服・金属 */
  private things(): Set<string> {
    const o = new Set<string>(), add = (l: Record<string, number>) => { for (const [i, n] of Object.entries(l)) if (n > 0 && ITEMS[i] && (MARK.includes(ITEMS[i].category) || /_(bar|ingot)$/.test(i))) o.add(`i:${i}`); }; for (const h of this.h.camp.houses) { if (h.kind !== 'cabin' || h.stage === CABIN_STAGES) o.add(`h:${h.kind}`); add(h.items ?? {}); } add(this.h.camp.bag()); for (const f of this.h.people.all) if (f.p.role !== 'wild') { add(Object.fromEntries(f.p.bag)); if (f.p.arm) add({ [f.p.arm]: 1 }); } return o;
  }
  private news(events: boolean): string {
    let why = ''; for (const k of this.things()) { if (this.had.has(k)) continue; this.had.add(k); const id = k.slice(2), n = k[0] === 'h' ? `${HOUSES[id as HouseKind].icon} ${HOUSES[id as HouseKind].name}` : `${ITEMS[id].icon} ${ITEMS[id].name}`; this.first.push(n); why ||= `初めて「${n}」ができました`; } if (this.first.length > 40) this.first.splice(0, this.first.length - 40);
    const here = this.h.guests(), come = here.some(i => !this.seenHere.has(i)); this.seenHere = new Set([...this.seenHere, ...here]); if (come) { this.note('🎒 旅人が来ました'); if (events || this.mode === 'fast') return '旅人が着きました'; } return events ? why : '';
  }
}
