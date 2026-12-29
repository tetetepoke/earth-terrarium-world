// 仲間への指示を進める頭脳（画面を使わない）。誰が、どこへ行き、何をするかを1つずつ決める。
// 決まり：歩いて行かないと何もできない。物は、地面・木・物置から取った分だけ。持ち場は先に予約し、取る量は保存の瞬間に計算し直す
// 新しい仕事（狩り・農業・料理・建築・警備・精錬）は、KINDS に1行足し、next() に手順を足す
import type { Vec3 } from '@et/sim/cubesphere';
import { ITEMS } from '@et/game/data';
import { bagAdd, bagRemove, foodKcal } from '@et/game/people';
import { CROPS } from '@et/game/village';
import { HARD, type Layer } from '../terrain/strata';
import { comb } from '../terrain/vec';
import { toDir, toGeo, type GeoPos } from '../world/geo';
import type { Hands } from '../world/store';
import type { House } from './camp';
import { likes, poured } from './soil';
import { baitsIn, hooked, isRod, land, weigh as weighFish, type FishDef, type Water } from './fish';
import { biteOf, DIGGERS, FILLERS, UNIT, YIELD, bestDigger, fillable, gain, spend, type Pile } from './dig-tools';
import { WHY, frameAt, type Digging, type Frame3, type Move, type Plan, type Trouble, type Vert } from './dig';
import type { Fellow, SavedFolk } from './folk-save';
import type { Kind, Nature } from './nature';
import { MAX_ORDERS, type Group, type Order, type OrderKind } from './order-save';
import type { Folk, Task } from './people';
import { axeIn, chopOf, isAxe } from './invent';
import { haulOf, isCart } from './parts';
import { MATTER } from '../world/matter';
import { frameOf } from './yard';
export type { Group, Order, OrderKind } from './order-save';

export const KINDS: Record<OrderKind, { icon: string; name: string; note: string; skill: Craft }> = {
  level: { icon: '⛰️', name: '整地', note: '範囲を平らにする。高い所を掘り、低い所へ運んで盛る', skill: 'dig' },
  dig: { icon: '⛏️', name: '掘る', note: '決めた深さまで掘り、出た土や石を物置へ運ぶ', skill: 'dig' },
  fill: { icon: '🟤', name: '埋め戻す', note: '掘った所を、元の地面の高さまで埋める', skill: 'dig' },
  canal: { icon: '🌊', name: '水路', note: '近くの川や池から、選んだ所まで水を引く。奥から掘り、最後に水が入る', skill: 'dig' },
  wood: { icon: '🪓', name: '木を切る', note: '範囲の木を切り倒し、丸太と枝を物置へ運ぶ', skill: 'wood' },
  haul: { icon: '📦', name: '運ぶ', note: '物置や現場に積んだ物を、別の物置へ運ぶ', skill: 'haul' },
  draw: { icon: '🥣', name: '水くみ', note: '物置の空の入れ物に水をくんで、物置へもどす', skill: 'haul' },
  water: { icon: '💧', name: '水やり', note: '範囲の畑を見回り、乾いたら水をやる。やめるまで続ける', skill: 'haul' },
  fish: { icon: '🎣', name: '釣り', note: '選んだ所の水辺で魚を釣り、物置へ運ぶ。魚が減ったら、増えるまで休む', skill: 'fish' }
};
/** 地面を変える仕事 */ export const EARTHY = (k: OrderKind) => k === 'level' || k === 'dig' || k === 'fill' || k === 'canal';
export const GROUPS: Record<Group, string> = { all: '全部', earth: '土・砂・粘土', wood: '木材', stone: '石・鉱石', food: '食べ物' };
const WOOD = new Set(['log', 'log_short', 'branch', 'dry_branch', 'bark', 'leaves', 'board']), ROCKS = new Set(['stone', 'flint', 'copper_ore', 'placer_ore', 'rock_salt', 'bauxite', ...Object.entries(MATTER).filter(([, m]) => m.kind === 'ore').map(([i]) => i)]);
export const inGroup = (i: string, g: Group = 'all') => g === 'all' || (g === 'earth' ? FILLERS.includes(i) : g === 'wood' ? WOOD.has(i) : g === 'stone' ? ROCKS.has(i) : ['food', 'dish'].includes(ITEMS[i]?.category));
const isTool = (i: string) => ['tool', 'weapon', 'armor'].includes(ITEMS[i]?.category), isFood = (i: string) => ['food', 'dish'].includes(ITEMS[i]?.category);
/** 持てる量。土や石は1つで1、丸太は3、軽い物は0.25 */
export const CARRY = 8, weigh = (i: string) => i === 'log' ? 3 : i === 'log_short' ? 1.5 : FILLERS.includes(i) || ROCKS.has(i) ? 1 : isFood(i) || isTool(i) ? 0 : 0.25;
export const loadOf = (p: Fellow) => p.bag.reduce((a, [i, n]) => a + weigh(i) * n, 0);
/** 持っている荷車。無ければ null */ export const cartOf = (p: Fellow): string | null => p.bag.map(b => b[0] as string).filter(isCart).sort((a, b) => haulOf(b) - haulOf(a))[0] ?? null;
/** その人が一度に運べる量。荷車があると増える */ export const capOf = (p: Fellow) => { const c = cartOf(p); return c ? Math.round(CARRY * haulOf(c)) : CARRY; };
export type Craft = 'dig' | 'wood' | 'haul' | 'fish';
/** 釣れる水辺：立つ所、水の場所、すめる魚、残っている数 */ export interface Bank { stand: Vec3; at: Vec3; zone: string; water: Water; fish: FishDef[]; left: number }
/** 得意さ 0〜1。はじめは個性で決まり、働くほど上がる */
export const apt = (p: Fellow, k: Craft): number => (p.skill as Record<string, number> | undefined)?.[k] ?? 0.1 + 0.3 * (k === 'wood' ? p.traits.brave : k === 'fish' ? p.traits.curious : k === 'haul' ? (p.traits.diligent + p.traits.kind) / 2 : p.traits.diligent);
const train = (p: Fellow, k: Craft, d = 0.003) => { p.skill = { ...p.skill, [k]: Math.min(1, apt(p, k) + d) } as Fellow['skill']; };
/** 体の具合による働きの速さ */
export const vigor = (p: Fellow) => (p.kcal < 500 ? 0.6 : 1) * ((p.water ?? 3) < 0.5 ? 0.6 : 1) * (p.energy < 20 ? 0.7 : 1) * ((p.hp ?? 100) < 40 ? 0.5 : 1);
/** 主人公と比べた速さ */ const PACE = 0.5;
const speedOf = (p: Fellow, k: Craft) => PACE * (0.6 + 0.8 * apt(p, k)) * vigor(p);
const safe = (i: string) => foodKcal(i) > 0 && !ITEMS[i].food?.rawRisk;
/** 1回の食事で食べる数。おなかが足りるまで、12個まで */ const meal = (p: Fellow, i: string, have: number) => Math.max(0, Math.min(have, 12, Math.max(1, Math.floor((1400 - p.kcal) / foodKcal(i)))));
/** 畑の種になる食べ物。少し残しておく */ const SEEDS = new Set(Object.values(CROPS).map(c => c.seed as string));
export const tools = (p: Fellow): Record<string, number> => Object.fromEntries(p.bag.filter(([i]) => isTool(i)));

