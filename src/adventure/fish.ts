// 魚：どの水に何がすむか、大きさ、好きなえさ、食いつくまでの流れ、引き合い、記録（画面を使わない）
// すむ条件（気温・標高・川か海か）は、図鑑の記録のまま。大きさの幅・好きなえさ・引きの強さは、このゲームの決まり
import { ITEMS, type ItemDef, type Recipe } from '@et/game/data';
import { DISHES, INGREDIENTS, cookNutrition, methodById } from '@et/game/cooking';
import { entryById } from '@et/atlas/entries';
import type { Hands } from '../world/store';

export { WATERS, validFish, type Caught, type FishLog, type Water } from './fish-save';
import type { FishLog, Water } from './fish-save';
export type Bait = 'worm' | 'hopper' | 'raw_meat' | 'raw_fish';
export interface FishDef { id: string; /** すむ水 */ in: Water[]; /** 好きなえさ。1がいちばん好き */ likes: Partial<Record<Bait, number>>; /** 夜に動く度合い 0〜1 */ night: number; /** 1 kg のときの長さ [cm]。長さは重さの3乗根に比例させる */ cm: number; /** 引きの強さ */ pull: number; /** いる深さ：0 水面近く、1 底 */ deep: number; /** 泳ぐ速さ [m/秒] */ speed: number; /** 食べない訳 */ no?: string; /** とげの強さ */ sting?: number }
const F = (id: string, i: Water[], likes: FishDef['likes'], night: number, cm: number, pull: number, deep: number, speed: number, more: Partial<FishDef> = {}): FishDef => ({ id, in: i, likes, night, cm, pull, deep, speed, ...more });
/** 岸から釣れる魚。マグロ・サメ・マンタなど大きな沖の魚は、岸からは釣れないので入れていない */
export const FISH: FishDef[] = [
  F('A00039', ['river', 'lake', 'sea'], { hopper: 1, worm: 0.7, raw_fish: 0.6, raw_meat: 0.3 }, 0.3, 44, 1.2, 0.35, 0.9),
  F('A00123', ['river', 'pond', 'lake', 'sea'], { worm: 1, raw_fish: 0.8, raw_meat: 0.6 }, 0.95, 82, 0.9, 0.95, 0.4),
  F('CL-A030', ['river', 'pond', 'lake'], { worm: 0.9, raw_fish: 1, raw_meat: 1, hopper: 0.6 }, 0.8, 48, 1, 0.9, 0.4),
  F('CL-A015', ['sea'], { raw_fish: 1, worm: 0.7, raw_meat: 0.4 }, 0.6, 44, 1, 1, 0.35),
  F('A00098', ['sea'], { raw_fish: 0.9, worm: 0.9, raw_meat: 0.7 }, 0.5, 30, 0.5, 0.6, 0.35),
  F('CL-A010', ['sea'], { raw_fish: 1, worm: 0.7, raw_meat: 0.5 }, 0.7, 30, 0.6, 0.7, 0.3, { sting: 6 }),
  F('CL-A022', ['sea'], { worm: 0.8, raw_fish: 0.5 }, 0.1, 25, 0.3, 0.6, 0.3, { no: '体の表面に毒を出すことがある' }),
  F('A00051', ['sea'], { worm: 0.8, raw_fish: 0.6 }, 0.1, 27, 0.2, 0.6, 0.3)
];
export const fishDef = (id: string) => FISH.find(f => f.id === id);
export const fishName = (id: string) => entryById(id)?.name ?? '魚';
export interface Place { water: Water; /** 気温 [℃]（1年の平均） */ tempC: number; /** 標高 [m] */ height: number; /** 水の深さ [m] */ depth: number }
type Need = { kind: string; tempC: [number, number] | null; elevMaxM?: number; seaToo?: boolean; depthM?: [number, number] };
/** その水で暮らせる魚。雨の条件は見ない（水辺があるかの目安で、ここには実際に水がある）。標高の上限は、海と行き来する魚だけに使う。ほかの魚は、その高さの気温で決める */
export function fishAt(p: Place): FishDef[] {
  return FISH.filter(f => { const n = entryById(f.id)?.need as unknown as Need | undefined; if (!n || !f.in.includes(p.water)) return false; if (p.water === 'sea' && n.kind === 'river' && !n.seaToo) return false; return (!n.tempC || (p.tempC >= n.tempC[0] && p.tempC <= n.tempC[1])) && (p.water === 'sea' || !n.seaToo || p.height <= (n.elevMaxM ?? 1e9)); });
}
/** 重さ [kg]：図鑑の重さを真ん中に、小さい物から大きい物まで。u・v は 0〜1 の乱数 */
export function weigh(f: FishDef, u: number, v: number) { const mid = (entryById(f.id) as unknown as { animal?: { massKg?: number } } | undefined)?.animal?.massKg ?? 1, z = Math.sqrt(-2 * Math.log(Math.max(1e-6, u))) * Math.cos(v * Math.PI * 2); return Math.max(0.01, mid * 0.62 * Math.exp(Math.max(-1.6, Math.min(1.7, z * 0.55)))); }
export const lengthOf = (f: FishDef, kg: number) => f.cm * Math.cbrt(kg);
export const sizeText = (cm: number, kg: number) => `${cm < 10 ? cm.toFixed(1) : Math.round(cm)} cm・${kg < 1 ? `${Math.max(1, Math.round(kg * 1000))} g` : `${kg.toFixed(1)} kg`}`;
/** 取れる身の数（1つ 250 g。骨や頭を除いて半分）。小さい魚は逃がす */
export const MIN_KEEP = 0.3; export const fillets = (f: FishDef, kg: number) => f.no || kg < MIN_KEEP ? 0 : Math.max(1, Math.min(20, Math.round(kg * 2)));

