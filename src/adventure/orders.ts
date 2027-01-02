// 仲間への指示を進める頭脳（画面を使わない）。誰が、どこへ行き、何をするかを1つずつ決める。
// 決まり：歩いて行かないと何もできない。物は、地面・木・物置から取った分だけ。持ち場は先に予約し、取る量は保存の瞬間に計算し直す
// 新しい仕事（狩り・農業・料理・建築・警備・精錬）は、KINDS に1行足し、next() に手順を足す
import { MEAL, canGive, daysTo, gains, settle, stockOf } from './trade';
import { MAX_PARTNERS } from './trade-save';
import type { Group as Land } from '../world/peoples';
import { MAX_LEADS, type Lead } from './scout-save';
import type { Vec3 } from '@et/sim/cubesphere';
import { ITEMS, RECIPES } from '@et/game/data';
import { bagAdd, bagRemove, foodKcal } from '@et/game/people';
import { CROPS } from '@et/game/village';
import { HARD, type Layer } from '../terrain/strata';
import { comb } from '../terrain/vec';
import { toDir, toGeo, type GeoPos } from '../world/geo';
import type { Hands } from '../world/store';
import type { House } from './camp';
import { likes, poured } from './soil';
import { baitsIn, hooked, isRod, land, weigh as weighFish, type FishDef, type Water } from './fish';
import { VEIN_R } from './mining';
import { DIG_RECIPES, biteOf, DIGGERS, FILLERS, UNIT, YIELD, bestDigger, fillable, gain, spend, type Pile } from './dig-tools';
import { WHY, frameAt, type Digging, type Frame3, type Move, type Plan, type Trouble, type Vert } from './dig';
import type { Fellow, SavedFolk } from './folk-save';
import type { Kind, Nature } from './nature';
import { MAX_ORDERS, type Group, type Order, type OrderKind } from './order-save';
import type { Folk, Task } from './people';
import { axeIn, chopOf, isAxe } from './invent';
import { haulOf, isCart } from './parts';
import { CABIN_LOGS, CABIN_STAGES, HOUSES, MAX_HOUSES, ROOF, type HouseKind } from './camp';
import { USES, shell, stepsOf } from './hall';
import { HOPPER, MACHINES, MAKES, ableTo, dueOf, isMach, type Mach } from './machines';
import { STATIONS } from './goods';
import { craftOf } from './work-view';
import { nextFor, type Job, type Place, type Step } from './planner';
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
  fish: { icon: '🎣', name: '釣り', note: '選んだ所の水辺で魚を釣り、物置へ運ぶ。魚が減ったら、増えるまで休む', skill: 'fish' },
  river: { icon: '🏞', name: '人工河川', note: '計画した川を、終わりの側から順に掘る。最後に、水のもとから水が入る', skill: 'dig' },
  mine: { icon: '💎', name: '採鉱', note: '近くの鉱脈へ行き、落ちているかけらを拾い、鉱石の多い所を掘って、物置へ運ぶ', skill: 'dig' },
  scout: { icon: '🧭', name: '遠くを探す', note: '弁当を持って、8つの方角を順に歩き、地面に出ている鉱脈を見つけて、村に帰って教える', skill: 'haul' },
  trade: { icon: '🐾', name: '隊商', note: '余った物を、遠くの集落まで歩いて運び、そこの産物と換えて帰る', skill: 'haul' },
  smelt: { icon: '🏺', name: '精錬', note: '物置の材料と燃料を炉へ運び、金属や炭・れんがを作る。足りない材料も、できる物は先に作る', skill: 'make' },
  make: { icon: '🔧', name: '加工', note: '物置の材料で、道具や部品を作って、物置に入れる', skill: 'make' },
  run: { icon: '⚙️', name: '機械の運転', note: '水車で動く機械に材料を運び入れ、できた物を物置へ運ぶ', skill: 'make' },
  build: { icon: '🔨', name: '建築', note: '物置の材料を現場へ運んで、選んだ所に建てる', skill: 'make' }
};
/** 地面を変える仕事 */ export const EARTHY = (k: OrderKind) => k === 'level' || k === 'dig' || k === 'fill' || k === 'canal' || k === 'river';
export const GROUPS: Record<Group, string> = { all: '全部', earth: '土・砂・粘土', wood: '木材', stone: '石・鉱石', food: '食べ物' };
const WOOD = new Set(['log', 'log_short', 'branch', 'dry_branch', 'bark', 'leaves', 'board']), ROCKS = new Set(['stone', 'flint', 'copper_ore', 'placer_ore', 'rock_salt', 'bauxite', ...Object.entries(MATTER).filter(([, m]) => m.kind === 'ore').map(([i]) => i)]);
export const inGroup = (i: string, g: Group = 'all') => g === 'all' || (g === 'earth' ? FILLERS.includes(i) : g === 'wood' ? WOOD.has(i) : g === 'stone' ? ROCKS.has(i) : ['food', 'dish'].includes(ITEMS[i]?.category));
const isTool = (i: string) => ['tool', 'weapon', 'armor'].includes(ITEMS[i]?.category), isFood = (i: string) => ['food', 'dish'].includes(ITEMS[i]?.category);
/** 持てる量。土や石は1つで1、丸太は3、軽い物は0.25 */
/** 鉱石を掘るときの、いらない土と石 */ const WASTE = (i: string) => FILLERS.includes(i) || i === 'stone';
export const CARRY = 8, weigh = (i: string) => i === 'log' ? 3 : i === 'log_short' ? 1.5 : FILLERS.includes(i) || ROCKS.has(i) ? 1 : isFood(i) || isTool(i) ? 0 : 0.25;
export const loadOf = (p: Fellow) => p.bag.reduce((a, [i, n]) => a + weigh(i) * n, 0);
/** 持っている荷車。無ければ null */ export const cartOf = (p: Fellow): string | null => p.bag.map(b => b[0] as string).filter(isCart).sort((a, b) => haulOf(b) - haulOf(a))[0] ?? null;
/** その人が一度に運べる量。荷車があると増える */ export const capOf = (p: Fellow) => { const c = cartOf(p); return c ? Math.round(CARRY * haulOf(c)) : CARRY; };
export type Craft = 'dig' | 'wood' | 'haul' | 'fish' | 'make';
/** 釣れる水辺：立つ所、水の場所、すめる魚、残っている数 */ export interface Bank { stand: Vec3; at: Vec3; zone: string; water: Water; fish: FishDef[]; left: number }
/** 得意さ 0〜1。はじめは個性で決まり、働くほど上がる */
export const apt = (p: Fellow, k: Craft): number => (p.skill as Record<string, number> | undefined)?.[k] ?? 0.1 + 0.3 * (k === 'wood' ? p.traits.brave : k === 'fish' || k === 'make' ? p.traits.curious : k === 'haul' ? (p.traits.diligent + p.traits.kind) / 2 : p.traits.diligent);
const train = (p: Fellow, k: Craft, d = 0.003) => { p.skill = { ...p.skill, [k]: Math.min(1, apt(p, k) + d) } as Fellow['skill']; };
/** 体の具合による働きの速さ */
export const vigor = (p: Fellow) => (p.kcal < 500 ? 0.6 : 1) * ((p.water ?? 3) < 0.5 ? 0.6 : 1) * (p.energy < 20 ? 0.7 : 1) * ((p.hp ?? 100) < 40 ? 0.5 : 1);
/** 主人公と比べた速さ */ const PACE = 0.5;
/** 経験で 0.4〜1倍（主人公と同じ）まで速くなる */ export const speedOf = (p: Fellow, k: Craft) => PACE * (0.7 + 1.3 * apt(p, k)) * vigor(p);
/** いっしょに働く人がいると、声をかけ合い、支え合って、1人につき1割（3割まで）速い */ export const together = (n: number) => 1 + Math.min(3, Math.max(0, n - 1)) * 0.1;
const safe = (i: string) => foodKcal(i) > 0 && !ITEMS[i].food?.rawRisk;
/** 1回の食事で食べる数。おなかが足りるまで、12個まで */ const meal = (p: Fellow, i: string, have: number) => Math.max(0, Math.min(have, 12, Math.max(1, Math.floor((1400 - p.kcal) / foodKcal(i)))));
/** 畑の種になる食べ物。少し残しておく */ const SEEDS = new Set(Object.values(CROPS).map(c => c.seed as string));
export const tools = (p: Fellow): Record<string, number> => Object.fromEntries(p.bag.filter(([i]) => isTool(i)));

export interface Tree { id: string; k: Kind; shape: number; size: number; at: Vec3 }
export interface Host {
  D: Digging; R: number; houses(): House[]; nature: Pick<Nature, 'felling' | 'stock' | 'record'>; clock(): number; now(): number;
  /** 範囲の、立っている木。まだ読めていなければ null */ trees(inside: (d: Vec3) => boolean, at: Vec3): Tree[] | null;
  /** 近くの、そのまま食べられる実 */ fruit(from: Vec3): { id: string; k: Kind; at: Vec3 } | null; /** 歩いて行ける水ぎわ */ water(from: Vec3): Vec3 | null; /** 釣れる水辺。近い順 */ banks(at: Vec3): Bank[]; /** 掘るとミミズがいる土地か */ worms(at: Vec3): boolean;
  /** 鉱石や粘土が多く取れる、次に掘る所 */ vein?(item: string, near: Vec3, not: GeoPos[]): Pick<Order, 'lat' | 'lon' | 'rot' | 'w' | 'h' | 'level'> | null; /** 近くに落ちている鉱石のかけら */ gem?(item: string, near: Vec3): { id: string; item: string; k: Kind; at: Vec3 } | null;
  /** 食べずに、種としてとっておく数 */ seeds?(i: string): number;
  /** 人工河川：今の区間・残りの量・場所・次の区間 */ river?: { plan(id: number): Plan | Trouble; left(id: number): number; place(id: number): Vec3 | null; next(id: number): Promise<Vec3 | null | false>; trouble(p: Plan | Trouble): string };
  /** 村の食べ物が何日分か */ food?(): number;
  /** 隊商の行き先の集落 */ group?(id: string): Land | null;
  /** 村が知っている、遠くの鉱脈 */ leads?(): Lead[];
  /** 遠くを探す道すじと、歩いて見つかる鉱脈 */ leg?(c: Vec3, leg: number, reach: number): Vec3[]; seen?(c: Vec3, way: Vec3[], who: string): Lead[];
  /** 炉のようす */ place?(f: House): Place; /** そこに建てられないわけ */ site?(o: Order): string | null; /** 設計した建物の、足りない材料・建てられる段・1段進めること */ hall?: { owed(h: House): [string, number][]; upTo(h: House): number; rise(l: House[], id: number): void }; /** 水車を置いたときの力 */ flow?(at: Vec3): Pick<House, 'watts' | 'rpm' | 'head' | 'flow'> | null; learned?(key: string, out: Record<string, number>): void;
  commit(moves: () => Move[], work: (h: Hands) => boolean | { id: string; stock: Record<string, number>; felled?: true }[], live?: (b: unknown, f: unknown, p: House[]) => void): Promise<boolean>;
  snap(): SavedFolk[]; folk(): Folk[]; orders(): Order[]; say(t: string): void; discover(id: string, at: GeoPos): Promise<boolean>; toppled(t: Tree): void; picked(): void; /** 頼まれごとが終わった人 */ freed(f: Folk): void; oops(e: unknown): void;
}
interface Goal { v: Vert; to: number; key: string }