export interface Tree { id: string; k: Kind; shape: number; size: number; at: Vec3 }
export interface Host {
  D: Digging; R: number; houses(): House[]; nature: Pick<Nature, 'felling' | 'stock' | 'record'>; clock(): number; now(): number;
  /** 範囲の、立っている木。まだ読めていなければ null */ trees(inside: (d: Vec3) => boolean, at: Vec3): Tree[] | null;
  /** 近くの、そのまま食べられる実 */ fruit(from: Vec3): { id: string; k: Kind; at: Vec3 } | null; /** 歩いて行ける水ぎわ */ water(from: Vec3): Vec3 | null; /** 釣れる水辺。近い順 */ banks(at: Vec3): Bank[]; /** 掘るとミミズがいる土地か */ worms(at: Vec3): boolean;
  commit(moves: () => Move[], work: (h: Hands) => boolean | { id: string; stock: Record<string, number>; felled?: true }[], live?: (b: unknown, f: unknown, p: House[]) => void): Promise<boolean>;
  snap(): SavedFolk[]; folk(): Folk[]; orders(): Order[]; say(t: string): void; discover(id: string, at: GeoPos): Promise<boolean>; toppled(t: Tree): void; picked(): void; /** 頼まれごとが終わった人 */ freed(f: Folk): void; oops(e: unknown): void;
}
interface Goal { v: Vert; to: number; key: string }