// ---------- 道具・えさ・料理 ----------
type Def = Omit<ItemDef, 'id'>;
const G = ITEMS.raw_meat;
const NEW: Record<string, Def> = {
  rod_wood: { category: 'tool', name: '枝の釣り竿', icon: '🎣', atlasId: '', massKg: 0.6, holdM: 1.75, durability: 40, tool: { reach: 0.8, damage: 2, chop: 0, cut: 0 }, note: '枝にひもを結び、とがらせた木の針を付けた竿。針は外れやすい' } as unknown as Def,
  rod_bone: { category: 'tool', name: '骨針の釣り竿', icon: '🎣', atlasId: '', massKg: 0.6, holdM: 1.95, durability: 90, tool: { reach: 0.8, damage: 2, chop: 0, cut: 0 }, note: '骨をけずった、かえしのある針の竿。外れにくく、大きな魚にも強い' } as unknown as Def,
  worm: { category: 'material', name: 'ミミズ', icon: '🪱', atlasId: 'A00032', massKg: 0.005, note: '湿った土の中にいる。釣りのえさ', source: '石をどけるか、土を掘ると見つかる（雨の少ない所と、寒い所にはいない）' } as unknown as Def,
  hopper: { category: 'material', name: 'バッタ', icon: '🦗', atlasId: 'A00031', massKg: 0.001, note: '草むらにいる虫。釣りのえさ', source: '昼間に、草や枯れ草を採ると見つかる' } as unknown as Def,
  raw_fish: { ...G, name: '生の魚', icon: '🐟', atlasId: '', note: '釣った魚の身（250 g）。生では寄生虫でおなかをこわすことがある', source: '釣り竿で釣る', food: { kcal: 325, protein: 50, fat: 13, carb: 0, vitC: 0, water: 0.18, rawRisk: 0.3 } } as unknown as Def,
  dried_fish: { ...G, name: '魚の干物', icon: '🐠', atlasId: '', massKg: 0.1, note: '開いて、日と風で干した魚。火が無くても食べられ、軽い', source: '「道具と服」で、生の魚から作る', food: { kcal: 310, protein: 49, fat: 11, carb: 0, vitC: 0, water: 0.03 } } as unknown as Def
};
const DISH: [string, string, string, Record<string, number>, string[], string][] = [
  ['grilled_fish', '焼き魚', '🐟', { raw_fish: 1 }, ['grill', 'stone_bake'], '焚き火で中まで焼いた魚'],
  ['fish_skewer', '魚の串焼き', '🍢', { raw_fish: 2 }, ['skewer'], '枝に刺して、火のそばでじっくり焼いた魚'],
  ['berry_fish', '木の実そえ焼き魚', '🍽️', { raw_fish: 1, berries: 1 }, ['grill', 'stone_bake'], '焼き魚に、あまずっぱい実をそえた料理'],
  ['land_sea', '肉と魚の石焼き', '🍲', { raw_fish: 1, raw_meat: 1 }, ['stone_bake', 'grill'], '肉と魚を、いっしょに石で焼いた料理']
];
const I = ITEMS as Record<string, ItemDef>;
for (const [id, d] of Object.entries(NEW)) I[id] ??= { ...d, id } as ItemDef;
for (const [id, name, icon, ingredients, methods, note] of DISH) if (!I[id]) { I[id] = { ...ITEMS.cooked_meat, id, name, icon, note, atlasId: '', food: cookNutrition(Object.entries(ingredients).flatMap(([i, n]) => Array<string>(n).fill(i)) as never, methodById(methods[0])!) } as ItemDef; DISHES.push({ id, ingredients, methods } as never); }
if (!(INGREDIENTS as string[]).includes('raw_fish')) (INGREDIENTS as string[]).splice(1, 0, 'raw_fish');
export const FISH_ITEMS = [...Object.keys(NEW), ...DISH.map(d => d[0])];
export const FISH_RECIPES = ([
  { id: 'rod_wood', out: 'rod_wood', n: 1, need: { branch: 2, cord: 2 }, tools: ['flake'], minutes: 20, note: '枝の先にひもを結び、とがらせた小枝を針にする' },
  { id: 'rod_bone', out: 'rod_bone', n: 1, need: { branch: 1, cord: 3, bone: 1 }, tools: ['flake'], minutes: 35, note: '骨をけずって、かえしのある針を作る' },
  { id: 'dried_fish', out: 'dried_fish', n: 2, need: { raw_fish: 2 }, tools: ['flake'], minutes: 30, note: '魚を開いて、日の当たる所に干す' }
] as unknown[]) as Recipe[];
export const isRod = (id: string | null | undefined): id is string => id === 'rod_wood' || id === 'rod_bone';
export const isFishItem = (id: string) => id in NEW;
const BAITS: Bait[] = ['worm', 'hopper', 'raw_fish', 'raw_meat'];
/** えさに寄る魚の中から、好みに合わせて1種類を選ぶ */
export function hooked(l: FishDef[], bait: Bait, u: number): FishDef | null { const w = l.map(f => f.no ? 0 : f.likes[bait] ?? 0), sum = w.reduce((a, b) => a + b, 0); if (!sum) return null; let r = u * sum; for (const [k, f] of l.entries()) if ((r -= w[k]) < 0) return f; return l[l.length - 1]; }
export const baitsIn = (items: Record<string, number>) => BAITS.filter(b => items[b] > 0);
/** 石をどけた・草を採ったときに、えさの虫が見つかるか。u は 0〜1 の乱数 */
export function bugIn(what: 'stone' | 'grass' | 'soil', p: { tempC: number; rain: number; day: boolean; wet: boolean }, u: number): Bait | null {
  if (what === 'grass') return p.day && !p.wet && p.tempC >= 5 && p.tempC <= 36 && u < 0.4 ? 'hopper' : null; return p.rain >= 300 && p.tempC >= 2 && p.tempC <= 34 && u < (what === 'soil' ? 0.3 : p.wet ? 0.75 : 0.5) ? 'worm' : null;
}