export class Foreman {
  list: Order[]; private goals = new Map<number, Goal[]>(); private claims = new Map<string, { who: string; until: number; at: Vec3 }>(); private busy = new Set<string>(); private hard = new Map<number, Set<string>>();
  /** 進まないわけ */ readonly why = new Map<number, string>(); /** 1人ずつの、今していること */ readonly doing = new Map<string, string>(); private pace = new Map<number, { t: number; left: number; sec: number }>(); private dry = new Map<string, number>();
  constructor(private h: Host) { this.list = structuredClone(h.orders()); }
  frame(o: Pick<Order, 'lat' | 'lon' | 'rot'>): Frame3 { const f = frameOf(o); return frameAt(f.d, f.z); }
  of(f: Folk): Order | null { return this.list.find(o => o.state === 'on' && o.who.includes(f.key) && !this.home(o, f)) ?? null; }
  /** 村から遠い仕事：人工河川と、遠くの鉱脈 */
  private trip(o: Order): boolean { return o.kind === 'river' || (o.kind === 'mine' && (b => !!b && this.gap(toDir(b) as Vec3, this.site(o)) > 400)(this.box(o.box))); }
  private lean = 0; private leanAt = -1e12;
  /** 長い川の工事では、村の食べ物が5日分を切ると半分の住民が、3日分を切ると全員が、村の仕事へもどる。6日分たまると、また全員で掘る */
  private home(o: Order, f: Folk) { if (!this.trip(o) || f.p.role !== 'resident' || !this.h.food) return false; const t = this.h.now(); if (Math.abs(t - this.leanAt) > 30 * 60_000 / 60) { this.leanAt = t; const d = this.h.food(); this.lean = d < 3 ? 2 : d < 5 ? Math.max(1, this.lean === 2 && d < 4 ? 2 : 1) : d < 6 ? Math.min(1, this.lean) : 0; } const off = this.lean === 2 || (this.lean === 1 && o.who.indexOf(f.key) % 2 === 1); if (this.lean === 2) this.why.set(o.id, '食べ物が少ないので、村の仕事にもどっています。たまると、また掘りに行きます'); return off; }
  /** 遠い川の工事では、弁当があれば、現場で野営する */
  camps(f: Folk): boolean { const o = this.of(f); if (o && (o.kind === 'scout' || o.kind === 'trade')) return this.gap(f.d, f.home) > 200; return !!o && this.trip(o) && this.gap(this.site(o), f.home) > 200 && this.gap(f.d, this.site(o)) < 150 && f.p.bag.reduce((a, [i, n]) => a + (safe(i) ? foodKcal(i) * n : 0), 0) > 500; }
  /** 休み中もふくめて、頼まれている物 */ held(f: Folk): Order | null { return this.list.find(o => o.state !== 'done' && o.who.includes(f.key) && !this.home(o, f)) ?? null; }
  get active() { return this.list.filter(o => o.state !== 'done'); }
  private gap(a: Vec3, b: Vec3) { return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) * this.h.R; }
  private site(o: Order) { return toDir(o) as Vec3; }
  /** 現場の山を置く所：範囲の手前のふち */
  heap(o: Order): Vec3 { if (o.kind === 'river') { const d = this.site(o), F = this.frame(o), v = comb([d, 1], [F.x, 5 / this.h.R]), l = Math.hypot(...v); return [v[0] / l, v[1] / l, v[2] / l]; } const F = this.frame(o), z = o.kind === 'canal' ? o.h + 2 : -(o.h + (o.kind === 'level' || o.kind === 'dig' ? 2.6 : 1)), v = comb([F.at, 1], [F.z, z / this.h.R]), l = Math.hypot(...v); return [v[0] / l, v[1] / l, v[2] / l]; }
  box(id: number | null | undefined): House | null { return id === null || id === undefined ? null : this.h.houses().find(b => b.id === id && b.kind === 'storage') ?? null; }
  private near(d: Vec3, far = 150) { return this.h.houses().filter(b => b.kind === 'storage' && this.gap(toDir(b) as Vec3, d) < far).sort((a, b) => this.gap(toDir(a) as Vec3, d) - this.gap(toDir(b) as Vec3, d)); }

  // ---------- 目標と進み具合 ----------
  plan(o: Pick<Order, 'kind' | 'lat' | 'lon' | 'rot' | 'w' | 'h' | 'level' | 'from'>): Plan | Trouble { if (o.kind === 'river') return this.h.river?.plan(o.from ?? 0) ?? 'none'; const F = this.frame(o), D = this.h.D; return o.kind === 'canal' ? D.canal(F, o.w, o.h, o.level!) : o.kind === 'dig' || o.kind === 'mine' ? D.carve(F, o.w, o.h, o.level!) : o.kind === 'fill' ? D.restore(F, o.w, o.h) : D.level(F, o.w, o.h, o.level); }
  private cells(o: Order): Goal[] { let g = this.goals.get(o.id); if (!g) { const p = this.plan(o); if (typeof p === 'string' && p !== 'none' && o.kind !== 'river') this.why.set(o.id, WHY[p]); this.goals.set(o.id, g = typeof p === 'string' ? [] : p.moves.map(m => ({ v: m.v, to: m.to, key: `${m.v.f}/${m.v.i}/${m.v.j}` }))); } return g; }
  private gapOf(g: Goal) { return this.h.D.E.now(g.v.f, g.v.i, g.v.j) - g.to; }
  /** 残りの量 [m³]：掘る分と、盛る分 */
  left(o: Order): { cut: number; fill: number } { let cut = 0, fill = 0; const area = new Map<string, number>(); for (const g of this.cells(o)) { const d = this.gapOf(g); if (!d) continue; const k = `${g.v.i >> 6}/${g.v.j >> 6}`; let a = area.get(k); if (a === undefined) area.set(k, a = this.h.D.area(g.v)); if (d > 0) cut += d * a / 1000; else fill -= d * a / 1000; } return { cut, fill }; }
  inside(o: Pick<Order, 'lat' | 'lon' | 'rot' | 'w' | 'h'>, d: Vec3, pad = 0): boolean { const F = this.frame(o), q = comb([d, this.h.R], [F.at, -this.h.R]), x = q[0] * F.x[0] + q[1] * F.x[1] + q[2] * F.x[2], z = q[0] * F.z[0] + q[1] * F.z[1] + q[2] * F.z[2]; return Math.abs(x) <= o.w + pad && Math.abs(z) <= o.h + pad; }
  trees(o: Pick<Order, 'lat' | 'lon' | 'rot' | 'w' | 'h'>) { return this.h.trees(d => this.inside(o, d), toDir(o) as Vec3); }
  /** 運ぶ元に、まだある数 */
  private stock(o: Order): Record<string, number> { const s = (o.from ?? 0) < 0 ? this.list.find(x => x.id === -o.from!)?.pile : this.box(o.from)?.items; return Object.fromEntries(Object.entries(s ?? {}).filter(([i, n]) => n > 0 && inGroup(i, o.group))); }
  /** 進み具合 0〜1 */
  progress(o: Order): number { if (o.state === 'done') return 1; if (o.kind === 'water') { const f = this.plots(o); return f.length ? f.filter(h => !this.dryPlot(h)).length / f.length : 0; } if (!EARTHY(o.kind)) return o.total ? Math.min(1, o.done / o.total) : 0; if (o.kind === 'river') return o.total ? Math.max(0, Math.min(0.999, 1 - (this.h.river?.left(o.from!) ?? 0) / o.total)) : 0; const l = this.left(o); return o.total ? Math.max(0, Math.min(0.999, 1 - (l.cut + l.fill) / o.total)) : 0; }
  private units(o: Order) { if (!EARTHY(o.kind)) return Math.max(0, o.total - o.done); if (o.kind === 'river') return this.h.river?.left(o.from!) ?? 0; const l = this.left(o); return l.cut + l.fill; }
  /** あと何秒か。30秒以上はたらいていれば、実際の速さから。働く人がいなければ null */
  eta(o: Order): number | null {
    const left = this.units(o), team = this.h.folk().filter(f => o.who.includes(f.key)); if (!team.length || o.state !== 'on' || o.kind === 'water') return null; let m = this.pace.get(o.id); const t = this.h.clock(); if (!m) this.pace.set(o.id, m = { t, left, sec: 0 });
    if (t - m.t > 30 && m.left - left > 1e-6) { m.sec = (t - m.t) / (m.left - left); if (t - m.t > 240) this.pace.set(o.id, { t, left, sec: m.sec }); } return m.sec ? left * m.sec : this.guess(o, team.map(f => f.p));
  }
  /** はじめる前の見積もり [秒]：作業の時間と、物置までの行き帰り */
  guess(o: Order, team: Fellow[]): number {
    if (!team.length || o.kind === 'water') return 0; if (o.kind === 'smelt' || o.kind === 'make' || o.kind === 'run') return o.total * (o.kind === 'run' ? 12 : 40) / team.length; if (o.item === 'hall') { const h = this.h.houses().find(x => x.id === o.from), kg = h && this.h.hall ? this.h.hall.owed(h).reduce((a, [i, n]) => a + weigh(i) * n, 0) : 0; return ((h?.plan ? shell(h.plan).min * (1 - (h.stage ?? 0) / o.total) : 60) + kg / 8 * 30) / team.length; } if (o.kind === 'build') return o.total * 30 / team.length + 30; if (o.kind === 'trade') return o.deal ? this.gap(toDir(o.deal) as Vec3, this.site(o)) / 32000 * 2 * 1440 * 1.3 : 0; if (o.kind === 'scout') return Math.ceil(8 / team.length) * (370 + (o.level ?? 1000) * 2.4 / 32000 * 900); if (o.kind === 'mine') return o.total * 25 / team.length + (this.trip(o) ? Math.ceil(o.total / CARRY / team.length) * (370 + (b => b ? this.gap(toDir(b) as Vec3, this.site(o)) : 0)(this.box(o.box)) * 2 / 32000 * 900) : 0); if (o.kind === 'fish') return Math.ceil(o.total / 2.2 / team.reduce((a, p) => a + chance(p), 0)) * 34; if (o.kind === 'draw') { const s = this.box(o.box), w = s && this.h.water(toDir(s) as Vec3); return Math.ceil(o.total / POTS / team.length) * ((w && s ? this.gap(w, toDir(s) as Vec3) : 60) * 2 / 1.8 + 8); } const b = this.box(o.box), far = b ? this.gap(toDir(b) as Vec3, this.site(o)) : 6, each = (k: Craft) => team.reduce((a, p) => a + speedOf(p, k), 0); if (o.kind === 'haul') { const s = (o.from ?? 0) > 0 ? this.box(o.from) : this.list.find(x => x.id === -o.from!), d = s && b ? this.gap(toDir(s) as Vec3, toDir(b) as Vec3) : 20, w = Object.entries(this.stock(o)).reduce((a, [i, n]) => a + weigh(i) * n, 0); return Math.ceil(w / team.reduce((a, p) => a + capOf(p), 0)) * (d * 2 / 1.8 + 5); }
    if (o.kind === 'wood') return o.total * (7 / each('wood') * 1 + (10 + (b ? 2 * far * 2 / 1.8 : 0)) / team.length); const river = o.kind === 'river', l = river ? { cut: this.h.river?.left(o.from!) ?? 0, fill: 0 } : this.left(o), bag = { ...tools(team[0]) }; for (const s of this.near(this.site(o))) for (const i of Object.keys(s.items ?? {})) if (DIGGERS[i]) bag[i] = 1; const t = DIGGERS[bestDigger(bag, 1) ?? bestDigger(bag, 0)!], out = Math.max(0, l.cut - l.fill), work = (l.cut + l.fill) / (t.rate * each('dig')); return 30 + work + (l.cut * 4 + l.fill * 14 + (b && !river ? out / 2 * (far * 2 / 1.8 + 4) : 0)) / team.length;
  }

  /** 見積もりのために作った、仮の目標を消す */
  forget(id: number) { this.goals.delete(id); this.why.delete(id); }
  // ---------- 指示の出し入れ ----------
  /** 指示の一覧だけを変えて保存する */
  private edit(f: (l: Order[]) => boolean): Promise<boolean> { let next: Order[] = []; return this.h.commit(() => [], h => { next = structuredClone(this.list); if (!f(next)) return false; h.orders = next; h.people = this.h.snap(); return true; }).then(ok => { if (ok) this.list = next; return ok; }); }
  /** level2：掘る・作る数 */
  async add(o: Omit<Order, 'id' | 'made' | 'done' | 'state' | 'pile' | 'loose' | 'total'> & { level2?: number }): Promise<Order | null> {
    let total = 0; const probe = { ...o, id: 0, made: 0, done: 0, state: 'on', pile: {}, loose: {}, total: 0 } as Order; if (o.kind === 'wood') total = this.trees(o)?.length ?? 0; else if (o.kind === 'water') total = this.plots(o).length; else if (o.kind === 'fish') total = this.h.banks(toDir(o) as Vec3).length ? Math.max(1, Math.round(o.level ?? 10)) : 0; else if (o.kind === 'draw') total = this.box(o.box)?.items?.bark_container ?? 0; else if (o.kind === 'mine') { const v = this.h.vein?.(o.item ?? 'stone', toDir(o) as Vec3, []) ?? null, g = this.h.gem?.(o.item ?? 'stone', toDir(o) as Vec3); if (v) o = { ...o, ...v }; else if (!g) return null; total = Math.max(1, Math.round(o.level2 ?? 10)); } else if (o.kind === 'smelt' || o.kind === 'make' || o.kind === 'run') total = o.item && ITEMS[o.item] && this.near(toDir(o) as Vec3).length ? Math.max(1, Math.round(o.level2 ?? 1)) : 0; else if (o.kind === 'build') total = o.item && HOUSES[o.item as HouseKind] && o.item === 'hall' ? (h => h?.plan && !this.list.some(x => x.item === 'hall' && x.from === o.from && x.state !== 'done') ? stepsOf(h.plan) : 0)(this.h.houses().find(x => x.id === o.from && x.kind === 'hall')) : (this.hut(probe) || !this.h.site?.(probe)) ? o.item === 'cabin' ? CABIN_STAGES : o.mach && !this.hut(probe) ? 2 : 1 : 0; else if (o.kind === 'haul') total = Object.values(this.stock(probe)).reduce((a, n) => a + n, 0); else if (o.kind === 'river') total = this.h.river?.left(o.from ?? 0) ?? 0; else if (o.kind === 'scout') total = this.h.leg ? 8 : 0; else if (o.kind === 'trade') total = o.deal && o.item && this.h.group?.(o.deal.id) ? o.who.length : 0; else { const p = this.plan(o); if (typeof p === 'string') return null; total = p.cut + p.fill; } if (total <= 0 || !o.who.length) return null;
    const id = Math.max(0, ...this.list.map(x => x.id)) + 1, ok = await this.edit(l => { if (l.length >= MAX_ORDERS) { const k = l.findIndex(x => x.state === 'done' && !Object.keys(x.pile).length); if (k < 0) return false; l.splice(k, 1); } for (const x of l) if (x.state !== 'done') x.who = x.who.filter(w => !o.who.includes(w)); const { level2: _, ...q } = o; l.push({ ...q, id, total, done: 0, state: 'on', made: this.h.now(), pile: {}, loose: {} }); return true; }); return ok ? this.list.find(x => x.id === id)! : null;
  }
  /** 人を替える・休む・再開する */
  team(id: number, who: string[]) { return this.edit(l => { const o = l.find(x => x.id === id); if (!o) return false; for (const x of l) if (x.id !== id && x.state !== 'done') x.who = x.who.filter(w => !who.includes(w)); o.who = who; return true; }); }
  pause(id: number, on: boolean) { this.pace.delete(id); return this.edit(l => { const o = l.find(x => x.id === id); if (!o || o.state === 'done') return false; o.state = on ? 'on' : 'pause'; return true; }); }
  /** 指示から外す */
  async release(f: Folk) { const o = this.held(f); if (!o) return; this.drop(f); await this.edit(l => { const x = l.find(y => y.id === o.id); if (!x) return false; x.who = x.who.filter(k => k !== f.key); return true; }); this.doing.delete(f.key); }
  /** 指示を終える。現場に積んだ物が残っていれば、「済み」にして山は残す */
  async close(id: number, note = '') {
    const o = this.list.find(x => x.id === id); if (!o) return; const who = this.h.folk().filter(f => o.who.includes(f.key)); const ok = await this.edit(l => { const k = l.findIndex(x => x.id === id); if (k < 0) return false; l[k].state = 'done'; l[k].who = []; /* 近くに前の土の山があれば、1つにまとめる */ const old = o.auto && o.kind === 'mine' && Object.keys(l[k].pile).length ? l.find(x => x !== l[k] && x.state === 'done' && x.kind === 'mine' && x.auto && this.gap(toDir(x) as Vec3, toDir(o) as Vec3) < 60) : null; if (old) { for (const [i, n] of Object.entries(l[k].pile)) old.pile[i] = (old.pile[i] ?? 0) + n; l[k].pile = {}; } if (!Object.keys(l[k].pile).length) l.splice(k, 1); return true; });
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
    if (!text.endsWith('仕事をしている')) f.craft = /を建てている$/.test(text) ? 'knock' : undefined; const site = /て(いる)/.test(text) && !/運|積|飲|食/.test(text) && this.gap(f.d, at) > stop + 0.5; this.doing.set(f.key, site ? '持ち場へ向かっている' : text); const rate = Math.max(0.3, vigor(f.p)) * (anim === 'Swing' || text.endsWith('仕事をしている') ? together(this.of(f)?.who.length ?? 1) : 1); return { quick: { sec: sec / rate, end, text }, at: () => at, stop, speed: 1.9, until: this.h.clock() + 180, reach: () => {
      this.doing.set(f.key, text); if (tool) f.tool = tool; const t = this.h.clock(), s = sec / rate; f.anim = anim; f.animUntil = t + s; const to = comb([at, 1], [f.d, -1]); if (Math.hypot(...to) * this.h.R > 0.3) f.face = at;
      f.task = { at: () => f.d, stop: 99, speed: 0, until: t + s + 60, reach: () => { f.task = null; f.throwAt = this.h.clock() + 0.2; if (this.busy.has(f.key)) return; void end().catch(e => { this.drop(f); f.throwAt = this.h.clock() + 10; this.h.oops(e); }); } };
    } };
  }
  private wait(f: Folk, text: string, sec = 2): null { f.craft = undefined; this.doing.set(f.key, text); f.tool = undefined; f.throwAt = this.h.clock() + sec; return null; }

  /** のどが渇いた・おなかがすいた・疲れたとき。指示が無い住民も使う */
  needs(f: Folk): Task | null { const t = this.need(f); if (t?.quick) t.quick.eat = true; return t ?? this.tidy(f); }
  /** 「おまかせ」の人が、とちゅうでやめた仕事の材料を持ったままなら、物置にもどす */
  private tidy(f: Folk): Task | null {
    const p = f.p, junk = (i: string) => !isTool(i) && !isFood(i) && i !== 'water_bark' && i !== 'bark_container'; if (!p.auto || p.role !== 'resident' || p.doing === 'sleep' || this.busy.has(f.key) || !p.bag.some(([i]) => junk(i)) || this.held(f)) return null; const b = this.near(f.d)[0]; if (!b) return null; let items: Record<string, number> = {};
    return this.go(f, toDir(b) as Vec3, 1.3, 'PickUp', 1.1, null, '物置へ運んでいる', () => this.tx(f, () => [], () => { const h = this.box(b.id), out = f.p.bag.filter(([i]) => junk(i)); if (!h || !out.length) return false; items = { ...h.items }; for (const [i, n] of out) items[i] = (items[i] ?? 0) + n; f.p.bag = f.p.bag.filter(([i]) => !junk(i)); return true; }, (_, __, l) => { const x = l.find(y => y.id === b.id); if (x) x.items = { ...items }; }));
  }
  private need(f: Folk): Task | null {
    const p = f.p, t = this.h.clock(); if (this.busy.has(f.key)) return null; /* 遠い水場などで、まわりに物置が無いときは、住んでいる村の物置 */ const here = this.near(f.d), boxes = here.length || p.role !== 'resident' ? here : this.near(f.home), later = (k: string) => { const x = this.dry.get(`${k}${f.key}`) ?? -Infinity; return x > t && x - t <= 45; /* 留守の分を計算する間は、時計が前に戻る。その間ずっと食べられなくなるのを防ぐ */ }, miss = (k: string) => { this.dry.set(`${k}${f.key}`, t + 45); };
    // のどのかわきが軽く、食べ物が物置にあるときは、先に食べる。水場が遠いと、もどる前に夜になり、食べずに寝てしまう
    const meal1st = p.kcal < 1150 && (p.water ?? 3) > 0.35 && !later('f') && boxes.some(b => Object.keys(b.items ?? {}).some(i => b.items![i] > 0 && safe(i)));
    if ((p.water ?? 3) < 0.9 && !later('w') && !meal1st) {
      const drink = (h: Hands) => { void h; p.water = 3; return true; }; if (p.bag.some(b => b[0] === 'water_bark')) return this.go(f, f.d, 9, 'Eat', 2, null, '水を飲んでいる', () => this.tx(f, () => [], h => { if (!bagRemove(p, 'water_bark', 1)) return false; bagAdd(p, 'bark_container', 1); return drink(h); }));
      const b = boxes.find(x => (x.items?.water_bark ?? 0) > 0), w0 = this.h.water(f.d), way = ((o: Order | null) => !!o && (o.kind === 'trade' || o.kind === 'scout'))(this.of(f)) && this.gap(f.d, f.home) > 500, w = w0 && way && this.gap(w0, f.d) > 2500 ? null : w0; /* 旅の途中は、水のために村まで帰らない */ if (b && (!w || this.gap(toDir(b) as Vec3, f.d) < this.gap(w, f.d))) return this.go(f, toDir(b) as Vec3, 1.3, 'Eat', 2, null, '物置の水を飲みに行く', () => this.fromBox(f, b.id, 'water_bark', () => { p.water = 3; }, 'bark_container'));
      if (w) return this.go(f, w, 1.2, 'Eat', 2.5, null, '水を飲みに行く', () => this.tx(f, () => [], drink)); miss('w');
    }
    if (p.kcal < 1150 && !later('f')) { // 眠る間に、多くて1000 kcal ほど減る。夕食をぬいて寝て、朝に空腹にならない量
      const own = p.bag.map(b => b[0] as string).filter(safe).sort((a, b) => foodKcal(b) - foodKcal(a))[0]; if (own) return this.go(f, f.d, 9, 'Eat', 2, null, '食べている', () => this.tx(f, () => [], () => { const n = meal(p, own, p.bag.find(x => x[0] === own)?.[1] ?? 0); if (!n || !bagRemove(p, own as never, n)) return false; p.kcal = Math.min(2600, p.kcal + foodKcal(own) * n); return true; }));
      for (const b of boxes) { const i = Object.keys(b.items ?? {}).filter(i => b.items![i] > Math.max(SEEDS.has(i) && p.kcal > 250 ? 6 : 0, p.kcal > 0 ? this.h.seeds?.(i) ?? 0 : 0) && safe(i)).sort((a, c) => foodKcal(c) - foodKcal(a))[0]; if (i) return this.go(f, toDir(b) as Vec3, 1.3, 'Eat', 2, null, '物置へ食べに行く', () => this.fromBox(f, b.id, i, n => { p.kcal = Math.min(2600, p.kcal + foodKcal(i) * n); }, undefined, n => meal(p, i, n))); }
      const s = this.h.fruit(f.d); if (s) return this.go(f, s.at, 1.1, 'PickUp', 1.8, null, '木の実を採りに行く', async () => { let ok1 = false; const ok = await this.tx(f, () => [], () => { const stock = this.h.nature.stock(s.id, s.k), q = s.k.parts.find(x => safe(x.item) && !x.blade && stock[x.item] >= 1); if (!q) return false; const n = Math.min(Math.floor(stock[q.item]), q.take); stock[q.item] -= n; bagAdd(p, q.item, n); ok1 = true; return [{ id: s.id, stock }]; }); if (ok && ok1) { this.h.picked(); await this.h.nature.record(s.k, [], f.d); } }); miss('f');
    }
    if (p.energy < 14 && p.doing !== 'sleep') { p.doing = 'sleep'; this.drop(f); this.doing.set(f.key, '眠っている'); } return null;
  }
  /** 物置から1つ取って使う */
  private fromBox(f: Folk, id: number, item: string, use: (n: number) => void, back?: string, many: (have: number) => number = () => 1) { let items: Record<string, number> = {}; return this.tx(f, () => [], () => { const b = this.box(id); const n = Math.min(b?.items?.[item] ?? 0, many(b?.items?.[item] ?? 0)); if (!(n > 0)) return false; items = { ...b!.items }; if (!(items[item] -= n)) delete items[item]; if (back) items[back] = (items[back] ?? 0) + n; use(n); return true; }, (_, __, l) => { const x = l.find(y => y.id === id); if (x) x.items = { ...items }; }); }

  /** 次にすること。null なら、少し待つ */
  next(f: Folk): Task | null {
    if (this.busy.has(f.key)) return null; const n = this.needs(f); if (n) return n; if (f.p.doing === 'sleep') return null; const o = this.of(f); if (!o) return null; for (const [k, c] of this.claims) if (c.who === f.key || c.until < this.h.clock()) this.claims.delete(k); this.why.delete(o.id);
    return o.kind === 'trade' ? this.trade(f, o) : o.kind === 'scout' ? this.scout(f, o) : o.kind === 'mine' ? this.mine(f, o) : o.kind === 'smelt' || o.kind === 'make' || o.kind === 'run' ? this.shop(f, o) : o.kind === 'build' ? this.raise(f, o) : o.kind === 'fish' ? this.angle(f, o) : o.kind === 'draw' ? this.draw(f, o) : o.kind === 'water' ? this.irrigate(f, o) : o.kind === 'wood' ? this.wood(f, o) : o.kind === 'haul' ? this.haul(f, o) : this.earth(f, o);
  }
  private late(f: Folk) { return (f.p.water ?? 3) < 0.5 && (this.dry.get(`w${f.key}`) ?? -Infinity) > this.h.clock() ? '（のどがかわいている。近くに水がない）' : f.p.kcal < 500 ? '（おなかがすいている）' : ''; }
  /** 使える物置。川の工事は遠いので、村の物置まで取りに帰る */
  private depots(o: Order): House[] { const l = [this.box(o.box), ...this.near(this.site(o), this.trip(o) ? 9000 : 150)].filter((b): b is House => !!b); return [...new Set(l)]; }
  /** 掘る道具が物置にも無いとき、物置の材料で、自分の分を作る（作り方・材料・時間は、ふつうの工作と同じ） */
  private ownTool(f: Folk, o: Order, power: number): Task | null {
    if (!this.trip(o)) return null; const id = power > 1 ? 'stone_pick' : 'stone_shovel', r = [...DIG_RECIPES, ...RECIPES].find(x => x.out === id); if (!r) return null; const need = Object.entries(r.need) as [string, number][], b = this.depots(o).find(b => need.every(([i, n]) => (b.items?.[i] ?? 0) >= n)); if (!b) return null; let items: Record<string, number> = {};
    return this.go(f, toDir(b) as Vec3, 1.3, 'PickUp', r.minutes, null, `${ITEMS[id].name}を作っている`, () => this.tx(f, () => [], () => { const h = this.box(b.id); if (!h || need.some(([i, n]) => (h.items?.[i] ?? 0) < n)) return false; items = { ...h.items }; for (const [i, n] of need) if (!(items[i] -= n)) delete items[i]; bagAdd(f.p, id as never, 1); return true; }, (_, __, l) => { const x = l.find(y => y.id === b.id); if (x) x.items = { ...items }; }));
  }
  /** 遠い現場へ行く前に、物置から弁当を持つ。食べに村まで帰らなくてすむ */
  private lunch(f: Folk, o: Order, kcal = 2500): Task | null {
    if (o.kind !== 'scout' && o.kind !== 'trade' && (!this.trip(o) || this.gap(this.site(o), f.home) < 200)) return null; const p = f.p, own = p.bag.reduce((a, [i, n]) => a + (safe(i) ? foodKcal(i) * n : 0), 0), b = this.near(f.d, 90)[0]; if (own >= kcal || !b) return null; const i = Object.keys(b.items ?? {}).filter(i => safe(i) && b.items![i] > (this.h.seeds?.(i) ?? 0) + (SEEDS.has(i) ? 6 : 0)).sort((x, y) => foodKcal(y) / weigh(y) - foodKcal(x) / weigh(x))[0]; if (!i) return null; let got = 0;
    return this.go(f, toDir(b) as Vec3, 1.3, 'PickUp', 1.5, null, '弁当を用意している', () => this.fromBox(f, b.id, i, n => { got = n; bagAdd(p, i as never, got); }, undefined, have => Math.min(Math.max(0, have - (this.h.seeds?.(i) ?? 0)), Math.ceil((kcal > 2500 ? kcal - own : 6000) / foodKcal(i)), Math.max(1, Math.floor((capOf(p) - loadOf(p)) * 0.5 / Math.max(0.01, weigh(i)))))));
  }
  /** 現場で、欠けた刃だけを、掘り出した石で付けかえる。柄とひもは使い続ける */
  private sharpen(p: Fellow, i: string, o: Order): boolean { if (!this.trip(o) || !i.startsWith('stone_') || (o.pile.stone ?? 0) < 2) return false; if (!(o.pile.stone -= 2)) delete o.pile.stone; p.wear = { ...p.wear, [i]: 0 }; return true; }
  /** 要る道具を、近くの物置へ取りに行く */
  private fetchTool(f: Folk, o: Order, ok: (i: string) => boolean, rank: (i: string) => number): Task | null {
    for (const b of this.depots(o)) { const i = b && Object.keys(b.items ?? {}).filter(i => b.items![i] > 0 && ok(i)).sort((x, y) => rank(y) - rank(x))[0]; if (b && i) return this.go(f, toDir(b) as Vec3, 1.3, 'PickUp', 1.2, null, `物置へ${ITEMS[i].name}を取りに行く`, () => this.fromBox(f, b.id, i, () => { bagAdd(f.p, i as never, 1); })); } return null;
  }
  /** 物置に荷車があれば、取りに行く */
  private fetchCart(f: Folk, o: Order): Task | null { return cartOf(f.p) ? null : this.fetchTool(f, o, isCart, haulOf); }
  /** 荷物を物置か、現場の山へ下ろす */
  /** 物置から遠い所で鉱石を掘るときは、土・石を運ばず、穴のそばに積む。積んだ物は、仕事が終わっても残り、受け取れる */
  private far(o: Order) { const b = o.kind === 'mine' ? this.box(o.box) : null; return !!b && !WASTE(o.item!) && this.gap(toDir(b) as Vec3, this.site(o)) > 40; }
  private unload(f: Folk, o: Order, only: (i: string) => boolean = i => !isTool(i) && !isFood(i)): Task {
    const leave = this.far(o) && f.p.bag.some(([i]) => WASTE(i)); if (leave) only = WASTE; const b = leave || o.kind === 'river' ? null : this.box(o.box), at = b ? toDir(b) as Vec3 : this.heap(o); let items: Record<string, number> = {};
    return this.go(f, at, b ? 1.3 : 1.2, 'PickUp', 1.1, null, b ? '物置へ運んでいる' : '現場に積んでいる', async () => {
      let n = 0; const ok = await this.tx(f, () => [], (_, l) => { const x = l.find(y => y.id === o.id), h = b && this.box(b.id); if (!x || (b && !h)) return false; const out = f.p.bag.filter(([i]) => only(i)); n = 0; items = b ? { ...h!.items } : { ...x.pile }; for (const [i, k] of out) { items[i] = (items[i] ?? 0) + k; n += k; } f.p.bag = f.p.bag.filter(([i]) => !only(i)); if (o.kind === 'river') for (const i of FILLERS) delete items[i]; /* 掘った土は、岸に広げて土手にする */ if (!b) x.pile = { ...items }; if (o.kind === 'haul') x.done = Math.min(x.total, x.done + n); if (o.kind === 'draw') x.done = Math.min(x.total, x.done + (Object.fromEntries(out).water_bark ?? 0)); if (!n) return false; train(f.p, 'haul'); const c = cartOf(f.p); if (c && this.wear(f.p, c, 1)) this.h.say(`${f.p.name}の${ITEMS[c].name}が壊れました`); return true; }, (_, __, l) => { const x = b && l.find(y => y.id === b.id); if (x) x.items = { ...items }; }); if (!ok) f.throwAt = this.h.clock() + 3;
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
    const D = this.h.D, l = this.left(o), p = f.p, load = loadOf(p), room = capOf(p) - load, able = Math.max(0, ...Object.keys(tools(p)).map(i => DIGGERS[i]?.ready ? DIGGERS[i].power : 0)), stuck = this.trip(o) && able > 1 ? new Set<string>() : this.hard.get(o.id) ?? new Set<string>(); let mine = tools(p), soil = fillable(this.pileOf(p));
    if (l.cut + l.fill < 1e-6) { if (load >= 0.25) return this.unload(f, o); if (o.kind === 'river') return this.along(f, o); if (this.h.folk().some(q => q !== f && o.who.includes(q.key) && (this.busy.has(q.key) || loadOf(q.p) >= 0.25))) return this.wait(f, '仲間の荷運びを待っている'); if (o.box !== null && Object.keys(o.pile).length && this.box(o.box) && !this.far(o)) return this.clearHeap(f, o); if (o.kind === 'mine') return this.move(f, o); this.wait(f, '終わった', 5); void this.close(o.id, `${KINDS[o.kind].icon} ${KINDS[o.kind].name}が終わりました${o.kind === 'level' ? '。家や柵を建てられます' : o.kind === 'canal' ? '。水が流れてきます' : ''}`).catch(e => this.h.oops(e)); return null; }
    { const q = this.lunch(f, o); if (q) return q; } const best = (pw: number) => { const b = bestDigger(mine, pw); return b ? DIGGERS[b].rate : 0; }, better = (l.cut > 0.3 || l.fill > 0.3) && this.fetchTool(f, o, i => !!DIGGERS[i]?.ready && DIGGERS[i].rate > best(0) * 1.5, i => DIGGERS[i].rate); if (better) return better; if (load < 0.25 && l.cut - l.fill > 1) { const c = this.fetchCart(f, o); if (c) return c; }
    const canCut = l.cut > 1e-6 && room >= 0.9, wantFill = l.fill > 1e-6 && soil > 0.5;
    if (wantFill && (load >= capOf(p) * 0.6 || !canCut || !this.cells(o).some(g => this.gapOf(g) > 0 && !this.claims.has(g.key) && !stuck.has(g.key)))) { const c = this.pick(f, o, -1, soil / 1000, new Set()); if (c.length) return this.fillAt(f, o, c, soil); }
    if (canCut) {
      const c = this.pick(f, o, 1, Math.min(1.2, room * UNIT / 1000), stuck); if (c.length) {
        const need = (g: Goal) => { const v = D.fresh(g.v), q = D.cutBy(v, Math.max(g.to, v.now - SLICE)); return { pw: Math.max(0, ...(Object.entries(q.litres) as [Layer, number][]).map(([k, n]) => n > 0.5 ? HARD[k] : 0)), l: Object.values(q.litres).reduce((a, n) => a + n, 0) }; };
        const top = Math.max(...c.map(g => need(g).pw)), t = bestDigger(mine, top); if (!t) { const get = this.fetchTool(f, o, i => !!DIGGERS[i]?.ready && DIGGERS[i].power >= top, i => DIGGERS[i].rate) ?? this.ownTool(f, o, top); if (get) return get; const s = this.hard.get(o.id) ?? new Set<string>(); for (const g of c) if (!bestDigger(mine, need(g).pw)) { s.add(g.key); this.claims.delete(g.key); } this.hard.set(o.id, s); this.why.set(o.id, top > 1 ? 'かたい岩に当たりました。「石のつるはし」を物置に入れるか、仲間にわたしてください' : '粘土の層です。「掘り棒」か「石のシャベル」を物置に入れるか、仲間にわたしてください'); return this.wait(f, '道具がなくて掘れない', 1); }
        const vol = c.reduce((a, g) => a + need(g).l, 0) / 1000, sec = Math.max(1.4, Math.min(20, vol / (DIGGERS[t].rate * speedOf(p, 'dig') / vigor(p)))); return this.go(f, c[0].v.d, 0.9, t === 'hand' ? 'PickUp' : 'Swing', sec, t === 'hand' ? null : t, `${ITEMS[t]?.name ?? '素手'}で掘っている${this.late(f)}`, () => this.cut(f, o, c));
      }
    }
    if (load >= 0.9 && !wantFill) return this.unload(f, o); if (l.fill > 1e-6 && soil <= 0.5) { const s = this.fetchSoil(f, o); if (s) return s; }
    if (stuck.size && l.cut > 1e-6) { const get = this.trip(o) ? this.fetchTool(f, o, i => !!DIGGERS[i]?.ready && DIGGERS[i].power > 1, i => DIGGERS[i].rate) ?? this.ownTool(f, o, 2) : null; if (get) return get; if (this.trip(o) && this.h.folk().some(q => q !== f && o.who.includes(q.key) && (bestDigger(tools(q.p), 2)) && q.p.doing !== 'sleep')) return this.wait(f, 'つるはしを持つ仲間が、岩を割るのを待っている', 8); this.why.set(o.id, 'かたい所が残っています。「石のつるはし」を物置に入れるか、仲間にわたしてください'); this.hard.delete(o.id); if (load >= 0.25 && l.fill <= 1e-6) return this.unload(f, o); return this.wait(f, '道具を待っている', 8); }
    if (l.fill > 1e-6 && l.cut <= 1e-6 && !this.h.folk().some(q => q !== f && o.who.includes(q.key) && fillable(this.pileOf(q.p)) > 0.5)) { this.why.set(o.id, `土があと約${Math.ceil(l.fill * 1000 / UNIT)}個たりません。物置に土・砂・粘土を入れてください`); return this.wait(f, '土を待っている', 6); }
    return this.wait(f, '順番を待っている');
  }
  /** 人工河川：今の区間が終わったら、次の区間へ進む */
  private along(f: Folk, o: Order): Task | null {
    const V = this.h.river; if (!V) return null; const no = V.trouble(V.plan(o.from!)); if (no) { this.why.set(o.id, no); return this.wait(f, '掘れない所に当たった', 20); } if (this.h.folk().some(q => q !== f && o.who.includes(q.key) && this.busy.has(q.key))) return this.wait(f, '仲間を待っている'); if (this.shift.has(o.id)) return this.wait(f, '次の区間へ', 1); this.shift.add(o.id); this.wait(f, '次の区間へ', 2);
    void V.next(o.from!).then(async at => { if (at === false) return; this.goals.delete(o.id); this.hard.delete(o.id); if (!at) { await this.close(o.id, '🏞 人工河川を掘り終えました。水が流れてきます'); return; } const g = toGeo(at); await this.edit(l => { const x = l.find(y => y.id === o.id); if (!x) return false; x.lat = g.lat; x.lon = g.lon; return true; }); }).catch(e => this.h.oops(e)).finally(() => this.shift.delete(o.id)); return null;
  }
  private shift = new Set<number>();
  private async cut(f: Folk, o: Order, c: Goal[]) {
    const D = this.h.D; let mv: Move[] = [], ores: string[] = [], broke = ''; const ok = await this.tx(f, () => mv, (_, os) => {
      const x = this.pileOf(f.p), bag = tools(f.p), was = o.item ? x.items[o.item] ?? 0 : 0; mv = []; ores = []; broke = ''; let room = (capOf(f.p) - loadOf(f.p)) * UNIT; const used: Record<string, number> = {};
      for (const g of c) { const v = D.fresh(g.v), to = Math.max(g.to, v.now - SLICE); if (v.now <= to) continue; const q = D.cutBy(v, to, undefined, biteOf(bestDigger(bag, 2) ?? 'hand')), L = Object.entries(q.litres) as [Layer, number][], sum = L.reduce((a, [, n]) => a + n, 0); if (sum > room + 1 && mv.length) break; const ts = L.map(([k, n]) => n > 0.5 ? bestDigger(bag, HARD[k]) : 'hand'); if (ts.some(t => !t)) continue; L.forEach(([k, n], i) => { gain(x, YIELD[k], n); used[ts[i]!] = (used[ts[i]!] ?? 0) + n / 1000; }); for (const i of q.ores) { x.items[i] = (x.items[i] ?? 0) + 1; ores.push(i); } room -= sum; mv.push({ v, to }); }
      if (!mv.length) return false; const mo = o.kind === 'mine' ? os.find(y => y.id === o.id) : null; if (mo) mo.done = Math.min(mo.total, mo.done + Math.max(0, (x.items[o.item!] ?? 0) - was)); this.put(f.p, x); const self = os.find(y => y.id === o.id); for (const [t, n] of Object.entries(used)) if (t !== 'hand' && self && (f.p.wear?.[t] ?? 0) + Math.max(1, Math.round(n)) >= (ITEMS[t]?.durability ?? Infinity) && this.sharpen(f.p, t, self)) continue; else if (t !== 'hand' && this.wear(f.p, t, Math.max(1, Math.round(n)))) broke = t; train(f.p, 'dig'); return true;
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
  // ---------- 採鉱 ----------
  private finish(f: Folk, o: Order, text: string): null { this.wait(f, '終わった', 5); void this.close(o.id, o.auto ? '' : text).catch(e => this.h.oops(e)); return null; }
  private others(f: Folk, o: Order) { return this.h.folk().some(q => q !== f && o.who.includes(q.key) && (this.busy.has(q.key) || loadOf(q.p) >= 0.25)); }
  /** 遠くを探す：1人が1つの方角を受け持つ。見つけた物は、村に帰ってから地図にのる */
  private legs = new Map<string, { id: number; leg: number; way: Vec3[]; at: number }>();
  private scout(f: Folk, o: Order): Task | null {
    const c = this.site(o), H = this.h; if (!H.leg || !H.seen) return null; let t = this.legs.get(f.key); if (t && t.id !== o.id) { this.legs.delete(f.key); t = undefined; }
    if (!t) { const q = this.lunch(f, o); if (q) return q; const gone = new Set(Object.keys(o.loose).filter(k => k.startsWith('leg_')).map(k => +k.slice(4))); for (const x of this.legs.values()) if (x.id === o.id) gone.add(x.leg); let leg = -1; for (let k = 0; k < o.total; k++) { const v = (k * 3) % o.total; if (!gone.has(v)) { leg = v; break; } } // となりの方角が続かないように、順番をとばす
      if (leg < 0) { if ([...this.legs].some(([k, x]) => k !== f.key && x.id === o.id && o.who.includes(k))) return this.wait(f, '仲間の帰りを待っている', 20); return this.finish(f, o, '🧭 まわりを探し終えました'); } this.legs.set(f.key, t = { id: o.id, leg, way: H.leg(c, leg, o.level ?? 1000), at: 0 }); }
    const me = t; if (me.at < me.way.length) { const to = me.way[me.at]; return this.go(f, to, 4, 'Idle', 4, null, '遠くを探している', async () => { me.at++; }); }
    return this.go(f, c, 4, 'Idle', 2, null, '見つけた物を、村へ知らせにもどっている', async () => { const l = H.seen!(c, me.way, f.p.name); let fresh: Lead[] = []; const ok = await this.tx(f, () => [], (h, os) => { const x = os.find(y => y.id === o.id); if (!x) return false; const old = h.leads ?? []; fresh = l.filter(a => !old.some(b => b.id === a.id)); h.leads = [...old, ...fresh].slice(-MAX_LEADS); x.loose[`leg_${me.leg}`] = 1; x.done = Math.min(x.total, x.done + 1); train(f.p, 'haul'); return true; }); this.legs.delete(f.key); if (ok && fresh.length) this.h.say(`🧭 ${f.p.name}が、${[...new Set(fresh.map(x => ITEMS[x.item]?.name.replace(/（.*）/, '') ?? x.item))].slice(0, 3).join('・')}のある所を見つけました`); });
  }
  /** 隊商：荷を持つ → 1日ずつ歩く → 換える → 帰る。1人ずつの進み具合は loose に残すので、閉じても続きから歩く（1：行き、2：帰り、3：着いた） */
  private trade(f: Folk, o: Order): Task | null {
    const D = o.deal, g = D && this.h.group?.(D.id), p = f.p, me = `s_${p.id}`, at = o.loose[me] ?? 0, name = ITEMS[o.item!]?.name.replace(/（.*）/, '') ?? ''; if (!D || !g) return this.finish(f, o, ''); const to = toDir(D) as Vec3, from = this.site(o), b = this.box(o.box), mark = (x: Order, v: number) => { x.loose[me] = v; if (v === 3) x.done = Math.min(x.total, x.done + 1); };
    if (o.done >= o.total) return this.finish(f, o, `🐾 隊商が${D.name}から帰りました。${name} ${o.loose.got ?? 0}個`); if (at === 3) return this.wait(f, '仲間の帰りを待っている', 30);
    if (at === 0) {
      if (!b) { this.why.set(o.id, '物置がありません'); return this.wait(f, '荷物がない', 20); } const days = daysTo(this.gap(to, from) / 1000) * 2 + 0.5, kcal = Math.round(days * MEAL), own = p.bag.reduce((a, [i, n]) => a + (safe(i) ? foodKcal(i) * n : 0), 0); if (this.gap(f.d, toDir(b) as Vec3) > 60) return this.go(f, toDir(b) as Vec3, 1.3, 'Idle', 1, null, '物置へ行く', async () => {}); const q = this.lunch(f, o, kcal); if (q) return q; if (own < kcal * 0.6) { this.why.set(o.id, `弁当が足りません。1人に約${kcal.toLocaleString()} kcal いります`); return this.wait(f, '弁当を待っている', 30); }
      const c = this.fetchCart(f, o); if (c) return c; let items: Record<string, number> = {}; return this.go(f, toDir(b) as Vec3, 1.3, 'PickUp', 3, null, '荷物をまとめている', () => this.tx(f, () => [], (_, l) => { const x = l.find(y => y.id === o.id), h = this.box(b.id); if (!x?.deal || !h) return false; items = { ...h.items }; let took = 0; const team = Math.max(1, x.total - Object.keys(x.loose).filter(k => k.startsWith('s_')).length); for (const i of Object.keys(x.deal.give)) { const share = Math.ceil(x.deal.give[i] / team), w = weigh(i), n = Math.min(share, items[i] ?? 0, w > 0 ? Math.floor((capOf(p) - loadOf(p)) / w) : share); if (n > 0) { bagAdd(p, i as never, n); took += n; x.deal.give[i] -= n; if (!x.deal.give[i]) delete x.deal.give[i]; x.loose[`g_${p.id}_${i}`] = n; if (!(items[i] -= n)) delete items[i]; } } mark(x, took ? 1 : 3); return true; }, (_, __, l) => { const x = l.find(y => y.id === b.id); if (x) x.items = { ...items }; }));
    }
    const goal = at === 1 ? to : from, m = this.gap(f.d, goal); if (m > 60) { const t = Math.min(1, 9000 / m), q = comb([f.d, 1 - t], [goal, t]), l = Math.hypot(...q); return this.go(f, t >= 1 ? goal : [q[0] / l, q[1] / l, q[2] / l], 5, 'Idle', 2, null, at === 1 ? `${D.name}へ向かっている` : `${D.name}から帰っている`, async () => { p.water = 3; }); } // 道中の水は、通った沢や川でくむ（簡略化。水の無い土地を通る道は、はじめから選べない）
    if (at === 1) return this.go(f, goal, 60, 'PickUp', 30, null, '品物を換えている', async () => { const ok = await this.tx(f, () => [], (h, l) => { const x = l.find(y => y.id === o.id); if (!x) return false; const give: Record<string, number> = {}, pre = `g_${p.id}_`, L = h.partners ?? [], P = L.find(y => y.id === g.id), now = this.h.now(), stock = stockOf(g, P, now), w = weigh(o.item!); for (const k of Object.keys(x.loose)) if (k.startsWith(pre)) { const i = k.slice(pre.length), n = Math.min(x.loose[k], this.count(p, i)); if (n > 0) give[i] = n; delete x.loose[k]; } const free = capOf(p) - loadOf(p) + Object.entries(give).reduce((a, [i, n]) => a + weigh(i) * n, 0), n = Math.min(gains(g, give, o.item!, stock, P?.trust), w > 0 ? Math.floor(free / w) : 999); if (n > 0) { for (const [i, k] of Object.entries(give)) bagRemove(p, i as never, k); bagAdd(p, o.item! as never, n); x.loose[`n_${p.id}`] = n; h.partners = [...L.filter(y => y.id !== g.id), settle(g, P, now, give, o.item!, n)].slice(-MAX_PARTNERS); } train(p, 'haul'); mark(x, 2); return true; }); if (ok && ITEMS[o.item!]?.atlasId) await this.h.discover(ITEMS[o.item!].atlasId, D); });
    if (!b) return this.wait(f, '物置がない', 20); let items: Record<string, number> = {}; return this.go(f, toDir(b) as Vec3, 1.3, 'PickUp', 2, null, '持ち帰った物を下ろしている', () => this.tx(f, () => [], (_, l) => { const x = l.find(y => y.id === o.id), h = this.box(b.id); if (!x || !h) return false; items = { ...h.items }; const n = Math.min(x.loose[`n_${p.id}`] ?? 0, this.count(p, o.item!)); if (n > 0) { bagRemove(p, o.item! as never, n); items[o.item!] = (items[o.item!] ?? 0) + n; x.loose.got = (x.loose.got ?? 0) + n; } for (const [i, k] of [...p.bag]) if (canGive(i) && !isTool(i) && !isFood(i)) { bagRemove(p, i as never, k); items[i] = (items[i] ?? 0) + k; } delete x.loose[`n_${p.id}`]; mark(x, 3); return true; }, (_, __, l) => { const x = l.find(y => y.id === b.id); if (x) x.items = { ...items }; }));
  }
  private mine(f: Folk, o: Order): Task | null {
    const load = loadOf(f.p), i = o.item!, name = ITEMS[i].name.replace(/（.*）/, ''); if (o.done >= o.total) { if (load >= 0.25 || this.count(f.p, i)) return this.unload(f, o); if (this.others(f, o)) return this.wait(f, '仲間の荷運びを待っている'); return this.finish(f, o, `💎 ${name}を${o.done}個 採りました`); }
    const g = load < capOf(f.p) * 0.9 ? this.h.gem?.(i, f.d) : null; if (g && !this.claims.has(g.id)) {
      this.claims.set(g.id, { who: f.key, until: this.h.clock() + 90, at: g.at }); return this.go(f, g.at, 1.1, 'PickUp', 1.6, null, `${name}のかけらを拾っている`, async () => { let got = 0; const ok = await this.tx(f, () => [], (_, l) => { const x = l.find(y => y.id === o.id), stock = this.h.nature.stock(g.id, g.k); if (!x || !(stock[i] >= 1)) return false; got = 1; stock[i] -= 1; bagAdd(f.p, i as never, 1); x.done = Math.min(x.total, x.done + 1); train(f.p, 'dig'); return [{ id: g.id, stock }]; }); this.free(f); if (ok && got) { this.h.picked(); if (ITEMS[i].atlasId) await this.h.discover(ITEMS[i].atlasId, toGeo(f.d)); } }); }
    if (o.level === undefined) return this.move(f, o); return this.earth(f, o);
  }
  private dug = new Map<number, GeoPos[]>();
  /** 掘り終わった。次に掘る所へ移る */
  private move(f: Folk, o: Order): Task | null {
    if (loadOf(f.p) >= 0.25) return this.unload(f, o); if (this.others(f, o)) return this.wait(f, '仲間の荷運びを待っている'); const not = [...(this.dug.get(o.id) ?? []), { lat: o.lat, lon: o.lon }], v = this.h.vein?.(o.item!, this.site(o), not) ?? null; this.dug.set(o.id, not.slice(-12));
    if (!v || not.length > 12) { const name = ITEMS[o.item!].name.replace(/（.*）/, ''); if (o.done > 0) return this.finish(f, o, `💎 近くで採れる${name}が無くなりました（${o.done}個）`); this.why.set(o.id, `近くに、${name}の採れる所がありません`); return this.wait(f, '掘る所を探している', 30); }
    this.goals.delete(o.id); this.hard.delete(o.id); void this.edit(l => { const x = l.find(y => y.id === o.id); if (!x) return false; Object.assign(x, v); return true; }).catch(e => this.h.oops(e)); return this.wait(f, '次に掘る所を探している', 2);
  }
  // ---------- 精錬と加工 ----------
  /** 作業場：炉。無ければ作業台、それも無ければ物置のそば */
  private desk(o: Pick<Order, 'lat' | 'lon'>, st: string): House | null { const at = toDir(o) as Vec3; return this.h.houses().filter(b => b.kind === st && this.gap(toDir(b) as Vec3, at) < 150).sort((a, b) => this.gap(toDir(a) as Vec3, at) - this.gap(toDir(b) as Vec3, at))[0] ?? null; }
  private bench(o: Order, hot: boolean): House | null { const at = this.site(o), l = this.h.houses().filter(b => (b.kind === 'furnace' || (!hot && b.kind === 'workbench')) && this.gap(toDir(b) as Vec3, at) < 150).sort((a, b) => (hot ? 0 : +(b.kind === 'workbench') - +(a.kind === 'workbench')) || (b.stage ?? 0) - (a.stage ?? 0) || this.gap(toDir(a) as Vec3, at) - this.gap(toDir(b) as Vec3, at)); return l[0] ?? null; }
  /** まわりの物置と、その人の荷物を合わせた数 */
  private stores(o: Pick<Order, 'lat' | 'lon'>, p?: Fellow) { const s: Record<string, number> = p ? Object.fromEntries(p.bag) : {}; for (const b of this.near(toDir(o) as Vec3)) for (const [i, n] of Object.entries(b.items ?? {})) s[i] = (s[i] ?? 0) + n; return s; }
  placeOf(o: Pick<Order, 'lat' | 'lon'>): Place { const f = this.bench(o as Order, true); return { ...(f ? this.h.place?.(f) ?? { furnace: true, brick: !!f.stage, wind: false } : { furnace: false, brick: false, wind: false }), mills: this.mills(o), st: ['workbench', ...STATIONS].filter(k => this.desk(o, k)), ore: this.oresBy(o) }; }
  private lodes = new Map<string, Record<string, number>>();
  /** 歩いて行ける鉱脈の、浅い所で採れる鉱石の割合。鉱脈は動かないので、場所ごとに覚える */
  private oresBy(o: Pick<Order, 'lat' | 'lon'>): Record<string, number> | undefined {
    const ores = this.h.D.ores; if (!ores) return undefined; const far = this.h.leads?.() ?? [], k = `${o.lat.toFixed(4)}/${o.lon.toFixed(4)}/${far.length}`; let l = this.lodes.get(k); if (l) return l; l = {}; for (const { b } of ores.near(toDir(o) as Vec3, VEIN_R)) if (b.top < this.h.D.limit.dig - 1.5) { const all = b.sys.cap.reduce((a, x) => a + x[1], 0) || 1; for (const [i, n] of b.sys.cap) l[i] = Math.max(l[i] ?? 0, n / all); }
    for (const x of far) if (!x.out && this.gap(toDir(x) as Vec3, toDir(o) as Vec3) < 9000) for (const i of [x.item, ...(x.more ?? [])]) l[i] ??= 0.15; // 遠いので、手間が大きいとみなす
    if (this.lodes.size > 30) this.lodes.clear(); this.lodes.set(k, l); return l;
  }
  /** 近くの、動力の来ている機械 */
  mills(o: Pick<Order, 'lat' | 'lon'>): NonNullable<Place['mills']> { const at = toDir(o) as Vec3, l = this.h.houses(); return l.filter(h => h.kind === 'mill' && isMach(h.mach) && MAKES[h.mach] && this.gap(toDir(h) as Vec3, at) < 150 && ableTo(l, h, this.h.R) > 0.02).map(h => ({ id: h.id, mach: h.mach as Mach, due: dueOf(h) + (h.items?.[MAKES[h.mach as Mach]!] ?? 0) })); }
  /** 次にすること（画面でも使う） */ plans(item: string, n: number, at: Pick<Order, 'lat' | 'lon'>, p?: Fellow): Step { return nextFor(item, n, this.stores(at, p), this.placeOf(at)); }
  private shop(f: Folk, o: Order): Task | null {
    const p = f.p, i = o.item!, left = o.total - o.done, s = left > 0 ? this.plans(i, left, o, p) : null, job = s && 'need' in s ? s : null, extra = (q: string) => !isFood(q) && (!isTool(q) || q === i) && !(job && q in job.need), full = p.bag.some(([q]) => extra(q)); if (full) return this.unload(f, o, extra);
    if (left <= 0) { if (this.others(f, o)) return this.wait(f, '仲間を待っている'); return this.finish(f, o, `${KINDS[o.kind].icon} ${ITEMS[i].name}を${o.done}個 作りました`); }
    if (!job) { const over = (q: string) => !isTool(q) && !isFood(q); if (p.bag.some(([q]) => over(q))) return this.unload(f, o, over); const t = s!, name = ITEMS[t.item]?.name.replace(/（.*）/, '') ?? ''; if (o.auto) return this.finish(f, o, ''); this.why.set(o.id, 'text' in t ? t.text : `${name}があと${(t as { n: number }).n}個たりません。${({ wood: '木を切る', mine: '採鉱', gather: '採集', hunt: '狩り', draw: '水くみ', fish: '釣り' } as Record<string, string>)[t.do]}を頼むか、物置に入れてください`); return this.wait(f, '材料を待っている', 10); }
    if (job.do === 'run') return this.tend(f, o, job);
    const c = this.carry(f, o, job.need, job.name); if (c) return c;
    const b = (job.st ? this.desk(o, job.st) : job.do === 'beat' ? this.desk(o, 'anvil') : null) ?? this.bench(o, job.hot), at = b ? toDir(b) as Vec3 : f.d, craft = craftOf(job, job.st, !!job.saw), swing = craft === 'clang' || craft === 'chisel' || craft === 'saw' || craft === 'knock'; f.craft = craft; f.desk = b?.id;
    return this.go(f, at, b ? b.kind === 'furnace' ? 1.5 : 1.15 : 9, swing ? 'Swing' : 'PickUp', Math.max(2, job.sec / (0.5 + apt(p, 'make'))), craft === 'clang' || craft === 'chisel' ? 'hammer' : null, `${job.name}仕事をしている`, () => this.done1(f, o, job));
  }
  /** ほかの人が使う分と重ならないように、先に材料を取る。そろっていれば undefined */
  private carry(f: Folk, o: Order, need: Record<string, number>, name: string): Task | null | undefined {
    const p = f.p, lack = Object.entries(need).map(([q, n]) => [q, n - this.count(p, q)] as const).filter(x => x[1] > 0); if (!lack.length) return undefined;
    const b = this.near(this.site(o)).find(x => lack.some(([q]) => (x.items?.[q] ?? 0) > 0)); if (!b) return this.wait(f, '材料を待っている', 5); let items: Record<string, number> = {};
    return this.go(f, toDir(b) as Vec3, 1.3, 'PickUp', 1.2, null, `${name}材料を取りに行く`, async () => { const ok = await this.tx(f, () => [], () => { const h = this.box(b.id); if (!h) return false; items = { ...h.items }; let any = false; for (const [q, n] of lack) { const k = Math.min(n, items[q] ?? 0); if (k > 0) { bagAdd(p, q as never, k); any = true; if (!(items[q] -= k)) delete items[q]; } } return any; }, (_, __, l) => { const x = l.find(y => y.id === b.id); if (x) x.items = { ...items }; }); if (!ok) f.throwAt = this.h.clock() + 3; });
  }
  /** 機械の番：材料を入れ、できるのを待ち、できた物を取る。歩いて運んだ分だけが、機械に入る */
  private tend(f: Folk, o: Order, job: Job): Task | null {
    const p = f.p, mill = () => this.h.houses().find(h => h.id === job.mill && h.kind === 'mill' && isMach(h.mach)), h = mill(); if (!h) return this.wait(f, '機械を待っている', 5); const m = h.mach as Mach, name = MACHINES[m].name, out = MAKES[m]!, at = toDir(h) as Vec3, inside = h.items?.[out] ?? 0, due = dueOf(h), feed = Object.entries(job.need), key = `m${h.id}`;
    if (job.n) {
      const s = this.stores(o, p), room = capOf(p) - loadOf(p) + feed.reduce((a, [i]) => a + weigh(i) * this.count(p, i), 0), one = feed.reduce((a, [i, n]) => a + weigh(i) * n, 0), hold = Math.min(...feed.map(([i, n]) => (HOPPER - (h.items?.[i] ?? 0)) / n)), times = Math.min(Math.ceil(job.n / Math.max(1, job.out[out] ?? 1)), Math.max(1, Math.floor(Math.min(20, one ? room / one : 20))), Math.floor(hold), ...feed.map(([i, n]) => Math.floor((s[i] ?? 0) / n)));
      if (times > 0) { const need = Object.fromEntries(feed.map(([i, n]) => [i, n * times])), c = this.carry(f, o, need, `${name}の`); if (c !== undefined) return c;
        return this.go(f, at, 1.9, 'PickUp', 1.6, null, `${name}に材料を入れている`, async () => { const now = this.h.now(); const ok = await this.tx(f, () => [], () => { const x = mill(); if (!x || x.mach !== m) return false; for (const [i, n] of Object.entries(need)) if ((x.items?.[i] ?? 0) + n > HOPPER || !bagRemove(p, i as never, n)) return false; train(p, 'make', 0.002); return true; }, (_, __, l) => { const x = l.find(y => y.id === h.id); if (!x) return; if (!dueOf(x)) x.tick = Math.max(x.tick ?? 0, now); const q = { ...x.items }; for (const [i, n] of Object.entries(need)) q[i] = (q[i] ?? 0) + n; x.items = q; }); if (!ok) f.throwAt = this.h.clock() + 3; }); }
    }
    const most = Math.max(1, Math.floor((capOf(p) - loadOf(p)) / Math.max(0.05, weigh(out)))), who = this.claims.get(key); if (inside > 0 && (!due || inside >= Math.min(most, o.total - o.done)) && (!who || who.who === f.key)) { const k = Math.min(inside, most); this.claims.set(key, { who: f.key, until: this.h.clock() + 60, at });
      return this.go(f, at, 1.9, 'PickUp', 1.4, null, `${name}から${ITEMS[out].name}を取り出している`, async () => { const ok = await this.tx(f, () => [], (_, l) => { const x = mill(), y = l.find(q => q.id === o.id); if (!x || !y || !((x.items?.[out] ?? 0) >= k)) return false; bagAdd(p, out as never, k); if (o.item === out) y.done = Math.min(y.total, y.done + k); train(p, 'make'); return true; }, (_, __, l) => { const x = l.find(y => y.id === h.id); if (!x) return; const q = { ...x.items }; if (!((q[out] = (q[out] ?? 0) - k) > 0)) delete q[out]; x.items = q; }); this.free(f); if (ok) this.h.learned?.('', { [out]: k }); }); }
    if (this.gap(f.d, at) > 3.2) return this.go(f, at, 2.4, 'Idle', 1, null, `${name}の番をしている`, async () => {}); f.face = at; return this.wait(f, `${name}の番をしている`, 3);
  }
  private async done1(f: Folk, o: Order, j: Job) {
    const p = f.p; let hit = false; const ok = await this.tx(f, () => [], (h, l) => { const x = l.find(y => y.id === o.id); if (!x) return false; for (const [i, n] of Object.entries(j.need)) if (!bagRemove(p, i as never, n)) return false; for (const [i, n] of Object.entries(j.out)) bagAdd(p, i as never, n); const got = j.out[o.item!] ?? 0; x.done = Math.min(x.total, x.done + got); if (j.key) { const c = h.craft ?? { names: {}, known: [] }; if (!c.known.includes(j.key)) h.craft = { ...c, known: [...c.known, j.key].slice(-60) }; } train(p, 'make', 0.006); hit = true; return true; });
    if (!ok || !hit) { f.throwAt = this.h.clock() + 3; return; } this.h.learned?.(j.key ?? '', j.out);
  }
  // ---------- 建築 ----------
  /** その場所にある、機械を置く小屋 */ private hut(o: Pick<Order, 'lat' | 'lon' | 'item' | 'mach'>): House | null { return o.item === 'mill' && o.mach ? this.h.houses().find(h => h.kind === 'mill' && this.gap(toDir(h) as Vec3, toDir(o) as Vec3) < 0.6) ?? null : null; }
  /** 設計した建物を建てる：物置から材料を運びこみ、そろった分から建てる。何人でも、一緒に働ける */
  private hall(f: Folk, o: Order): Task | null {
    const p = f.p, H = this.h.hall, h = this.h.houses().find(x => x.id === o.from && x.kind === 'hall'); if (!H || !h?.plan) return this.finish(f, o, ''); const steps = stepsOf(h.plan), name = h.name || USES[h.use ?? 'free'].name; if ((h.stage ?? 0) >= steps) return p.bag.some(([i]) => !isTool(i) && !isFood(i)) ? this.unload(f, o) : this.finish(f, o, `🎉 ${name}ができました`);
    const at = toDir(h) as Vec3, far = Math.hypot(h.plan.w, h.plan.d) / 2 + 0.9, owed = new Map(H.owed(h)), mine = [...owed.keys()].filter(i => this.count(p, i) > 0), team = this.h.folk().filter(x => x !== f && this.of(x)?.id === o.id), left = new Map([...owed].map(([i, n]) => [i, n - team.reduce((a, x) => a + this.count(x.p, i), 0)] as const).filter(x => x[1] > 0));
    if (mine.length) return this.go(f, at, far, 'PickUp', 1.5, null, `${name}へ材料を運びこんでいる`, async () => { const put: Record<string, number> = {}; await this.tx(f, () => [], () => { const x = this.h.houses().find(y => y.id === h.id); if (!x) return false; for (const [i, n] of H.owed(x)) { const k = Math.min(n, this.count(p, i)); if (k > 0 && bagRemove(p, i as never, k)) put[i] = k; } if (!Object.keys(put).length) return false; train(p, 'haul', 0.002); return true; }, (_, __, l) => { const x = l.find(y => y.id === h.id); if (!x) return; const q = { ...x.items }; for (const [i, k] of Object.entries(put)) q[i] = (q[i] ?? 0) + k; x.items = q; }); });
    const extra = (i: string) => !isTool(i) && !isFood(i); if (p.bag.some(([i]) => extra(i))) return this.unload(f, o, extra);
    // 1人は建て、ほかの人は運ぶ。運ぶ物が無くなれば、みんなで建てる
    const ready = (h.stage ?? 0) < H.upTo(h), hammer = team.some(x => this.doing.get(x.key)?.endsWith('を建てている')); if (ready && (!hammer || !left.size || !this.near(at).some(x => [...left.keys()].some(i => (x.items?.[i] ?? 0) > 0)))) { const stage = h.stage ?? 0; return this.go(f, at, far - 0.3, 'Swing', Math.max(2.5, Math.min(20, shell(h.plan).min / steps) / (left.size ? 1 : 1 + team.length)), null, `${name}を建てている`, () => this.tx(f, () => [], (_, l) => { const x = l.find(y => y.id === o.id), q = this.h.houses().find(y => y.id === h.id); if (!x || !q || q.stage !== stage || stage >= H.upTo(q)) return false; x.done = Math.min(x.total, stage + 1); train(p, 'make', 0.004); return true; }, (_, __, l) => { const q = l.find(y => y.id === h.id); if (q?.stage === stage) H.rise(l, h.id); })); }
    const b = left.size ? this.near(at).find(x => [...left.keys()].some(i => (x.items?.[i] ?? 0) > 0)) : undefined;
    if (b) { const c = this.fetchCart(f, o); if (c) return c; let items: Record<string, number> = {}; return this.go(f, toDir(b) as Vec3, 1.3, 'PickUp', 1.2, null, `${name}の材料を取りに行く`, async () => { const ok = await this.tx(f, () => [], () => { const x = this.box(b.id); if (!x) return false; items = { ...x.items }; let any = false; for (const [i, n] of left) { const room = capOf(p) - loadOf(p), w = weigh(i), k = Math.min(n, items[i] ?? 0, Math.max(any ? 0 : 1, w > 0 ? Math.floor(room / w) : 20)); if (k > 0) { bagAdd(p, i as never, k); any = true; if (!(items[i] -= k)) delete items[i]; } } return any; }, (_, __, l) => { const x = l.find(y => y.id === b.id); if (x) x.items = { ...items }; }); if (!ok) f.throwAt = this.h.clock() + 2; }); }
    if (!left.size) return this.wait(f, `${name}の材料を待っている`, 3); this.why.set(o.id, `${[...left].slice(0, 4).map(([i, n]) => `${ITEMS[i].name.replace(/（.*）/, '')}があと${n}個`).join('・')}たりません。物置に入れてください`); return this.wait(f, '材料を待っている', 8);
  }
  private raise(f: Folk, o: Order): Task | null {
    if (o.item === 'hall') return this.hall(f, o);
    const p = f.p, kind = o.item as HouseKind, at = this.site(o), up = kind === 'cabin' ? this.h.houses().find(h => h.kind === 'cabin' && this.gap(toDir(h) as Vec3, at) < 0.6) : null, stage = up?.stage ?? 0, hut = this.hut(o), mach = o.mach as Mach, name = hut ? MACHINES[mach].name : HOUSES[kind].name; if (o.done >= o.total || hut?.mach || (kind === 'cabin' && stage >= CABIN_STAGES)) { if (loadOf(p) >= 0.25) return this.unload(f, o); return this.finish(f, o, `🔨 ${name}ができました`); }
    const need = (hut ? { ...MACHINES[mach].need, ...(o.cogs && { gear: o.cogs * 2 }) } : up ? stage < CABIN_LOGS ? { log: 1 } : ROOF : HOUSES[kind].recipe.need) as Record<string, number>, want = up && stage < CABIN_LOGS ? { log: Math.min(CABIN_LOGS - stage, Math.max(1, Math.floor(capOf(p) / 3))) } : need, lack = Object.entries(need).filter(([i, n]) => this.count(p, i) < n);
    if (lack.length) { const extra = (i: string) => !isTool(i) && !isFood(i) && !(i in need); if (p.bag.some(([i]) => extra(i))) return this.unload(f, o, extra); const l = this.near(at), b = l.find(x => lack.some(([i]) => (x.items?.[i] ?? 0) > 0)), s = this.stores(o, p), gone = lack.filter(([i, n]) => (s[i] ?? 0) < n); if (!b || gone.length) { if (o.auto) return p.bag.some(([i]) => !isTool(i) && !isFood(i)) ? this.unload(f, o) : this.finish(f, o, ''); this.why.set(o.id, `${gone.map(([i, n]) => `${ITEMS[i].name.replace(/（.*）/, '')}があと${n - (s[i] ?? 0)}個`).join('・')}たりません。物置に入れてください`); return this.wait(f, '材料を待っている', 10); }
      if (!up) { const c = this.fetchCart(f, o); if (c) return c; } let items: Record<string, number> = {}; return this.go(f, toDir(b) as Vec3, 1.3, 'PickUp', 1.2, null, '建てる材料を取りに行く', () => this.tx(f, () => [], () => { const h = this.box(b.id); if (!h) return false; items = { ...h.items }; let any = false; for (const [i, n] of Object.entries(want)) { const k = Math.min(n - this.count(p, i), items[i] ?? 0); if (k > 0) { bagAdd(p, i as never, k); any = true; if (!(items[i] -= k)) delete items[i]; } } return any; }, (_, __, l) => { const x = l.find(y => y.id === b.id); if (x) x.items = { ...items }; })); }
    const wheel = kind === 'waterwheel', bad = up || hut ? null : this.h.site?.(o); if (bad) { this.why.set(o.id, bad); return this.wait(f, '建てられない', 15); }
    return this.go(f, wheel ? this.h.water(at) ?? at : at, kind === 'cabin' ? 2.6 : 2, 'Swing', up ? 3 : 7, null, hut ? `${name}を組み立てている` : `${name}を建てている`, async () => { let id = 0; const now = this.h.now(), power = wheel ? this.h.flow?.(at) : null; if (wheel && !power) { this.why.set(o.id, '水の流れが無くなりました'); f.throwAt = this.h.clock() + 15; return; } const ok = await this.tx(f, () => [], (_, l) => { const x = l.find(y => y.id === o.id), hs = this.h.houses(), c = up && hs.find(y => y.id === up.id); if (!x || (up && c?.stage !== stage) || (hut && (hs.find(y => y.id === hut.id)?.mach || !hs.some(y => y.id === hut.id))) || (!up && !hut && (x.done > 0 || hs.length >= MAX_HOUSES || hs.some(y => y.kind === kind && this.gap(toDir(y) as Vec3, at) < 0.6)))) return false; for (const [i, n] of Object.entries(need)) if (!bagRemove(p, i as never, n)) return false; id = Math.max(0, ...hs.map(y => y.id)) + 1; x.done = Math.min(x.total, x.done + 1); train(p, 'make', 0.006); return true; }, (_, __, l) => { if (up) { const y = l.find(z => z.id === up.id); if (y) y.stage = stage + 1; } else if (hut) { const y = l.find(z => z.id === hut.id); if (y) { y.mach = mach; y.items = {}; y.part = 0; y.tick = now; if (o.cogs) y.cogs = o.cogs; } } else l.push({ id, kind, lat: o.lat, lon: o.lon, rot: o.rot, ...(kind === 'storage' && { items: {} }), ...(kind === 'cabin' && { stage: 1 }), ...(kind === 'furnace' && { stage: 0 }), ...power, ...(kind === 'mill' && { items: {}, tick: now }) } as House); }); if (!ok) f.throwAt = this.h.clock() + 3; });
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