export class Foreman {
  list: Order[]; private goals = new Map<number, Goal[]>(); private claims = new Map<string, { who: string; until: number; at: Vec3 }>(); private busy = new Set<string>(); private hard = new Map<number, Set<string>>();
  /** 進まないわけ */ readonly why = new Map<number, string>(); /** 1人ずつの、今していること */ readonly doing = new Map<string, string>(); private pace = new Map<number, { t: number; left: number; sec: number }>(); private dry = new Map<string, number>();
  constructor(private h: Host) { this.list = structuredClone(h.orders()); }
  frame(o: Pick<Order, 'lat' | 'lon' | 'rot'>): Frame3 { const f = frameOf(o); return frameAt(f.d, f.z); }
  of(f: Folk): Order | null { return this.list.find(o => o.state === 'on' && o.who.includes(f.key)) ?? null; }
  /** 休み中もふくめて、頼まれている物 */ held(f: Folk): Order | null { return this.list.find(o => o.state !== 'done' && o.who.includes(f.key)) ?? null; }
  get active() { return this.list.filter(o => o.state !== 'done'); }
  private gap(a: Vec3, b: Vec3) { return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) * this.h.R; }
  private site(o: Order) { return toDir(o) as Vec3; }
  /** 現場の山を置く所：範囲の手前のふち */
  heap(o: Order): Vec3 { const F = this.frame(o), z = o.kind === 'canal' ? o.h + 2 : -(o.h + (o.kind === 'level' || o.kind === 'dig' ? 2.6 : 1)), v = comb([F.at, 1], [F.z, z / this.h.R]), l = Math.hypot(...v); return [v[0] / l, v[1] / l, v[2] / l]; }
  box(id: number | null | undefined): House | null { return id === null || id === undefined ? null : this.h.houses().find(b => b.id === id && b.kind === 'storage') ?? null; }
  private near(d: Vec3, far = 150) { return this.h.houses().filter(b => b.kind === 'storage' && this.gap(toDir(b) as Vec3, d) < far).sort((a, b) => this.gap(toDir(a) as Vec3, d) - this.gap(toDir(b) as Vec3, d)); }

  // ---------- 目標と進み具合 ----------
  plan(o: Pick<Order, 'kind' | 'lat' | 'lon' | 'rot' | 'w' | 'h' | 'level'>): Plan | Trouble { const F = this.frame(o), D = this.h.D; return o.kind === 'canal' ? D.canal(F, o.w, o.h, o.level!) : o.kind === 'dig' ? D.carve(F, o.w, o.h, o.level!) : o.kind === 'fill' ? D.restore(F, o.w, o.h) : D.level(F, o.w, o.h, o.level); }
  private cells(o: Order): Goal[] { let g = this.goals.get(o.id); if (!g) { const p = this.plan(o); if (typeof p === 'string' && p !== 'none') this.why.set(o.id, WHY[p]); this.goals.set(o.id, g = typeof p === 'string' ? [] : p.moves.map(m => ({ v: m.v, to: m.to, key: `${m.v.f}/${m.v.i}/${m.v.j}` }))); } return g; }
  private gapOf(g: Goal) { return this.h.D.E.now(g.v.f, g.v.i, g.v.j) - g.to; }
  /** 残りの量 [m³]：掘る分と、盛る分 */
  left(o: Order): { cut: number; fill: number } { let cut = 0, fill = 0; const area = new Map<string, number>(); for (const g of this.cells(o)) { const d = this.gapOf(g); if (!d) continue; const k = `${g.v.i >> 6}/${g.v.j >> 6}`; let a = area.get(k); if (a === undefined) area.set(k, a = this.h.D.area(g.v)); if (d > 0) cut += d * a / 1000; else fill -= d * a / 1000; } return { cut, fill }; }
  inside(o: Pick<Order, 'lat' | 'lon' | 'rot' | 'w' | 'h'>, d: Vec3, pad = 0): boolean { const F = this.frame(o), q = comb([d, this.h.R], [F.at, -this.h.R]), x = q[0] * F.x[0] + q[1] * F.x[1] + q[2] * F.x[2], z = q[0] * F.z[0] + q[1] * F.z[1] + q[2] * F.z[2]; return Math.abs(x) <= o.w + pad && Math.abs(z) <= o.h + pad; }
  trees(o: Pick<Order, 'lat' | 'lon' | 'rot' | 'w' | 'h'>) { return this.h.trees(d => this.inside(o, d), toDir(o) as Vec3); }
  /** 運ぶ元に、まだある数 */
  private stock(o: Order): Record<string, number> { const s = (o.from ?? 0) < 0 ? this.list.find(x => x.id === -o.from!)?.pile : this.box(o.from)?.items; return Object.fromEntries(Object.entries(s ?? {}).filter(([i, n]) => n > 0 && inGroup(i, o.group))); }
  /** 進み具合 0〜1 */
  progress(o: Order): number { if (o.state === 'done') return 1; if (o.kind === 'water') { const f = this.plots(o); return f.length ? f.filter(h => !this.dryPlot(h)).length / f.length : 0; } if (!EARTHY(o.kind)) return o.total ? Math.min(1, o.done / o.total) : 0; const l = this.left(o); return o.total ? Math.max(0, Math.min(0.999, 1 - (l.cut + l.fill) / o.total)) : 0; }
  private units(o: Order) { if (!EARTHY(o.kind)) return Math.max(0, o.total - o.done); const l = this.left(o); return l.cut + l.fill; }
  /** あと何秒か。30秒以上はたらいていれば、実際の速さから。働く人がいなければ null */
  eta(o: Order): number | null {
    const left = this.units(o), team = this.h.folk().filter(f => o.who.includes(f.key)); if (!team.length || o.state !== 'on' || o.kind === 'water') return null; let m = this.pace.get(o.id); const t = this.h.clock(); if (!m) this.pace.set(o.id, m = { t, left, sec: 0 });
    if (t - m.t > 30 && m.left - left > 1e-6) { m.sec = (t - m.t) / (m.left - left); if (t - m.t > 240) this.pace.set(o.id, { t, left, sec: m.sec }); } return m.sec ? left * m.sec : this.guess(o, team.map(f => f.p));
  }
  /** はじめる前の見積もり [秒]：作業の時間と、物置までの行き帰り */
  guess(o: Order, team: Fellow[]): number {
    if (!team.length || o.kind === 'water') return 0; if (o.kind === 'fish') return Math.ceil(o.total / 2.2 / team.reduce((a, p) => a + chance(p), 0)) * 34; if (o.kind === 'draw') { const s = this.box(o.box), w = s && this.h.water(toDir(s) as Vec3); return Math.ceil(o.total / POTS / team.length) * ((w && s ? this.gap(w, toDir(s) as Vec3) : 60) * 2 / 1.8 + 8); } const b = this.box(o.box), far = b ? this.gap(toDir(b) as Vec3, this.site(o)) : 6, each = (k: Craft) => team.reduce((a, p) => a + speedOf(p, k), 0); if (o.kind === 'haul') { const s = (o.from ?? 0) > 0 ? this.box(o.from) : this.list.find(x => x.id === -o.from!), d = s && b ? this.gap(toDir(s) as Vec3, toDir(b) as Vec3) : 20, w = Object.entries(this.stock(o)).reduce((a, [i, n]) => a + weigh(i) * n, 0); return Math.ceil(w / team.reduce((a, p) => a + capOf(p), 0)) * (d * 2 / 1.8 + 5); }
    if (o.kind === 'wood') return o.total * (7 / each('wood') * 1 + (10 + (b ? 2 * far * 2 / 1.8 : 0)) / team.length); const l = this.left(o), bag = { ...tools(team[0]) }; for (const s of this.near(this.site(o))) for (const i of Object.keys(s.items ?? {})) if (DIGGERS[i]) bag[i] = 1; const t = DIGGERS[bestDigger(bag, 1) ?? bestDigger(bag, 0)!], out = Math.max(0, l.cut - l.fill), work = (l.cut + l.fill) / (t.rate * each('dig')); return 30 + work + (l.cut * 4 + l.fill * 14 + (b ? out / 2 * (far * 2 / 1.8 + 4) : 0)) / team.length;
  }

  /** 見積もりのために作った、仮の目標を消す */
  forget(id: number) { this.goals.delete(id); this.why.delete(id); }
  // ---------- 指示の出し入れ ----------
  /** 指示の一覧だけを変えて保存する */
  private edit(f: (l: Order[]) => boolean): Promise<boolean> { let next: Order[] = []; return this.h.commit(() => [], h => { next = structuredClone(this.list); if (!f(next)) return false; h.orders = next; h.people = this.h.snap(); return true; }).then(ok => { if (ok) this.list = next; return ok; }); }
  async add(o: Omit<Order, 'id' | 'made' | 'done' | 'state' | 'pile' | 'loose' | 'total'>): Promise<Order | null> {
    let total = 0; const probe = { ...o, id: 0, made: 0, done: 0, state: 'on', pile: {}, loose: {}, total: 0 } as Order; if (o.kind === 'wood') total = this.trees(o)?.length ?? 0; else if (o.kind === 'water') total = this.plots(o).length; else if (o.kind === 'fish') total = this.h.banks(toDir(o) as Vec3).length ? Math.max(1, Math.round(o.level ?? 10)) : 0; else if (o.kind === 'draw') total = this.box(o.box)?.items?.bark_container ?? 0; else if (o.kind === 'haul') total = Object.values(this.stock(probe)).reduce((a, n) => a + n, 0); else { const p = this.plan(o); if (typeof p === 'string') return null; total = p.cut + p.fill; } if (total <= 0 || !o.who.length) return null;
    const id = Math.max(0, ...this.list.map(x => x.id)) + 1, ok = await this.edit(l => { if (l.length >= MAX_ORDERS) { const k = l.findIndex(x => x.state === 'done' && !Object.keys(x.pile).length); if (k < 0) return false; l.splice(k, 1); } for (const x of l) if (x.state !== 'done') x.who = x.who.filter(w => !o.who.includes(w)); l.push({ ...o, id, total, done: 0, state: 'on', made: this.h.now(), pile: {}, loose: {} }); return true; }); return ok ? this.list.find(x => x.id === id)! : null;
  }
  /** 人を替える・休む・再開する */
  team(id: number, who: string[]) { return this.edit(l => { const o = l.find(x => x.id === id); if (!o) return false; for (const x of l) if (x.id !== id && x.state !== 'done') x.who = x.who.filter(w => !who.includes(w)); o.who = who; return true; }); }
  pause(id: number, on: boolean) { this.pace.delete(id); return this.edit(l => { const o = l.find(x => x.id === id); if (!o || o.state === 'done') return false; o.state = on ? 'on' : 'pause'; return true; }); }
  /** 指示から外す */
  async release(f: Folk) { const o = this.held(f); if (!o) return; this.drop(f); await this.edit(l => { const x = l.find(y => y.id === o.id); if (!x) return false; x.who = x.who.filter(k => k !== f.key); return true; }); this.doing.delete(f.key); }
  /** 指示を終える。現場に積んだ物が残っていれば、「済み」にして山は残す */
  async close(id: number, note = '') {
    const o = this.list.find(x => x.id === id); if (!o) return; const who = this.h.folk().filter(f => o.who.includes(f.key)); const ok = await this.edit(l => { const k = l.findIndex(x => x.id === id); if (k < 0) return false; l[k].state = 'done'; l[k].who = []; if (!Object.keys(l[k].pile).length) l.splice(k, 1); return true; });
    if (!ok) return; this.goals.delete(id); this.hard.delete(id); this.why.delete(id); this.pace.delete(id); for (const f of who) { this.drop(f); this.doing.delete(f.key); this.h.freed(f); } if (note) this.h.say(note);
  }
  drop(f: Folk) { f.task = null; for (const [k, c] of this.claims) if (c.who === f.key) this.claims.delete(k); }
  /** 現場の山を、主人公が受け取る */
  async collect(id: number): Promise<Record<string, number> | null> { let got: Record<string, number> = {}; let next: Order[] = []; const ok = await this.h.commit(() => [], h => { next = structuredClone(this.list); const k = next.findIndex(x => x.id === id); if (k < 0 || !Object.keys(next[k].pile).length) return false; got = next[k].pile; next[k].pile = {}; for (const [i, n] of Object.entries(got)) h.items[i] = (h.items[i] ?? 0) + n; if (next[k].state === 'done') next.splice(k, 1); h.orders = next; return true; }); if (ok) this.list = next; return ok ? got : null; }
  /** 仲間の荷物を受け取る（id が null なら、材料を全部）・道具を渡す */
  take(f: Folk, id: string | null) { return this.tx(f, () => [], h => { const l = f.p.bag.filter(([i]) => id ? i === id : !isFood(i) && !isTool(i)); if (!l.length) return false; for (const [i, n] of l.map(x => [...x] as [string, number])) { h.items[i] = (h.items[i] ?? 0) + n; bagRemove(f.p, i as never, n); if (f.p.wear?.[i]) { h.wear[i] = Math.max(h.wear[i] ?? 0, f.p.wear[i]); delete f.p.wear[i]; } } return true; }); }
  lend(f: Folk, id: string) { return this.tx(f, () => [], h => { if (!(h.items[id] > 0) || !isTool(id) || f.p.bag.some(b => b[0] === id)) return false; h.items[id]--; bagAdd(f.p, id as never, 1); f.p.wear = { ...f.p.wear, [id]: h.wear[id] ?? 0 }; h.wear[id] = 0; return true; }); }

  // ---------- 1人ずつ、次にすること ----------
  /** 仲間の荷物と、地面・物置・指示を、1回の書き込みで変える。だめなら、荷物も元に戻す */
  private async tx(f: Folk, moves: () => Move[], work: (h: Hands, l: Order[]) => boolean | { id: string; stock: Record<string, number>; felled?: true }[], live?: (b: unknown, x: unknown, p: House[]) => void): Promise<boolean> {
    let next: Order[] = [], old: Fellow | null = null; const back = () => { if (old) { f.p.bag = old.bag; f.p.loose = old.loose; f.p.wear = old.wear; f.p.skill = old.skill; f.p.kcal = old.kcal; f.p.water = old.water; } }; this.busy.add(f.key);
    try { const ok = await this.h.commit(moves, h => { old = structuredClone({ bag: f.p.bag, loose: f.p.loose, wear: f.p.wear, skill: f.p.skill, kcal: f.p.kcal, water: f.p.water }) as Fellow; next = structuredClone(this.list); const r = work(h, next); if (!r) return false; h.orders = next; h.people = this.h.snap(); return r; }, live); if (ok) this.list = next; else back(); return ok; } catch (e) { back(); throw e; } finally { this.busy.delete(f.key); }
  }
  private pileOf(p: Fellow): Pile { return { items: Object.fromEntries(p.bag), loose: { ...p.loose } }; }
  private put(p: Fellow, x: Pile) { p.bag = Object.entries(x.items).filter(([, n]) => n > 0) as Fellow['bag']; p.loose = x.loose; }
  private wear(p: Fellow, i: string, n = 1): boolean { const max = ITEMS[i]?.durability; if (!max || !p.bag.some(b => b[0] === i)) return false; const w = (p.wear?.[i] ?? 0) + n; if (w < max) { p.wear = { ...p.wear, [i]: w }; return false; } bagRemove(p, i as never, 1); p.wear = { ...p.wear }; delete p.wear[i]; return true; }
  /** 歩いて行き、sec 秒の動きのあとで end をする */
  private go(f: Folk, at: Vec3, stop: number, anim: string, sec: number, tool: string | null, text: string, end: () => Promise<unknown>): Task {
    const site = /て(いる)/.test(text) && !/運|積|飲|食/.test(text) && this.gap(f.d, at) > stop + 0.5; this.doing.set(f.key, site ? '持ち場へ向かっている' : text); return { quick: { sec: sec / Math.max(0.3, vigor(f.p)), end, text }, at: () => at, stop, speed: 1.9, until: this.h.clock() + 180, reach: () => {
      this.doing.set(f.key, text); if (tool) f.tool = tool; const t = this.h.clock(), s = sec / Math.max(0.3, vigor(f.p)); f.anim = anim; f.animUntil = t + s; const to = comb([at, 1], [f.d, -1]); if (Math.hypot(...to) * this.h.R > 0.3) f.face = at;
      f.task = { at: () => f.d, stop: 99, speed: 0, until: t + s + 60, reach: () => { f.task = null; f.throwAt = this.h.clock() + 0.2; if (this.busy.has(f.key)) return; void end().catch(e => { this.drop(f); f.throwAt = this.h.clock() + 10; this.h.oops(e); }); } };
    } };
  }
  private wait(f: Folk, text: string, sec = 2): null { this.doing.set(f.key, text); f.tool = undefined; f.throwAt = this.h.clock() + sec; return null; }

  /** のどが渇いた・おなかがすいた・疲れたとき。指示が無い住民も使う */
  needs(f: Folk): Task | null { const t = this.need(f); if (t?.quick) t.quick.eat = true; return t; }
  private need(f: Folk): Task | null {
    const p = f.p, t = this.h.clock(); if (this.busy.has(f.key)) return null; const boxes = this.near(f.d), later = (k: string) => (this.dry.get(`${k}${f.key}`) ?? -Infinity) > t, miss = (k: string) => { this.dry.set(`${k}${f.key}`, t + 45); };
    if ((p.water ?? 3) < 0.9 && !later('w')) {
      const drink = (h: Hands) => { void h; p.water = 3; return true; }; if (p.bag.some(b => b[0] === 'water_bark')) return this.go(f, f.d, 9, 'Eat', 2, null, '水を飲んでいる', () => this.tx(f, () => [], h => { if (!bagRemove(p, 'water_bark', 1)) return false; bagAdd(p, 'bark_container', 1); return drink(h); }));
      const b = boxes.find(x => (x.items?.water_bark ?? 0) > 0), w = this.h.water(f.d); if (b && (!w || this.gap(toDir(b) as Vec3, f.d) < this.gap(w, f.d))) return this.go(f, toDir(b) as Vec3, 1.3, 'Eat', 2, null, '物置の水を飲みに行く', () => this.fromBox(f, b.id, 'water_bark', () => { p.water = 3; }, 'bark_container'));
      if (w) return this.go(f, w, 1.2, 'Eat', 2.5, null, '水を飲みに行く', () => this.tx(f, () => [], drink)); miss('w');
    }
    if (p.kcal < 850 && !later('f')) {
      const own = p.bag.map(b => b[0] as string).filter(safe).sort((a, b) => foodKcal(b) - foodKcal(a))[0]; if (own) return this.go(f, f.d, 9, 'Eat', 2, null, '食べている', () => this.tx(f, () => [], () => { const n = meal(p, own, p.bag.find(x => x[0] === own)?.[1] ?? 0); if (!n || !bagRemove(p, own as never, n)) return false; p.kcal = Math.min(2600, p.kcal + foodKcal(own) * n); return true; }));
      for (const b of boxes) { const i = Object.keys(b.items ?? {}).filter(i => b.items![i] > (SEEDS.has(i) && p.kcal > 250 ? 6 : 0) && safe(i)).sort((a, c) => foodKcal(c) - foodKcal(a))[0]; if (i) return this.go(f, toDir(b) as Vec3, 1.3, 'Eat', 2, null, '物置へ食べに行く', () => this.fromBox(f, b.id, i, n => { p.kcal = Math.min(2600, p.kcal + foodKcal(i) * n); }, undefined, n => meal(p, i, n))); }
      const s = this.h.fruit(f.d); if (s) return this.go(f, s.at, 1.1, 'PickUp', 1.8, null, '木の実を採りに行く', async () => { let ok1 = false; const ok = await this.tx(f, () => [], () => { const stock = this.h.nature.stock(s.id, s.k), q = s.k.parts.find(x => safe(x.item) && !x.blade && stock[x.item] >= 1); if (!q) return false; const n = Math.min(Math.floor(stock[q.item]), q.take); stock[q.item] -= n; bagAdd(p, q.item, n); ok1 = true; return [{ id: s.id, stock }]; }); if (ok && ok1) { this.h.picked(); await this.h.nature.record(s.k, [], f.d); } }); miss('f');
    }
    if (p.energy < 14 && p.doing !== 'sleep') { p.doing = 'sleep'; this.drop(f); this.doing.set(f.key, '眠っている'); } return null;
  }
  /** 物置から1つ取って使う */
  private fromBox(f: Folk, id: number, item: string, use: (n: number) => void, back?: string, many: (have: number) => number = () => 1) { let items: Record<string, number> = {}; return this.tx(f, () => [], () => { const b = this.box(id); const n = Math.min(b?.items?.[item] ?? 0, many(b?.items?.[item] ?? 0)); if (!(n > 0)) return false; items = { ...b!.items }; if (!(items[item] -= n)) delete items[item]; if (back) items[back] = (items[back] ?? 0) + n; use(n); return true; }, (_, __, l) => { const x = l.find(y => y.id === id); if (x) x.items = { ...items }; }); }

  /** 次にすること。null なら、少し待つ */
  next(f: Folk): Task | null {
    if (this.busy.has(f.key)) return null; const n = this.needs(f); if (n) return n; if (f.p.doing === 'sleep') return null; const o = this.of(f); if (!o) return null; for (const [k, c] of this.claims) if (c.who === f.key || c.until < this.h.clock()) this.claims.delete(k); this.why.delete(o.id);
    return o.kind === 'fish' ? this.angle(f, o) : o.kind === 'draw' ? this.draw(f, o) : o.kind === 'water' ? this.irrigate(f, o) : o.kind === 'wood' ? this.wood(f, o) : o.kind === 'haul' ? this.haul(f, o) : this.earth(f, o);
  }
  private late(f: Folk) { return (f.p.water ?? 3) < 0.5 && (this.dry.get(`w${f.key}`) ?? -Infinity) > this.h.clock() ? '（のどがかわいている。近くに水がない）' : f.p.kcal < 500 ? '（おなかがすいている）' : ''; }
  /** 要る道具を、近くの物置へ取りに行く */
  private fetchTool(f: Folk, o: Order, ok: (i: string) => boolean, rank: (i: string) => number): Task | null {
    for (const b of [this.box(o.box), ...this.near(this.site(o))]) { const i = b && Object.keys(b.items ?? {}).filter(i => b.items![i] > 0 && ok(i)).sort((x, y) => rank(y) - rank(x))[0]; if (b && i) return this.go(f, toDir(b) as Vec3, 1.3, 'PickUp', 1.2, null, `物置へ${ITEMS[i].name}を取りに行く`, () => this.fromBox(f, b.id, i, () => { bagAdd(f.p, i as never, 1); })); } return null;
  }
  /** 物置に荷車があれば、取りに行く */
  private fetchCart(f: Folk, o: Order): Task | null { return cartOf(f.p) ? null : this.fetchTool(f, o, isCart, haulOf); }
  /** 荷物を物置か、現場の山へ下ろす */
  private unload(f: Folk, o: Order, only: (i: string) => boolean = i => !isTool(i) && !isFood(i)): Task {
    const b = this.box(o.box), at = b ? toDir(b) as Vec3 : this.heap(o); let items: Record<string, number> = {};
    return this.go(f, at, b ? 1.3 : 1.2, 'PickUp', 1.1, null, b ? '物置へ運んでいる' : '現場に積んでいる', async () => {
      let n = 0; const ok = await this.tx(f, () => [], (_, l) => { const x = l.find(y => y.id === o.id), h = b && this.box(b.id); if (!x || (b && !h)) return false; const out = f.p.bag.filter(([i]) => only(i)); n = 0; items = b ? { ...h!.items } : { ...x.pile }; for (const [i, k] of out) { items[i] = (items[i] ?? 0) + k; n += k; } f.p.bag = f.p.bag.filter(([i]) => !only(i)); if (!b) x.pile = { ...items }; if (o.kind === 'haul') x.done = Math.min(x.total, x.done + n); if (o.kind === 'draw') x.done = Math.min(x.total, x.done + (Object.fromEntries(out).water_bark ?? 0)); if (!n) return false; train(f.p, 'haul'); const c = cartOf(f.p); if (c && this.wear(f.p, c, 1)) this.h.say(`${f.p.name}の${ITEMS[c].name}が壊れました`); return true; }, (_, __, l) => { const x = b && l.find(y => y.id === b.id); if (x) x.items = { ...items }; }); if (!ok) f.throwAt = this.h.clock() + 3;
    });
  }
  /** 現場の山か物置から、盛る土を取ってくる */
  private fetchSoil(f: Folk, o: Order): Task | null {
    const sum = (x?: Record<string, number>) => FILLERS.reduce((a, i) => a + (x?.[i] ?? 0), 0), heap = sum(o.pile) > 0, b = heap ? null : [this.box(o.box), ...this.near(this.site(o))].find(x => x && sum(x.items) > 0); if (!heap && !b) return null; let items: Record<string, number> = {};
    return this.go(f, b ? toDir(b) as Vec3 : this.heap(o), 1.3, 'PickUp', 1.2, null, '土を取りに行く', () => this.tx(f, () => [], (_, l) => { const x = l.find(y => y.id === o.id), h = b && this.box(b.id); if (!x || (b && !h)) return false; items = b ? { ...h!.items } : { ...x.pile }; let room = Math.floor(capOf(f.p) - loadOf(f.p)); for (const i of FILLERS) { const n = Math.min(room, items[i] ?? 0); if (n > 0) { bagAdd(f.p, i as never, n); room -= n; if (!(items[i] -= n)) delete items[i]; } } if (!b) x.pile = { ...items }; return true; }, (_, __, l) => { const x = b && l.find(y => y.id === b.id); if (x) x.items = { ...items }; }));
  }
  /** 空いている持ち場を選んで予約する。ほかの人の持ち場からは離れる */
  private pick(f: Folk, o: Order, sign: 1 | -1, volume: number, skip: Set<string>): Goal[] {
    const others = [...this.claims.values()].filter(c => c.who !== f.key).map(c => c.at), A = this.cells(o).length ? this.h.D.area(this.cells(o)[0].v) : 1; let best: Goal | null = null, bs = Infinity;
    for (const g of this.cells(o)) { const d = this.gapOf(g) * sign; if (d <= 0 || this.claims.has(g.key) || skip.has(g.key)) continue; let s = this.gap(g.v.d, f.d) - Math.min(2000, d) / 700; for (const c of others) if (this.gap(c, g.v.d) < 1.8) s += 6; if (o.kind === 'canal') s -= g.v.z * 0.6; // 水路は、水から遠い奥から掘る
      if (s < bs) { bs = s; best = g; } } if (!best) return [];
    const c = best.v.d, l = this.cells(o).filter(g => this.gapOf(g) * sign > 0 && !this.claims.has(g.key) && !skip.has(g.key)).map(g => ({ g, m: this.gap(g.v.d, c) })).filter(x => x.m < 1.5).sort((a, b) => a.m - b.m), out: Goal[] = []; let v = 0; for (const { g } of l) { if (v >= volume) break; v += Math.min(SLICE, this.gapOf(g) * sign) * A / 1000; out.push(g); } for (const g of out) this.claims.set(g.key, { who: f.key, until: this.h.clock() + 90, at: c }); return out;
  }
  private earth(f: Folk, o: Order): Task | null {
    const D = this.h.D, l = this.left(o), p = f.p, load = loadOf(p), room = capOf(p) - load, stuck = this.hard.get(o.id) ?? new Set<string>(); let mine = tools(p), soil = fillable(this.pileOf(p));
    if (l.cut + l.fill < 1e-6) { if (load >= 0.25) return this.unload(f, o); if (this.h.folk().some(q => q !== f && o.who.includes(q.key) && (this.busy.has(q.key) || loadOf(q.p) >= 0.25))) return this.wait(f, '仲間の荷運びを待っている'); if (o.box !== null && Object.keys(o.pile).length && this.box(o.box)) return this.clearHeap(f, o); this.wait(f, '終わった', 5); void this.close(o.id, `${KINDS[o.kind].icon} ${KINDS[o.kind].name}が終わりました${o.kind === 'level' ? '。家や柵を建てられます' : o.kind === 'canal' ? '。水が流れてきます' : ''}`).catch(e => this.h.oops(e)); return null; }
    const best = (pw: number) => { const b = bestDigger(mine, pw); return b ? DIGGERS[b].rate : 0; }, better = (l.cut > 0.3 || l.fill > 0.3) && this.fetchTool(f, o, i => !!DIGGERS[i]?.ready && DIGGERS[i].rate > best(0) * 1.5, i => DIGGERS[i].rate); if (better) return better; if (load < 0.25 && l.cut - l.fill > 1) { const c = this.fetchCart(f, o); if (c) return c; }
    const canCut = l.cut > 1e-6 && room >= 0.9, wantFill = l.fill > 1e-6 && soil > 0.5;
    if (wantFill && (load >= capOf(p) * 0.6 || !canCut || !this.cells(o).some(g => this.gapOf(g) > 0 && !this.claims.has(g.key) && !stuck.has(g.key)))) { const c = this.pick(f, o, -1, soil / 1000, new Set()); if (c.length) return this.fillAt(f, o, c, soil); }
    if (canCut) {
      const c = this.pick(f, o, 1, Math.min(1.2, room * UNIT / 1000), stuck); if (c.length) {
        const need = (g: Goal) => { const v = D.fresh(g.v), q = D.cutBy(v, Math.max(g.to, v.now - SLICE)); return { pw: Math.max(0, ...(Object.entries(q.litres) as [Layer, number][]).map(([k, n]) => n > 0.5 ? HARD[k] : 0)), l: Object.values(q.litres).reduce((a, n) => a + n, 0) }; };
        const top = Math.max(...c.map(g => need(g).pw)), t = bestDigger(mine, top); if (!t) { const get = this.fetchTool(f, o, i => !!DIGGERS[i]?.ready && DIGGERS[i].power >= top, i => DIGGERS[i].rate); if (get) return get; const s = this.hard.get(o.id) ?? new Set<string>(); for (const g of c) if (!bestDigger(mine, need(g).pw)) { s.add(g.key); this.claims.delete(g.key); } this.hard.set(o.id, s); this.why.set(o.id, top > 1 ? 'かたい岩に当たりました。「石のつるはし」を物置に入れるか、仲間にわたしてください' : '粘土の層です。「掘り棒」か「石のシャベル」を物置に入れるか、仲間にわたしてください'); return this.wait(f, '道具がなくて掘れない', 1); }
        const vol = c.reduce((a, g) => a + need(g).l, 0) / 1000, sec = Math.max(1.4, Math.min(20, vol / (DIGGERS[t].rate * speedOf(p, 'dig') / vigor(p)))); return this.go(f, c[0].v.d, 0.9, t === 'hand' ? 'PickUp' : 'Swing', sec, t === 'hand' ? null : t, `${ITEMS[t]?.name ?? '素手'}で掘っている${this.late(f)}`, () => this.cut(f, o, c));
      }
    }
    if (load >= 0.9 && !wantFill) return this.unload(f, o); if (l.fill > 1e-6 && soil <= 0.5) { const s = this.fetchSoil(f, o); if (s) return s; }
    if (stuck.size && l.cut > 1e-6) { this.why.set(o.id, 'かたい所が残っています。「石のつるはし」を物置に入れるか、仲間にわたしてください'); this.hard.delete(o.id); if (load >= 0.25 && l.fill <= 1e-6) return this.unload(f, o); return this.wait(f, '道具を待っている', 8); }
    if (l.fill > 1e-6 && l.cut <= 1e-6 && !this.h.folk().some(q => q !== f && o.who.includes(q.key) && fillable(this.pileOf(q.p)) > 0.5)) { this.why.set(o.id, `土があと約${Math.ceil(l.fill * 1000 / UNIT)}個たりません。物置に土・砂・粘土を入れてください`); return this.wait(f, '土を待っている', 6); }
    return this.wait(f, '順番を待っている');
  }
  private async cut(f: Folk, o: Order, c: Goal[]) {
    const D = this.h.D; let mv: Move[] = [], ores: string[] = [], broke = ''; const ok = await this.tx(f, () => mv, () => {
      const x = this.pileOf(f.p), bag = tools(f.p); mv = []; ores = []; broke = ''; let room = (capOf(f.p) - loadOf(f.p)) * UNIT; const used: Record<string, number> = {};
      for (const g of c) { const v = D.fresh(g.v), to = Math.max(g.to, v.now - SLICE); if (v.now <= to) continue; const q = D.cutBy(v, to, undefined, biteOf(bestDigger(bag, 2) ?? 'hand')), L = Object.entries(q.litres) as [Layer, number][], sum = L.reduce((a, [, n]) => a + n, 0); if (sum > room + 1 && mv.length) break; const ts = L.map(([k, n]) => n > 0.5 ? bestDigger(bag, HARD[k]) : 'hand'); if (ts.some(t => !t)) continue; L.forEach(([k, n], i) => { gain(x, YIELD[k], n); used[ts[i]!] = (used[ts[i]!] ?? 0) + n / 1000; }); for (const i of q.ores) { x.items[i] = (x.items[i] ?? 0) + 1; ores.push(i); } room -= sum; mv.push({ v, to }); }
      if (!mv.length) return false; this.put(f.p, x); for (const [t, n] of Object.entries(used)) if (t !== 'hand' && this.wear(f.p, t, Math.max(1, Math.round(n)))) broke = t; train(f.p, 'dig'); return true;
    }); this.free(f); if (!ok) { f.throwAt = this.h.clock() + 1; return; } if (broke) this.h.say(`${f.p.name}の${ITEMS[broke].name}が壊れました`);
    for (const i of new Set(ores)) if (ITEMS[i].atlasId && await this.h.discover(ITEMS[i].atlasId, toGeo(f.d))) this.h.say(`${f.p.name}が${ITEMS[i].name}を見つけました（新しい発見）`);
  }
  private fillAt(f: Folk, o: Order, c: Goal[], soil: number): Task { const D = this.h.D, l = Math.min(soil, c.reduce((a, g) => a + Math.min(SLICE, -this.gapOf(g)) * D.area(g.v), 0)), t = bestDigger(tools(f.p), 0)!, sec = Math.max(1.2, Math.min(16, l / 1000 / (DIGGERS[t].rate * speedOf(f.p, 'dig') / vigor(f.p)))); return this.go(f, c[0].v.d, 0.9, t === 'hand' ? 'PickUp' : 'Swing', sec, t === 'hand' ? null : t, `土を盛っている${this.late(f)}`, () => this.fill(f, o, c)); }
  private async fill(f: Folk, _o: Order, c: Goal[]) {
    const D = this.h.D; let mv: Move[] = []; const ok = await this.tx(f, () => mv, () => {
      const x = this.pileOf(f.p); mv = []; for (const g of c) { const v = D.fresh(g.v), have = fillable(x), A = D.area(v), to = Math.min(g.to, v.now + SLICE, v.now + Math.floor((have + 0.01) / A)); if (to <= v.now) continue; if (!spend(x, Math.min(have, (to - v.now) * A))) break; mv.push({ v, to }); } if (!mv.length) { // 1 mm にも足りない残りは、こぼれたことにせず、荷物に残す
        return false; } this.put(f.p, x); train(f.p, 'dig'); return true; }); this.free(f); if (!ok) f.throwAt = this.h.clock() + 1;
  }
  private free(f: Folk) { for (const [k, c] of this.claims) if (c.who === f.key) this.claims.delete(k); }
  /** 現場の山を、物置へ運ぶ */
  private clearHeap(f: Folk, o: Order): Task { return this.go(f, this.heap(o), 1.3, 'PickUp', 1.2, null, '現場の荷物を取りに行く', () => this.tx(f, () => [], (_, l) => { const x = l.find(y => y.id === o.id); if (!x) return false; const left = { ...x.pile }; if (!this.grab(f.p, left)) return false; x.pile = left; return true; })); }
  /** 持てるだけ取る。取った数を返す */
  private grab(p: Fellow, from: Record<string, number>, ok: (i: string) => boolean = () => true): number { let room = capOf(p) - loadOf(p), n = 0, food = 12; for (const i of Object.keys(from)) { if (!ok(i)) continue; const w = weigh(i), k = Math.min(from[i], w ? Math.floor(room / w + 1e-9) : food); if (k <= 0) continue; bagAdd(p, i as never, k); room -= w * k; if (!w) food -= k; n += k; if (!(from[i] -= k)) delete from[i]; } return n; }
  private wood(f: Folk, o: Order): Task | null {
    const all = this.trees(o), load = loadOf(f.p); if (!all) return this.wait(f, '木を探している', 3); const free = all.filter(t => !this.claims.has(t.id)), box = this.box(o.box);
    if (load < 0.25 && free.length) { const c = this.fetchCart(f, o); if (c) return c; }
    if (load >= capOf(f.p) * 0.7 || (load >= 0.25 && !free.length)) return this.unload(f, o);
    if (free.length) {
      const axe = axeIn(tools(f.p)); if (!axe) { const get = this.fetchTool(f, o, isAxe, chopOf); if (get) return get; this.why.set(o.id, '木を切る道具がありません。石斧などを、物置に入れるか、仲間にわたしてください'); return this.wait(f, '石斧を待っている', 6); }
      const t = free.sort((a, b) => this.gap(a.at, f.d) - this.gap(b.at, f.d))[0]; this.claims.set(t.id, { who: f.key, until: this.h.clock() + 120, at: t.at }); return this.go(f, t.at, 1.3, 'Swing', Math.max(3, 3.5 / chopOf(axe) / (speedOf(f.p, 'wood') / vigor(f.p))), axe, `木を切っている${this.late(f)}`, () => this.fell(f, o, t));
    }
    if (box && Object.keys(o.pile).length) return this.clearHeap(f, o); if (all.length || this.h.folk().some(q => q !== f && o.who.includes(q.key) && (this.busy.has(q.key) || loadOf(q.p) >= 0.25))) return this.wait(f, '仲間を待っている');
    this.wait(f, '終わった', 5); void this.close(o.id, `🪓 木を切り終わりました${Object.keys(o.pile).length ? '。丸太は現場に積んであります' : ''}`).catch(e => this.h.oops(e)); return null;
  }
  private async fell(f: Folk, o: Order, t: Tree) {
    let broke = false, axe = ''; const ok = await this.tx(f, () => [], (_, l) => { axe = axeIn(tools(f.p)) ?? ''; const x = l.find(y => y.id === o.id), r = x && axe ? this.h.nature.felling(t.id, t.k, t.shape, t.size) : null; if (!x || !r) return false; const got = Object.fromEntries(r.items); this.grab(f.p, got); for (const [i, n] of Object.entries(got)) x.pile[i] = (x.pile[i] ?? 0) + n; x.done = Math.min(x.total, x.done + 1); broke = this.wear(f.p, axe, 3); train(f.p, 'wood', 0.006); return [r.mark]; }); this.free(f); if (!ok) return; this.h.toppled(t); if (broke) this.h.say(`${f.p.name}の${ITEMS[axe].name}が壊れました`); const found = await this.h.nature.record(t.k, [['log', 1], ['branch', 1]], t.at); if (found.length) this.h.say(`新しい発見：${found.join('・')}（${f.p.name}）`);
  }
  private haul(f: Folk, o: Order): Task | null {
    const s = this.stock(o), load = f.p.bag.some(([i]) => inGroup(i, o.group) && !isTool(i)), src = (o.from ?? 0) < 0 ? this.list.find(x => x.id === -o.from!) : null, b = this.box(o.from), to = this.box(o.box), only = (i: string) => inGroup(i, o.group) && !isTool(i);
    if (!to) { this.why.set(o.id, '運ぶ先の物置がありません'); return this.wait(f, '運ぶ先がない', 8); } if (load) return this.unload(f, o, only); if (Object.keys(s).length) { const c = this.fetchCart(f, o); if (c) return c; }
    if (!Object.keys(s).length) { if (this.h.folk().some(q => q !== f && o.who.includes(q.key) && (this.busy.has(q.key) || q.p.bag.some(([i]) => only(i))))) return this.wait(f, '仲間を待っている'); this.wait(f, '終わった', 5); void this.close(o.id, '📦 運び終わりました').catch(e => this.h.oops(e)); return null; }
    let items: Record<string, number> = {}; return this.go(f, src ? this.heap(src) : toDir(b!) as Vec3, 1.3, 'PickUp', 1.2, null, '荷物を取りに行く', () => this.tx(f, () => [], (_, l) => { const x = src ? l.find(y => y.id === src.id) : null, h = b && this.box(b.id); if (src ? !x : !h) return false; items = { ...(src ? x!.pile : h!.items) }; if (!this.grab(f.p, items, i => inGroup(i, o.group))) return false; if (x) { x.pile = { ...items }; if (x.state === 'done' && !Object.keys(x.pile).length) l.splice(l.indexOf(x), 1); } return true; }, (_, __, l) => { const x = !src && b && l.find(y => y.id === b.id); if (x) x.items = { ...items }; }));
  }
  // ---------- 水 ----------
  banks(at: Vec3) { return this.h.banks(at); }
  private plots(o: Pick<Order, 'lat' | 'lon' | 'rot' | 'w' | 'h'>) { return this.h.houses().filter(h => h.kind === 'farm' && this.inside(o, toDir(h) as Vec3, 1)); }
  private dryPlot(h: House) { const c = h.crop; return !!c && c.growth < 1 && c.moist < likes(c.kind)[0] && (h.wet ?? 0) < likes(c.kind)[0]; }
  private count(p: Fellow, i: string) { return p.bag.find(b => b[0] === i)?.[1] ?? 0; }
  /** 水ぎわまで行って、持っている入れ物に水をくむ */
  private dip(f: Folk, from: Vec3): Task | null { const w = this.h.water(from); return w && this.go(f, w, 1.2, 'PickUp', 2, null, '水をくみに行く', () => this.tx(f, () => [], () => { const n = this.count(f.p, 'bark_container'); if (!n || !bagRemove(f.p, 'bark_container', n)) return false; bagAdd(f.p, 'water_bark' as never, n); return true; })); }
  /** 物置から、入れ物などを n 個まで取る */
  private bring(f: Folk, b: House, item: string, n: number, text: string): Task { let items: Record<string, number> = {}; return this.go(f, toDir(b) as Vec3, 1.3, 'PickUp', 1.1, null, text, () => this.tx(f, () => [], () => { const h = this.box(b.id), k = Math.min(n, h?.items?.[item] ?? 0); if (!k) return false; items = { ...h!.items }; if (!(items[item] -= k)) delete items[item]; bagAdd(f.p, item as never, k); return true; }, (_, __, l) => { const x = l.find(y => y.id === b.id); if (x) x.items = { ...items }; })); }
  private draw(f: Folk, o: Order): Task | null {
    const b = this.box(o.box); if (!b) { this.why.set(o.id, '水を入れる物置がありません'); return this.wait(f, '物置がない', 8); } const only = (i: string) => i === 'water_bark' || i === 'bark_container';
    if (this.count(f.p, 'water_bark')) return this.unload(f, o, only); if (this.count(f.p, 'bark_container')) { const t = this.dip(f, toDir(b) as Vec3); if (t) return t; this.why.set(o.id, '近くに、水をくめる所がありません'); return this.unload(f, o, only); }
    if (o.done < o.total && (b.items?.bark_container ?? 0) > 0) return this.bring(f, b, 'bark_container', POTS, '入れ物を取りに行く'); if (this.h.folk().some(q => q !== f && o.who.includes(q.key) && (this.count(q.p, 'water_bark') || this.count(q.p, 'bark_container')))) return this.wait(f, '仲間を待っている');
    this.wait(f, '終わった', 5); void this.close(o.id, `🥣 水くみが終わりました（${o.done}杯）`).catch(e => this.h.oops(e)); return null;
  }
  private angle(f: Folk, o: Order): Task | null {
    const p = f.p, at = this.site(o), mine = this.count(p, 'raw_fish'), only = (i: string) => i === 'raw_fish'; if (o.done >= o.total) { if (mine) return this.unload(f, o, only); if (this.h.folk().some(q => q !== f && o.who.includes(q.key) && (this.busy.has(q.key) || this.count(q.p, 'raw_fish')))) return this.wait(f, '仲間を待っている'); this.wait(f, '終わった', 5); void this.close(o.id, `🎣 釣りが終わりました（魚の身 ${o.done}個）`).catch(e => this.h.oops(e)); return null; }
    if (mine >= 8) return this.unload(f, o, only); const rod = Object.keys(tools(p)).find(isRod); if (!rod) { const get = this.fetchTool(f, o, isRod, i => i === 'rod_bone' ? 1 : 0); if (get) return get; this.why.set(o.id, '釣り竿がありません。物置に入れるか、仲間にわたしてください'); return this.wait(f, '釣り竿を待っている', 8); }
    const l = this.h.banks(at), good = l.filter(b => b.left > KEEP && b.fish.length && !this.claims.has(`b${b.zone}`)).sort((a, b) => this.gap(a.stand, f.d) - this.gap(b.stand, f.d))[0]; if (!good) { if (mine) return this.unload(f, o, only); if (l.some(b => b.left > KEEP && b.fish.length)) return this.wait(f, '場所があくのを待っている', 6); this.why.set(o.id, l.length ? l.some(b => b.fish.length) ? '魚が減っています。少し残して、増えるのを待っています' : 'ここの水には、釣れる魚がいません' : '近くに、釣りのできる水辺がありません'); return this.wait(f, '魚が増えるのを待っている', 20); }
    const bait = baitsIn(Object.fromEntries(p.bag))[0] ?? null; if (!bait) { const b = this.near(at).find(x => (x.items?.worm ?? 0) + (x.items?.hopper ?? 0) > 0); if (b) return this.bring(f, b, (b.items!.worm ?? 0) > 0 ? 'worm' : 'hopper', 10, 'えさを取りに行く'); if (!this.h.worms(at)) { this.why.set(o.id, 'えさがありません。ミミズかバッタを、物置に入れてください'); return this.wait(f, 'えさを待っている', 10); } return this.go(f, good.stand, 4, 'PickUp', 7, null, '土を掘って、えさを探している', () => this.tx(f, () => [], () => { if (Math.random() < 0.7) bagAdd(p, 'worm' as never, 1 + Math.floor(Math.random() * 3)); return true; })); }
    this.claims.set(`b${good.zone}`, { who: f.key, until: this.h.clock() + 100, at: good.stand }); return this.go(f, good.stand, 0.8, 'Idle', 22 + Math.random() * 12, rod, `釣りをしている${this.late(f)}`, async () => {
      let id = '', broke = false; const ok = await this.tx(f, () => [], (h, os) => { const x = os.find(y => y.id === o.id), now = this.h.banks(at).find(b => b.zone === good.zone); if (!x || !now || now.left <= KEEP || !bagRemove(p, bait as never, 1)) return false; broke = this.wear(p, rod, 1); train(p, 'fish', 0.006); if (Math.random() > chance(p) * Math.min(1, 0.4 + now.left / 6)) return true; const s = hooked(now.fish, bait, Math.random()); if (!s) return true; const box = { items: {} as Record<string, number>, fish: h.fish }, r = land(box, s, weighFish(s, Math.random(), Math.random()), now.water, now.zone, this.h.now() / 1000, Date.now()); h.fish = box.fish; id = s.id; if (r.got) { bagAdd(p, 'raw_fish' as never, r.got); x.done = Math.min(x.total, x.done + r.got); } return true; });
      this.free(f); if (!ok) { f.throwAt = this.h.clock() + 3; return; } if (broke) this.h.say(`${p.name}の釣り竿が壊れました`); if (id) await this.h.discover(id, toGeo(good.at));
    });
  }
  private irrigate(f: Folk, o: Order): Task | null {
    const l = this.plots(o), dry = l.filter(h => this.dryPlot(h) && !this.claims.has(`p${h.id}`)).sort((a, b) => this.gap(toDir(a) as Vec3, f.d) - this.gap(toDir(b) as Vec3, f.d)); if (!l.length) { this.why.set(o.id, '範囲に畑がありません'); return this.wait(f, '畑がない', 8); }
    if (!dry.length) { if (this.gap(this.site(o), f.d) > o.w + 6) return this.go(f, this.site(o), Math.max(2, o.w), 'Idle', 0.5, null, '畑を見回っている', async () => {}); return this.wait(f, l.some(h => h.crop) ? '畑はしめっている' : '作物を待っている', 6); }
    if (!this.count(f.p, 'water_bark')) { if (this.count(f.p, 'bark_container')) { const t = this.dip(f, this.site(o)); if (t) return t; this.why.set(o.id, '近くに、水をくめる所がありません。水路を引くと近くなります'); return this.wait(f, '水が遠い', 8); } const near = this.near(this.site(o)), full = near.find(b => (b.items?.water_bark ?? 0) > 0), pot = near.find(b => (b.items?.bark_container ?? 0) > 0); if (full) return this.bring(f, full, 'water_bark', 2, '水を取りに行く'); if (pot) return this.bring(f, pot, 'bark_container', 2, '入れ物を取りに行く'); this.why.set(o.id, '「樹皮の入れ物」がありません。物置に入れてください'); return this.wait(f, '入れ物がない', 8); }
    const h = dry[0]; this.claims.set(`p${h.id}`, { who: f.key, until: this.h.clock() + 60, at: toDir(h) as Vec3 }); return this.go(f, toDir(h) as Vec3, 1.4, 'PickUp', 1.8, null, '水をやっている', async () => { await this.tx(f, () => [], (_, os) => { const c = this.h.houses().find(x => x.id === h.id)?.crop; if (!c || !bagRemove(f.p, 'water_bark', 1)) return false; bagAdd(f.p, 'bark_container', 1); const x = os.find(y => y.id === o.id); if (x) x.done++; train(f.p, 'haul'); return true; }, (_, __, hs) => { const x = hs.find(y => y.id === h.id); if (x?.crop) x.crop = { ...x.crop, moist: poured(x.crop.kind, x.crop.moist) }; }); this.free(f); });
  }
  /** 今すぐ持ち場にいる人の数（表示用） */ working(o: Order) { return this.h.folk().filter(f => o.who.includes(f.key) && f.p.doing !== 'sleep').length; }
}
/** 1回で掘る・盛る深さの限り [mm] */ const SLICE = 700;
/** 釣りつくさずに残す魚の数 */ const KEEP = 2;
/** 1回の釣りで、かかる見込み */ const chance = (p: Fellow) => Math.min(0.92, 0.4 + 0.55 * apt(p, 'fish')) * vigor(p);
/** 1回にくむ水の数 */ const POTS = 4;