// ---------- 釣りの流れ ----------
export type Phase = 'wait' | 'nibble' | 'bite' | 'fight';
export interface Near { key: string; def: FishDef; kg: number; /** 浮きまでの距離 [m] */ gap: number }
export type Bitten = 'come' | 'nibble' | 'sink' | 'stolen' | 'early' | 'hooked' | 'run' | 'tired' | 'snap' | 'slip' | 'landed';
/** 1回の仕掛け。浮きが沈んだ短い間に合わせると、かかる。強く引きすぎると切れ、ゆるめすぎると外れる */
export class Angler {
  phase: Phase = 'wait'; /** 寄ってきている魚 */ fish: Near | null = null; /** 糸の張り 0〜1 */ pull = 0; /** 岸までの残り [m] */ left = 0; run = false; time = 0; dips = 0; done = false; /** 浮きの沈み 0〜1 */ dip = 0; private next = 0; private slack = 0; private gone = new Set<string>();
  constructor(readonly bait: Bait, readonly bone: boolean, private rnd: () => number = Math.random) {}
  private to(p: Phase, sec: number) { this.phase = p; this.time = 0; this.next = sec; }
  /** 合わせられる長さ [秒]。骨の針は少し長い */
  get window() { return (this.bone ? 1.35 : 1.1); }
  /** near：浮きの近くの魚。night：夜か 0〜1、calm：静かにしているか */
  tick(dt: number, near: Near[], env: { night: number; calm: boolean }): Bitten | null {
    if (this.done) return null; this.time += dt; this.dip = Math.max(0, this.dip - dt * 3); const f = this.fish = this.fish && this.phase !== 'fight' ? near.find(n => n.key === this.fish!.key) ?? null : this.fish;
    if (this.phase === 'wait') {
      if (f) { if (f.gap < 0.45) { this.dips = 1 + Math.floor(this.rnd() * 3); this.to('nibble', 0.5 + this.rnd() * 0.9); return null; } if (this.time > 14) { this.gone.add(f.key); this.fish = null; } return null; }
      for (const n of near) { if (n.gap > 9 || this.gone.has(n.key)) continue; const like = n.def.likes[this.bait] ?? 0, awake = 1 - 0.65 * Math.abs(env.night - n.def.night); if (this.rnd() < 0.28 * like * awake * (env.calm ? 1 : 0.35) * (1.3 - n.gap / 9) * dt) { this.fish = n; this.time = 0; return 'come'; } } return null;
    }
    if (this.phase === 'nibble') { if (!f) { this.to('wait', 0); return null; } if (this.time < this.next) return null; if (this.dips-- > 0) { this.dip = 0.35; this.time = 0; this.next = 0.45 + this.rnd() * 1.1; return 'nibble'; } this.to('bite', this.window); this.dip = 1; return 'sink'; }
    if (this.phase === 'bite') { this.dip = 1; if (this.time < this.next) return null; this.done = true; return 'stolen'; }
    const kg = f!.kg, p = f!.def.pull * Math.min(2.2, 0.5 + Math.sqrt(kg) * 0.45); let out: Bitten | null = null;
    if (this.time > this.next) { this.run = !this.run; this.to('fight', this.run ? 0.9 + this.rnd() * 1.1 * p : 1.4 + this.rnd() * 1.6); out = this.run ? 'run' : 'tired'; }
    this.pull += (this.run ? 0.07 * p : -0.3) * dt; this.left += this.run ? 0.35 * p * dt : 0; this.slack = this.pull <= 0 ? this.slack + dt : 0; this.pull = Math.max(0, this.pull);
    if (this.pull >= 1) { this.done = true; return 'snap'; } if (this.slack > (this.bone ? 4.5 : 3) || this.left > 24) { this.done = true; return 'slip'; } return out;
  }
  /** 合わせる・引く。far：岸までの距離 [m] */
  strike(far: number): Bitten | null {
    if (this.done) return null;
    if (this.phase === 'bite') { const kg = this.fish!.kg; if (kg < 0.8) { this.done = true; return 'landed'; } this.pull = 0.35; this.left = far; this.run = true; this.slack = 0; this.to('fight', 0.8); return 'hooked'; }
    if (this.phase === 'fight') { const kg = this.fish!.kg, heavy = 1 + Math.sqrt(kg) * 0.28 * this.fish!.def.pull; this.pull += (this.run ? 0.3 : 0.085) * (this.bone ? 0.85 : 1); this.left -= (this.run ? 0.15 : 1.25) / heavy; if (this.pull >= 1) { this.done = true; return 'snap'; } if (this.left <= 1.2) { this.done = true; return 'landed'; } return null; }
    this.done = true; return 'early';
  }
}

// ---------- 記録と、魚の数 ----------
export const ROOMS: Record<Water, number> = { river: 5, pond: 5, lake: 5, sea: 6 };
/** 増える速さ [1/分]。残りが多いほど、早く元にもどる。とりつくすと、よそから来た少しの魚から増えるので、1日半ほどかかる */ const BREED = 0.00225, STRAY = 0.3;
/** 今その場所で減っている数（端数あり）。場所の広さまで、だんだん増える */
export function lostNow(l: FishLog | null | undefined, zone: string, w: Water, min: number) { const t = l?.taken[zone], K = ROOMS[w]; if (!t || t[0] <= 0) return 0; const n = Math.max(STRAY, K - t[0]); return Math.max(0, K - K / (1 + (K - n) / n * Math.exp(-BREED * Math.max(0, min - t[1])))); }
export const roomFor = (l: FishLog | null | undefined, zone: string, w: Water, min: number) => { const n = lostNow(l, zone, w, min); return n < 0.5 ? ROOMS[w] : Math.max(0, Math.floor(ROOMS[w] - n + 1e-6)); /* 少なめに数える。もどりきる手前は、もどったとみなす */ };
/** 釣った魚を書きとめる。取れた身の数と、記録が伸びたかを返す */
export function land(h: Pick<Hands, 'items' | 'fish'>, f: FishDef, kg: number, w: Water, zone: string, min: number, now: number): { got: number; first: boolean; best: boolean } {
  const l: FishLog = { log: { ...h.fish?.log }, taken: { ...h.fish?.taken } }, o = l.log[f.id], got = fillets(f, kg), best = !o || kg > o.kg; l.log[f.id] = { n: (o?.n ?? 0) + 1, ...(best ? { kg: Math.round(kg * 1000) / 1000, cm: Math.round(lengthOf(f, kg) * 10) / 10, at: now, in: w } : { kg: o.kg, cm: o.cm, at: o.at, in: o.in }) };
  if (got) { h.items.raw_fish = (h.items.raw_fish ?? 0) + got; const n = lostNow(l, zone, w, min); l.taken[zone] = [Math.floor(Math.min(ROOMS[w], n + 1) * 100 + 1e-6) / 100, Math.max(0, Math.floor(min))]; for (const k of Object.keys(l.taken)) if (k !== zone && min - l.taken[k][1] > 4000) delete l.taken[k]; const ks = Object.keys(l.taken); if (ks.length > 400) delete l.taken[ks.sort((a, b) => l.taken[a][1] - l.taken[b][1])[0]]; }
  h.fish = l; return { got, first: !o, best: best && !!o };
}
