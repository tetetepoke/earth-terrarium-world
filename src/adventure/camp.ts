// 体（体力・おなか・水分）、焚き火、料理、食べる・飲む（画面を使わない）。
// 消費の速さ・料理・栄養・火のつきやすさ・体温・疲れは、今までの冒険のデータのまま。けがの出血は、まだ入れていない
import { BUILDS, ITEMS, RECIPES, type ItemId, type Nutrition } from '@et/game/data';
import { DISHES, INGREDIENTS, METHODS, cookNutrition, methodById, resolveDish, type Method } from '@et/game/cooking';
import { KCAL_PER_MIN, MAX_KCAL, MAX_WATER, type Activity } from '@et/game/survival';
import { CROPS } from '@et/game/village';
import { growIn, harvestOf, poured } from './soil';
import type { WorldStore } from '../world/store';
import type { GeoPos } from '../world/geo';
import { clock as world } from '../world/clock';
import { digBonus, digger, missing, use } from './craft';
import { bladeIn } from './invent';
import { FEED, HOPPER, MACHINES, MAX_COGS, cogsOf, isMach, type Mach } from './machines';
import { bill, solve, validKara, type Kara } from './karakuri';
import { FIXES, cellAt, done, flaw, gear, isUse, rigOf, shell, stepsOf, validPlan, type Fix, type Plan, type Rig, type Use } from './hall';
import { frameOf } from './yard';
import { comb, unit } from '../terrain/vec';
import { toGeo } from '../world/geo';
import { DOUSE, FIRE_WET, IGNITE_WET } from './sky';
import { MAX_LED, PEN, fodderOf, keepPen, setTrap, spOf, type Kept, type PenNews, type Wild } from './keep';

export interface BodyState { hp: number; kcal: number; water: number; /** おなかをこわしている残りの秒 */ sick: number; protein: number; fat: number; carb: number; vitC: number; /** 体温 [℃] */ temp: number; /** 疲れ 0〜100 */ fatigue: number }
/** まわりの様子。clothing：服の保温 0〜0.9、fireHeat：焚き火の暖かさ 0〜1 */
export interface Around { airC: number; fireHeat: number; bed: boolean; shelter: boolean; clothing: number; /** 雨や水でぬれている */ wet?: boolean }
export const HOUSE_KINDS = ['bed', 'shelter', 'storage', 'fence', 'farm', 'cabin', 'pen', 'trap', 'workbench', 'furnace', 'waterwheel', 'shaft', 'mill', 'hall', 'anvil', 'potter', 'loom', 'stove', 'mason', 'well'] as const;
export type HouseKind = typeof HOUSE_KINDS[number];
/** 畑の作物。at：最後に育ち具合を計算した時刻 [ms]。閉じている間のぶんは、次に開いたときに進める */
export interface Sown { kind: string; growth: number; moist: number; at: number; /** 育つ間の、水と気候のよさの平均 0〜1。取れる数にきく */ well?: number }
export interface House { id: number; kind: HouseKind; lat: number; lon: number; /** 正面の向き。北から東まわりの度 */ rot: number; /** 物置の中身 */ items?: Record<string, number>; /** 畑 */ crop?: Sown; /** 畑に、水路や川からしみてくる水 0〜1 */ wet?: number; /** 丸太の家：積んだ本数。最後の1は屋根 */ stage?: number; /** 囲いの動物。えさと卵は items */ herd?: Kept[]; /** わなにかかった動物 */ caught?: string; /** 囲い・わな・機械を最後に進めた時刻 [ms] */ tick?: number; /** 機械小屋の機械と、木・金属の歯車の組の数、1回分のとちゅう 0〜1 */ mach?: string; /** 自分で組み立てた機械 */ kara?: Kara; cogs?: number; fine?: number; part?: number; /** 水車の、最後に測った動力 [W]・回転 [回/分]・落差 [m]・流れ [m/秒] */ watts?: number; rpm?: number; head?: number; flow?: number; /** 設計した建物：設計・使い道・名前。できるまで items は運びこんだ材料 */ plan?: Plan; use?: Use; name?: string; /** 中に置かれている建物の番号 */ hall?: number; /** 閉じた柵の中で飼うときの、中の場所と、飼える数。柵の1つがまとめて覚える */ pen?: { lat: number; lon: number; room: number } }
/** 動物を飼える所か：囲い、または、閉じた柵 */
export const isPen = (h: House) => h.kind === 'pen' || !!h.pen;
export const roomOf = (h: House) => h.pen?.room ?? PEN.capacity;
/** 遊びの時刻。min：経度0度の、はじまりからの分。skew：眠って先に進んだぶん [ms]（植物の育ちに足す） */
/** at：保存したときの、端末の時計から決めた時刻。時計を戻しても、同じ時間を2回数えないため */
export interface Clock { min: number; skew: number; at?: number; /** 一時停止中：止めた時刻 [ms]。閉じている間も止まったまま */ hold?: number }
export interface Fire { id: number; lat: number; lon: number; lit: boolean; /** 燃える残りの秒（遊んでいる間だけ減る） */ fuel: number }
export const freshBody = (): BodyState => ({ hp: 100, kcal: 1800, water: 2.4, sick: 0, protein: 0.7, fat: 0.7, carb: 0.7, vitC: 0.7, temp: 37, fatigue: 10 });
/** 丸太の家：丸太24本を積み、枯れ草と枝で屋根をふく */
export const CABIN_LOGS = 24, CABIN_STAGES = 25, ROOF: Partial<Record<ItemId, number>> = { dry_grass: 12, branch: 4 };
const place = (id: string, need: Record<string, number>, tools: string[]) => ({ id, out: id, n: 1, need, tools, minutes: 90, place: true, note: '' });
/** 水車まわり。形と動きは machines.ts */
const WORKS: Record<string, unknown> = {
  waterwheel: { name: '水車', icon: '🎡', w: 2.4, d: 1.2, maxRise: 9, note: '水の力で回る車。流れが速く、落差が大きいほど、力が出る', recipe: place('waterwheel', { board: 8, nail: 12, axle: 1, fitting: 2 }, ['hammer']) },
  shaft: { name: '中継の軸', icon: '➖', w: 0.6, d: 0.6, maxRise: 1.5, note: '回る力を、7 m 先まで伝える', recipe: place('shaft', { axle: 1, branch: 2, cord: 1 }, ['flake']) },
  hall: { name: '設計した建物', icon: '🏗️', w: 5, d: 5, maxRise: 0.35, note: '自分で設計する建物', recipe: place('hall', {}, []) },
  anvil: { name: '金床', icon: '⚒️', w: 0.9, d: 0.8, maxRise: 0.5, note: '金属をたたく台', recipe: place('anvil', { stone: 5, log_short: 1 }, []) },
  potter: { name: 'ろくろ', icon: '🏺', w: 0.9, d: 0.9, maxRise: 0.5, note: '回しながら、粘土の形を作る台', recipe: place('potter', { stone: 3, log_short: 2, cord: 1 }, []) },
  loom: { name: '織機', icon: '🧵', w: 1, d: 0.9, maxRise: 0.5, note: '糸を張って、布を織る台', recipe: place('loom', { branch: 8, cord: 4, log_short: 1 }, []) },
  stove: { name: 'かまど', icon: '🍲', w: 0.9, d: 0.9, maxRise: 0.5, note: '火をかこって、料理する所', recipe: place('stove', { stone: 6, clay: 3 }, []) },
  mason: { name: '石切り台', icon: '🪨', w: 0.9, d: 0.9, maxRise: 0.5, note: '石をわって、角をそろえる台', recipe: place('mason', { stone: 4, log_short: 2 }, []) },
  well: { name: '井戸', icon: '🪣', w: 1.3, d: 1.3, maxRise: 0.5, note: '地下水まで掘った井戸。川が遠くても、水をくめる', recipe: place('well', { stone: 14, log_short: 2, cord: 2 }, []) },
  mill: { name: '機械小屋', icon: '🏚️', w: 2.2, d: 2.2, maxRise: 0.6, note: '中に置く機械を選んで、水車の力で動かす', recipe: place('mill', { board: 6, nail: 8, axle: 1, log_short: 2 }, ['hammer']) }
};
export const HOUSES = Object.fromEntries(HOUSE_KINDS.map(k => [k, WORKS[k] ? WORKS[k] : k === 'cabin' ? { ...BUILDS.cabin, recipe: { id: 'cabin', out: 'cabin', n: 1, need: { log: 1 }, minutes: 10, place: true, note: '' }, w: 3.6, d: 3.6, maxRise: 0.9 } : k === 'furnace' ? { name: '炉', icon: '🏺', w: 1.3, d: 1.3, maxRise: 0.5, note: '石を積み、粘土をぬった炉。焚き火よりずっと熱い火になる', recipe: { id: 'furnace', out: 'furnace', n: 1, need: { stone: 8, clay: 4 }, minutes: 60, place: true, note: '' } } : { recipe: RECIPES.find(r => r.id === k)!, ...BUILDS[k as keyof typeof BUILDS], ...(k === 'farm' && { maxRise: 1 }) }])) /* 畑は坂に沿わせるので、今までより急な坂にも作れる */ as unknown as Record<HouseKind, { recipe: typeof RECIPES[number]; name: string; icon: string; w: number; d: number; maxRise: number; note: string }>;
export const MAX_HOUSES = 200, SLEEP_RATE = 30, DAY_MIN = 1440;
export const MAX_FIRES = 20, MAX_FUEL = 180, SLOTS = 4;
/** くべたときに、のびる時間 [分] */
export const FUEL: Record<string, number> = { dry_branch: 40, log_short: 120 };
/** くんだままの水は、ときどきおなかをこわす。わかすと安全になる（新しい地球だけの決まり） */
if (ITEMS.water_bark.food) ITEMS.water_bark.food.rawRisk = 0.05;
(ITEMS as Record<string, unknown>).boiled_water ??= { ...ITEMS.water_bark, id: 'boiled_water', atlasId: '', name: 'わかした水', icon: '🫖', note: '焚き火でわかした、安全な水', source: '焚き火の「料理する」で、くんだ水をわかす', food: { ...ITEMS.water_bark.food!, rawRisk: 0 } };
export const isWater = (id: string) => id === 'water_bark' || id === 'boiled_water';
export const foodLike = (id: string) => !!ITEMS[id]?.food;
export const FIRE_RECIPE = RECIPES.find(r => r.id === 'campfire')!;
/** いまの時代（石器）で使える調理方法 */
export const WAYS: Method[] = METHODS.filter(m => m.era === 'stone');
const WATER_PER_SEC = 3 / 3600, NUTR = ['protein', 'fat', 'carb', 'vitC'] as const;
const DAILY = { protein: 60, fat: 60, carb: 300, vitC: 100 };

/** 遊びの dt 分（起きている間は1秒＝1分）進める。calm：しばらく襲われていない */
export function tickBody(b: BodyState, dt: number, act: Activity, env: Around, calm: boolean) {
  const airC = env.airC, sleep = act === 'sleep'; b.kcal = Math.max(0, b.kcal - (KCAL_PER_MIN[act] + (b.temp < 36.5 ? 0.3 * (36.5 - b.temp) : 0)) * dt); // 寒いと、震えて余分に使う
  let w = WATER_PER_SEC * (act === 'run' ? 2 : act === 'walk' || act === 'work' ? 1.4 : sleep ? 0.6 : 1); if (airC > 28) w *= 1 + (airC - 28) * 0.08; if (b.sick > 0) w *= 2.2;
  b.water = Math.max(0, b.water - w * dt); b.sick = Math.max(0, b.sick - dt); for (const k of NUTR) b[k] = Math.max(0, b[k] - dt / (7 * 1440));
  // 体温：37℃に戻ろうとするが、気温・動き・服・小屋・焚き火で変わる
  const cloth = Math.min(0.9, env.clothing), cover = (env.shelter ? 0.35 : 0) + (env.bed && sleep ? 0.25 : 0), comfort = 28 - (act === 'run' ? 12 : act === 'walk' || act === 'work' ? 6 : 0) - cloth * 18 - cover * 10 - env.fireHeat * 16, k = 0.004 * (env.wet ? 2.4 : 1) * (1 - Math.min(0.7, cloth + cover)); // ぬれていると、早く冷える
  b.temp += (Math.min(41, Math.max(32, 37 + (airC - comfort) * 0.12)) - b.temp) * Math.min(1, k * dt * 6);
  b.fatigue = sleep ? Math.max(0, b.fatigue - 100 / 480 * (env.shelter ? 1.25 : 1) * (env.bed ? 1.2 : 0.8) * (b.temp < 35.5 ? 0.4 : 1) * dt) : Math.min(100, b.fatigue + 100 / 960 * (act === 'run' ? 1.6 : 1) * dt);
  let hurt = 0; if (b.kcal <= 0) hurt += 100 / (4 * 1440); if (b.water <= 0) hurt += 100 / (1.5 * 1440); if (b.sick > 0) hurt += 0.01; if (b.temp < 35) hurt += (35 - b.temp) * 0.08; if (b.temp > 39.5) hurt += (b.temp - 39.5) * 0.08; if (b.fatigue >= 100) hurt += 0.02;
  // 休むと少しずつ治る。食べた栄養がかたよると遅い。寒すぎる・暑すぎるときは治らない
  if (calm && b.kcal > 300 && b.water > 0.3 && !b.sick && b.temp > 35.5 && b.temp < 39) b.hp = Math.min(100, b.hp + (sleep ? 0.12 : 0.3) * dt * Math.min(1, NUTR.reduce((a, q) => a + b[q], 0) / 3));
  b.hp = Math.max(0, b.hp - hurt * dt);
}
/** その経度の時刻 0〜24 */
export const hourAt = (min: number, lon: number) => ((min / 60 + lon / 15) % 24 + 24) % 24;
/** 太陽が真上にある向き。季節は科学計算に無いので、春分・秋分の太陽（赤道の上）とする */
export const sunDir = (min: number): [number, number, number] => { const a = (180 - min / DAY_MIN * 360) * Math.PI / 180; return [Math.sin(a), 0, Math.cos(a)]; };
/** 1日の気温の変化。昼の2時ごろがいちばん暖かい。雲が多いほど小さい */
export const dayWarmth = (hour: number, cloud: number) => 6 * (1 - 0.5 * cloud) * Math.sin((hour - 8) / 24 * Math.PI * 2);
/** 食べる。体力は、エネルギー 100 kcal につき 6 戻る。sick：おなかをこわす */
export function eatInto(b: BodyState, f: Nutrition, sick: boolean) {
  b.kcal = Math.min(MAX_KCAL, b.kcal + f.kcal); b.water = Math.min(MAX_WATER, b.water + f.water); for (const k of NUTR) b[k] = Math.min(1, b[k] + f[k] / DAILY[k] / 7 * 3);
  if (sick) b.sick = Math.max(b.sick, 240); else b.hp = Math.min(100, b.hp + f.kcal * 0.06);
}
export interface Cookable { dish: string; ingredients: string[]; way: Method }
const count = (l: string[]) => { const c: Record<string, number> = {}; for (const i of l) c[i] = (c[i] ?? 0) + 1; return c; };
/** 料理できない理由。できるなら null */
export function cookProblem(items: Record<string, number>, ing: string[], way: Method): string | null {
  if (!ing.length) return '食材を選んでください'; if (ing.length > SLOTS || ing.some(i => !(INGREDIENTS as string[]).includes(i))) return 'その組み合わせは料理できません';
  const need = count(ing); if (way.consume) need[way.consume] = (need[way.consume] ?? 0) + 1; for (const [i, n] of Object.entries(need)) if ((items[i] ?? 0) < n) return `${ITEMS[i].name}が足りません`;
  return way.tool && !(items[way.tool] > 0) ? `${ITEMS[way.tool].name}がいります` : null;
}
/** 今の持ち物で作れる、名前のある料理 */
export const cookables = (items: Record<string, number>): Cookable[] => DISHES.flatMap(d => {
  const ing = Object.entries(d.ingredients).flatMap(([i, n]) => Array<string>(n!).fill(i)), way = d.methods.map(m => methodById(m)!).find(m => WAYS.includes(m) && !cookProblem(items, ing, m)); return way ? [{ dish: d.id as string, ingredients: ing, way }] : [];
}).sort((a, b) => b.ingredients.length - a.ingredients.length);
export const cookables1 = (items: Record<string, number>) => (INGREDIENTS as string[]).filter(i => items[i] > 0);
export const resultOf = (ing: string[], way: Method) => { const r = resolveDish(ing as ItemId[], way.id); return r && { dish: r.dish as string, named: r.named, food: cookNutrition(ing as ItemId[], way) }; };

/** 村。中心と名前。seen：最後に村の仕事を進めた時刻 [ms] */
export interface Village { name: string; lat: number; lon: number; founded: number; seen: number }
export class Camp {
  /** 連れて歩いている動物 */ led: Kept[]; village: Village | null; body: BodyState; fires: Fire[]; houses: House[]; clock: Clock; private since = 0;
  constructor(private store: Pick<WorldStore, 'change' | 'discover' | 'camp'>, private rnd: () => number = Math.random) { const c = store.camp, known = (l: Kept[] | undefined) => (l ?? []).filter(k => spOf(k)).map(k => ({ ...k })); this.led = known(c.led); this.village = c.village ? { ...c.village } : null; this.body = { ...freshBody(), ...c.body }; this.fires = c.fires.map(f => ({ ...f })); this.houses = c.houses.map(h => { const o = { ...h }; if (o.crop && !CROPS[o.crop.kind]) delete o.crop; if (o.herd) o.herd = known(o.herd); if (o.caught && !spOf({ sp: o.caught })) delete o.caught; return o; }); this.clock = { ...(c.clock ?? { min: -1, skew: 0 }) }; }
  /** はじめて遊ぶときは、降りた所の朝9時から */
  begin(lon: number) { if (this.clock.min < 0) this.clock.min = ((9 - lon / 15 + 24) % 24) * 60; }
  /** 植物などが使う、今の時刻 [ms] */
  now() { return this.at ?? this.real(); }
  /** 留守の計算の中でも変わらない、今の時刻 */ real() { return this.clock.hold ?? world.now() + this.clock.skew; }
  pause() { this.clock.hold ??= this.real(); }
  resume() { const t = this.clock.hold; if (t === undefined) return; delete this.clock.hold; this.clock.skew = t - world.now(); }
  /** 持ち物 */ bag(): Record<string, number> { return (this.store as { bag?: Record<string, number> }).bag ?? {}; }
  /** 実時間とは別に、min 分だけ先へ進める（早送り） */
  run(min: number, act: Activity, env: Around, calm: boolean, rain: (f: Fire) => boolean = () => false): Fire[] { this.clock.skew += min * 1000; return this.pass(min, act, env, calm, rain); }
  /** 留守の計算の間だけ使う、計算の中の時刻 */ at: number | null = null;
  /** 体と火を dt 秒進める。消えた火を返す（fuel が残っていれば、雨で消えた）。rain：その火に雨が当たっているか */
  tick(dt: number, act: Activity, env: Around, calm: boolean, rain: (f: Fire) => boolean = () => false): Fire[] {
    const min = act === 'sleep' ? dt * SLEEP_RATE : dt; this.clock.skew += (min - dt) * 1000; const out = this.pass(min, act, env, calm, rain);
    this.since += dt; if (this.since > 15 || out.length) void this.save().catch(e => console.error(e)); return out;
  }
  private pass(min: number, act: Activity, env: Around, calm: boolean, rain: (f: Fire) => boolean): Fire[] {
    for (let l = min; l > 0; l -= 1) tickBody(this.body, Math.min(1, l), act, env, calm); this.clock.min += min;
    const out: Fire[] = []; for (const f of this.fires) if (f.lit) { const wet = rain(f); f.fuel = Math.max(0, f.fuel - min * (wet ? FIRE_WET : 1)); if (!f.fuel || (wet && this.rnd() < DOUSE * min)) { f.lit = false; out.push(f); } }
    return out;
  }
  save() { this.since = 0; return this.op(() => true, () => {}); }
  /** 持ち物・体・火を、1回の書き込みで変える。書けたときだけ、今の体と火にも反映する */
  async op(items: (h: { items: Record<string, number>; wear: Record<string, number>; held: string | null; dish: Record<string, Nutrition> }) => boolean | { id: string; stock: Record<string, number>; felled?: true }[], live: (b: BodyState, f: Fire[], p: House[], l: Kept[]) => void): Promise<boolean> {
    const ok = await this.store.change(h => { const t = items(h); if (!t) return false; const b = { ...this.body }, f = this.fires.map(x => ({ ...x })); const p = this.houses.map(x => ({ ...x })); const l = this.led.map(x => ({ ...x })); live(b, f, p, l); h.body = b; h.led = l; h.fires = f; h.houses = p; if (this.clock.min >= 0) h.clock = { ...this.clock, at: Math.round(world.now()) }; if (this.village) h.village = { ...this.village }; return Array.isArray(t) ? t : []; }, this.now());
    if (ok) live(this.body, this.fires, this.houses, this.led); return ok;
  }
  /** 村をつくる（移す）。名前だけ変えることもできる */
  async found(name: string, at: GeoPos | null) { const old = this.village, n = [...name.replace(/[\u0000-\u001f<>]/g, '').trim()].slice(0, 16).join(''); if (!n || (!old && !at)) return false; this.village = at ? { name: n, lat: at.lat, lon: at.lon, founded: this.now(), seen: this.now() } : { ...old!, name: n }; try { return await this.save(); } catch (e) { this.village = old; throw e; } }
  /** 村の仕事を、今まで進めたことにする。後戻りはしない */
  watch() { if (this.village) this.village.seen = Math.max(this.village.seen, this.now()); return this.save(); }
  foodOf(id: string): (Nutrition & { rawRisk?: number }) | undefined { return this.store.camp.dish[id] ?? ITEMS[id]?.food; }
  build(at: GeoPos) {
    const id = Math.max(0, ...this.fires.map(f => f.id)) + 1; if (this.fires.length >= MAX_FIRES) return Promise.resolve(false);
    return this.op(h => { if (missing(h.items, FIRE_RECIPE).length) return false; for (const [i, n] of Object.entries(FIRE_RECIPE.need)) h.items[i] -= n!; return true; }, (_, f) => { f.push({ id, lat: at.lat, lon: at.lon, lit: false, fuel: 120 }); });
  }
  /** 片づける。石3つが戻る */
  clear(id: number) { return this.op(h => { if (!this.fires.some(f => f.id === id)) return false; h.items.stone = (h.items.stone ?? 0) + 3; return true; }, (_, f) => { const i = f.findIndex(x => x.id === id); if (i >= 0) f.splice(i, 1); }); }
  /** 寝床・小屋を建てる */
  raise(kind: HouseKind, at: GeoPos, rot: number, more: Partial<House> = {}) {
    const now = this.now(), id = Math.max(0, ...this.houses.map(f => f.id)) + 1, need = HOUSES[kind].recipe; if (this.houses.length >= MAX_HOUSES) return Promise.resolve(false);
    return this.op(h => { if (missing(h.items, need).length) return false; for (const [i, n] of Object.entries(need.need)) h.items[i] -= n!; return true; }, (_, __, p) => { p.push({ id, kind, lat: at.lat, lon: at.lon, rot, ...(kind === 'storage' && { items: {} }), ...(kind === 'cabin' && { stage: 1 }), ...(kind === 'furnace' && { stage: 0 }), ...(kind === 'pen' && { items: {}, herd: [] }), ...(kind === 'mill' && { items: {} }), ...((kind === 'pen' || kind === 'trap' || kind === 'mill') && { tick: now }), ...more }); });
  }
  private one(id: number, kind: HouseKind) { return this.houses.find(p => p.id === id && p.kind === kind); }
  /** 機械小屋に機械を置く。前の機械の材料と、入れてあった物はもどる */
  setMachine(id: number, m: Mach) { return this.edit(id, h => { const o = this.one(id, 'mill'); if (!o || o.mach === m) return false; const back = o.kara ? bill(o.kara) : isMach(o.mach) ? MACHINES[o.mach].need : {}; for (const [i, n] of [...Object.entries(back), ...Object.entries(o.items ?? {})]) h.items[i] = (h.items[i] ?? 0) + n; if (Object.entries(MACHINES[m].need).some(([i, n]) => !(h.items[i] >= n))) return false; for (const [i, n] of Object.entries(MACHINES[m].need)) h.items[i] -= n; return true; }, o => { o.mach = m; delete o.kara; o.items = {}; o.part = 0; o.tick = this.now(); }); }
  // ---------- 設計した建物 ----------
  /** 建物と設備の材料の合計 */ static bill(p: Plan) { const o = { ...shell(p).need }; for (const [i, n] of Object.entries(gear(p, k => HOUSES[k].recipe.need as Record<string, number>))) o[i] = (o[i] ?? 0) + n; return o; }
  /** まだ運びこまれていない材料 */ owed(h: House): [string, number][] { return h.plan && !done(h) ? Object.entries(Camp.bill(h.plan)).map(([i, n]) => [i, n - (h.items?.[i] ?? 0)] as [string, number]).filter(x => x[1] > 0) : []; }
  /** 今ある材料で、どの段まで建てられるか */ upTo(h: House): number { if (!h.plan) return 0; const all = Camp.bill(h.plan), n = Object.values(all).reduce((a, k) => a + k, 0), have = Object.entries(all).reduce((a, [i, k]) => a + Math.min(k, h.items?.[i] ?? 0), 0), s = stepsOf(h.plan); return have >= n ? s : Math.min(s - 1, Math.floor(s * have / n)); }
  children(id: number) { return this.houses.filter(h => h.hall === id); }
  /** 縄を張って、場所を決める。材料は、あとから運びこむ */
  async plot(plan: Plan, use: Use, at: GeoPos, rot: number, name = ''): Promise<number> { const id = Math.max(0, ...this.houses.map(f => f.id)) + 1; if (!validPlan(plan) || flaw(plan) || this.houses.length + 1 + plan.set.length > MAX_HOUSES) return 0; return await this.op(() => true, (_, __, p) => { p.push({ id, kind: 'hall', lat: at.lat, lon: at.lon, rot, plan: structuredClone(plan), use, stage: 0, items: {}, ...(name && { name }) }); }) ? id : 0; }
  /** 手もとの材料を運びこむ。入れた数を返す */
  async supply(id: number): Promise<number> { let n = 0, put: Record<string, number> = {}; const ok = await this.edit(id, h => { const o = this.one(id, 'hall'); n = 0; put = {}; if (!o) return false; for (const [i, k] of this.owed(o)) { const m = Math.min(k, h.items[i] ?? 0); if (m > 0) { h.items[i] -= m; put[i] = m; n += m; } } return n > 0; }, o => { const l = { ...o.items }; for (const [i, k] of Object.entries(put)) l[i] = (l[i] ?? 0) + k; o.items = l; }); return ok ? n : 0; }
  /** 1段建てる。最後の段で、中の設備ができる */
  erect(id: number) { return this.op(() => { const o = this.one(id, 'hall'); return !!o?.plan && (o.stage ?? 0) < this.upTo(o); }, (_, __, l) => this.rise(l, id)); }
  /** 建物の1段。仲間が建てるときも、ここを通る */
  rise(l: House[], id: number) { const o = l.find(x => x.id === id); if (!o?.plan) return; o.stage = (o.stage ?? 0) + 1; if (!done(o)) return; o.items = {}; for (const f of o.plan.set) this.fit(l, o, f); }
  private fit(l: House[], o: House, f: Fix) { const F = frameOf(o), [x, z] = cellAt(o.plan!, f[1], f[2], FIXES[f[0]].size), g = toGeo(unit(comb([F.d, 1], [F.x, x / this.R], [F.z, z / this.R]))), id = Math.max(0, ...l.map(h => h.id)) + 1, kind = f[0]; l.push({ id, kind, lat: g.lat, lon: g.lon, rot: ((o.rot - f[3] * 90) % 360 + 360) % 360, hall: o.id, ...((kind === 'storage' || kind === 'mill') && { items: {} }), ...(kind === 'furnace' && { stage: 0 }), ...(kind === 'mill' && { tick: this.now() }), ...(({ mach, kara, cogs, fine }) => ({ ...(mach && { mach }), ...(kara && { kara: structuredClone(kara) }), ...(cogs && { cogs }), ...(fine && { fine }) }))(rigOf(o.plan!, f) ?? { x: 0, z: 0 } as Rig) }); }
  /** 建っている建物を、機械の中身ごと、設計にする */
  blueprint(o: House): Plan { const p = structuredClone(o.plan!), kids = this.children(o.id), run = p.set.filter(f => f[0] === 'mill').map(f => { const h = kids.find(k => this.keeps(o, f, k)); return { x: f[1], z: f[2], ...(h?.mach && { mach: h.mach }), ...(h?.kara && { kara: structuredClone(h.kara) }), ...(h?.cogs && { cogs: h.cogs }), ...(h?.fine && { fine: h.fine }) }; }).filter(r => r.mach || (r as Rig).kara); if (run.length) p.run = run; else delete p.run; return p; }
  /** 地球の半径 [m]。遊びの画面が決める */ R = 6371000;
  /** その畑の土のよさ 0.75〜1.15。遊びの画面が決める（field.ts） */ soil: (o: House) => number = () => 1;
  setUse(id: number, use: Use, name?: string) { return this.edit(id, () => !!this.one(id, 'hall') && isUse(use), o => { o.use = use; if (name !== undefined) { const n = [...name.replace(/[\u0000-\u001f<>&"'`]/g, '').trim()].slice(0, 16).join(''); if (n) o.name = n; else delete o.name; } }); }
  /** 設備1つが、そのまま残るか */ private keeps(o: House, f: Fix, h: House) { const F = frameOf(o), d = frameOf(h).d, [x, z] = cellAt(o.plan!, f[1], f[2], FIXES[f[0]].size), q = comb([d, 1], [F.d, -1]); return h.kind === f[0] && Math.hypot((q[0] * F.x[0] + q[1] * F.x[1] + q[2] * F.x[2]) * this.R - x, (q[0] * F.z[0] + q[1] * F.z[1] + q[2] * F.z[2]) * this.R - z) < 0.3; }
  /** できた建物の設計を変えるときの、増える材料と、外す設備 */
  change(o: House, plan: Plan): { need: [string, number][]; gone: House[]; fresh: Fix[] } { const now = { ...o, plan }, kids = this.children(o.id), gone = kids.filter(h => !plan.set.some(f => this.keeps(now, f, h))), fresh = plan.set.filter(f => !kids.some(h => this.keeps(now, f, h))), a = shell(plan).need, b = shell(o.plan!).need, add = gear({ ...plan, set: fresh }, k => HOUSES[k].recipe.need as Record<string, number>); return { need: [...new Set([...Object.keys(a), ...Object.keys(add)])].map(i => [i, Math.max(0, (a[i] ?? 0) - (b[i] ?? 0)) + (add[i] ?? 0)] as [string, number]).filter(x => x[1] > 0), gone, fresh }; }
  /** 建てかえる。外す設備は、材料の半分と中の物がもどる */
  remodel(id: number, plan: Plan) { const o = this.one(id, 'hall'); if (!o?.plan || !done(o) || !validPlan(plan) || flaw(plan) || plan.w !== o.plan.w || plan.d !== o.plan.d) return Promise.resolve(false); const c = this.change(o, plan); if (c.gone.some(h => h.herd?.length) || this.houses.length + c.fresh.length - c.gone.length > MAX_HOUSES) return Promise.resolve(false); return this.op(h => { for (const g of c.gone) this.refund(h.items, g); if (c.need.some(([i, n]) => !(h.items[i] >= n))) return false; for (const [i, n] of c.need) h.items[i] -= n; return true; }, (_, __, l) => { for (const g of c.gone) { const i = l.findIndex(x => x.id === g.id); if (i >= 0) l.splice(i, 1); } const x = l.find(y => y.id === id); if (!x) return; x.plan = structuredClone(plan); x.stage = stepsOf(plan); for (const f of c.fresh) this.fit(l, x, f); }); }
  /** 自分で組み立てた機械を、小屋に入れる。前の機械と歯車は手もとにもどり、足りない部品だけ使う */
  setKara(id: number, k: Kara) { const mach = solve(k, 1e6, 10).mach; return this.edit(id, h => { const o = this.one(id, 'mill'); if (!o || !validKara(k) || !k.parts.length) return false; const back = { ...(o.kara ? bill(o.kara) : isMach(o.mach) ? MACHINES[o.mach].need : {}) } as Record<string, number>; if (o.cogs) back.gear = (back.gear ?? 0) + o.cogs * 2; if (o.fine) back.metal_gear = (back.metal_gear ?? 0) + o.fine * 2; if (o.mach !== mach) for (const [i, n] of Object.entries(o.items ?? {})) back[i] = (back[i] ?? 0) + n; for (const [i, n] of Object.entries(back)) h.items[i] = (h.items[i] ?? 0) + n; const need = Object.entries(bill(k)); if (need.some(([i, n]) => !(h.items[i] >= n))) return false; for (const [i, n] of need) h.items[i] -= n; return true; }, o => { if (o.mach !== mach) { o.items = {}; o.part = 0; } o.kara = structuredClone(k); if (mach) o.mach = mach; else delete o.mach; delete o.cogs; delete o.fine; o.tick = this.now(); }); }
  /** 歯車を1組足す・外す。1組に2つ使う */
  setCogs(id: number, kind: 'gear' | 'metal_gear', by: 1 | -1) { const k = kind === 'gear' ? 'cogs' : 'fine'; return this.edit(id, h => { const o = this.one(id, 'mill'); if (!o || (by > 0 ? cogsOf(o) >= MAX_COGS || !(h.items[kind] >= 2) : !o[k])) return false; h.items[kind] = (h.items[kind] ?? 0) - by * 2; return true; }, o => { o[k] = (o[k] ?? 0) + by; if (!o[k]) delete o[k]; }); }
  /** 機械に物を入れる（n が正）・全部取り出す（負）。動いた数を返す */
  async hopper(id: number, item: string, n: number): Promise<number> { let m = 0; const ok = await this.edit(id, h => { const o = this.one(id, 'mill'); if (!o || !isMach(o.mach)) return false; const have = (n > 0 ? h.items[item] : o.items?.[item]) ?? 0; m = Math.min(Math.abs(n), have, n > 0 ? HOPPER - (o.items?.[item] ?? 0) : Infinity); if (m <= 0 || (n > 0 && !FEED[o.mach].includes(item))) return false; h.items[item] = (h.items[item] ?? 0) + (n > 0 ? -m : m); return true; }, o => { const l = { ...o.items }; l[item] = (l[item] ?? 0) + (n > 0 ? m : -m); if (!l[item]) delete l[item]; o.items = l; }); return ok ? m : 0; }
  /** 1つの建物を変える */
  private edit(id: number, items: Parameters<Camp['op']>[0], f: (o: House) => void) { return this.op(items, (_, __, p) => { const o = p.find(x => x.id === id); if (o) f(o); }); }
  /** 物置：n が正ならしまう、負なら出す。動いた数を返す */
  async stow(id: number, item: string, n: number): Promise<number> {
    let m = 0; const ok = await this.edit(id, h => { const o = this.one(id, 'storage'), have = (n > 0 ? h.items[item] : o?.items?.[item]) ?? 0; m = Math.min(Math.abs(n), have); if (!o || !m || !ITEMS[item]) return false; h.items[item] = (h.items[item] ?? 0) + (n > 0 ? -m : m); return true; }, o => { const l = { ...o.items }; l[item] = (l[item] ?? 0) + (n > 0 ? m : -m); if (!l[item]) delete l[item]; o.items = l; }); return ok ? m : 0;
  }
  /** 家を1つ進める：丸太を1本積む。24本積んだら、屋根をふく */
  stack(id: number) { return this.edit(id, h => { const o = this.one(id, 'cabin'), s = o?.stage ?? 0; if (!o || s >= CABIN_STAGES) return false; const need = s < CABIN_LOGS ? { log: 1 } : ROOF; if (Object.entries(need).some(([i, n]) => (h.items[i] ?? 0) < n!)) return false; for (const [i, n] of Object.entries(need)) h.items[i] -= n!; return true; }, o => { o.stage = (o.stage ?? 0) + 1; }); }
  /** 畑に植える。suit：その土地の気候で育つか 0〜1 */
  plant(id: number, kind: string, suit: number) { const c = CROPS[kind], now = this.now(); return this.edit(id, h => { const o = this.one(id, 'farm'); if (!o || o.crop || !c || suit <= 0 || (h.items[c.seed] ?? 0) < c.seedN) return false; h.items[c.seed] -= c.seedN; return true; }, o => { o.crop = { kind, growth: 0, moist: 0.6, at: now }; }); }
  /** 水をやる。入れ物は手もとに残る */
  water(id: number) { return this.edit(id, h => { if (!this.one(id, 'farm')?.crop || !(h.items.water_bark > 0)) return false; h.items.water_bark--; h.items.bark_container = (h.items.bark_container ?? 0) + 1; return true; }, o => { if (o.crop) o.crop = { ...o.crop, moist: poured(o.crop.kind, o.crop.moist) }; }); }
  /** 収穫する。取れた数を返す */
  async harvest(id: number): Promise<{ item: string; n: number } | null> { let got: { item: string; n: number } | null = null; const ok = await this.edit(id, h => { const c = this.one(id, 'farm')?.crop; if (!c || c.growth < 1) return false; const q = CROPS[c.kind]; const dig = digger(h.items), n = harvestOf(c.kind, { soil: this.soil(this.one(id, 'farm')!), well: c.well }) + (dig ? digBonus(dig) : 0); if (dig) use(h as Parameters<typeof use>[0], dig); got = { item: q.seed, n }; h.items[q.seed] = (h.items[q.seed] ?? 0) + n; return true; }, o => { delete o.crop; }); return ok ? got : null; }
  /** 畑を今の時刻まで育てる。land：その土地の年の平均気温と、作物ごとの育ちやすさ。rain：その時刻 [分] に雨が降っていたか */
  grow(land: (o: House, kind: string) => { tempC: number; suit: number }, rain: (o: House, min: number, tempC: number) => boolean = () => false) {
    const now = this.now(); for (const o of this.houses) { const c = o.crop; if (!c) continue; let min = Math.max(0, now - c.at) / 1000; if (min < 1) { if (now < c.at) c.at = now; continue; } const n = { ...c, at: now }; if (n.growth < 1) { const l = land(o, c.kind); for (min = Math.min(min, 200 * DAY_MIN); min > 0 && n.growth < 1; min -= 30) growIn(n, Math.min(30, min), l.tempC, rain(o, now / 1000 - min, l.tempC), l.suit, o.wet ?? 0); } o.crop = n; }
  }
  // ---------- 動物の飼育 ----------
  private pen(id: number) { return this.houses.find(h => h.id === id && isPen(h)); }
  /** 閉じた柵の中を、動物を飼う所にする。id：覚えておく柵 */
  usePen(id: number, pen: { lat: number; lon: number; room: number }) { return this.op(() => this.houses.some(h => h.id === id && h.kind === 'fence'), (_, __, p) => { const o = p.find(x => x.id === id); if (o) { o.pen = { ...pen }; o.herd ??= []; o.items ??= {}; o.tick ??= this.now(); } }); }
  private newId = () => Math.max(0, ...this.led.map(k => k.id), ...this.houses.flatMap(h => (h.herd ?? []).map(k => k.id))) + 1;
  /** 捕まえて連れて歩く。ひもを1本使う */
  capture(sp: string) { let id = 0; return this.op(h => { if (this.led.length >= MAX_LED || !(h.items.cord > 0)) return false; h.items.cord--; id = this.newId(); return true; }, (_, __, ___, l) => { l.push({ id, sp, tame: spOf({ sp }).tame, hunger: 0, gen: 1 }); }); }
  /** わなの動物を連れて歩く。わなはそのまま残る */
  fromTrap(trap: number) { let id = 0, sp = ''; return this.op(() => { sp = this.one(trap, 'trap')?.caught ?? ''; if (!sp || this.led.length >= MAX_LED) return false; id = this.newId(); return true; }, (_, __, p, l) => { const o = p.find(x => x.id === trap); if (o) { delete o.caught; o.tick = this.now(); } l.push({ id, sp, tame: spOf({ sp }).tame, hunger: 0, gen: 1 }); }); }
  /** 連れている動物を、入るだけ囲いに入れる。入れた数を返す */
  async intoPen(pen: number) { let n = 0; const ok = await this.op(() => { const o = this.pen(pen); n = o ? Math.min(this.led.length, roomOf(o) - (o.herd?.length ?? 0)) : 0; return n > 0; }, (_, __, p, l) => { const o = p.find(x => x.id === pen); if (o) { if (!o.herd?.length) o.tick = this.now(); o.herd = [...(o.herd ?? []), ...l.splice(0, n)]; } }); return ok ? n : 0; }
  /** 囲いから出して、連れて歩く */
  outOfPen(pen: number, id: number) { return this.op(() => this.led.length < MAX_LED && !!this.pen(pen)?.herd?.some(k => k.id === id), (_, __, p, l) => { const o = p.find(x => x.id === pen), k = o?.herd?.find(x => x.id === id); if (o && k) { o.herd = o.herd!.filter(x => x !== k); l.push({ ...k }); } }); }
  /** 連れている動物を野に放す */
  letGo(id: number) { return this.op(() => this.led.some(k => k.id === id), (_, __, ___, l) => { const i = l.findIndex(k => k.id === id); if (i >= 0) l.splice(i, 1); }); }
  /** えさを入れる。入れた数を返す */
  async fodder(pen: number, item: string, n = 10) { let m = 0; const ok = await this.edit(pen, h => { const o = this.pen(pen); m = Math.min(n, h.items[item] ?? 0); if (!o || !m || !fodderOf(o).includes(item)) return false; h.items[item] -= m; return true; }, o => { o.items = { ...o.items, [item]: (o.items?.[item] ?? 0) + m }; }); return ok ? m : 0; }
  /** 卵を集める */
  async eggs(pen: number) { let n = 0; const ok = await this.edit(pen, h => { n = this.pen(pen)?.items?.egg ?? 0; if (!n) return false; h.items.egg = (h.items.egg ?? 0) + n; return true; }, o => { const { egg: _, ...l } = o.items ?? {}; o.items = l; }); return ok ? n : 0; }
  /** 囲いの動物を解体する。石の刃がいる */
  async slaughter(pen: number, id: number): Promise<{ items: [string, number][]; broke: string | null } | null> {
    let items: [string, number][] = [], broke: string | null = null; const ok = await this.edit(pen, h => { const k = this.pen(pen)?.herd?.find(x => x.id === id), blade = bladeIn(h.items); if (!k || !blade) return false; items = Object.entries(spOf(k).yields).filter(([, n]) => n! > 0) as [string, number][]; for (const [i, n] of items) h.items[i] = (h.items[i] ?? 0) + n; broke = use(h as Parameters<typeof use>[0], blade, 2) ? blade : null; return true; }, o => { o.herd = (o.herd ?? []).filter(k => k.id !== id); }); return ok ? { items, broke } : null;
  }
  /** 囲いとわなを、今の時刻まで進める。wild：わなのまわりの野生の動物 */
  keepAll(wild: (h: House) => Wild[], calm = false): { pen: { h: House; news: PenNews[] }[]; trap: { h: House; w: Wild }[] } {
    const now = this.now(), pen: { h: House; news: PenNews[] }[] = [], trap: { h: House; w: Wild }[] = []; for (const h of this.houses) { if (isPen(h)) { const news = keepPen(h, now, this.rnd, this.newId, calm); if (news.length) pen.push({ h, news }); } else if (h.kind === 'trap') { const w = setTrap(h, now, () => wild(h), this.rnd); if (w) trap.push({ h, w }); } } if (pen.length || trap.length) void this.save().catch(e => console.error(e)); return { pen, trap };
  }
  /** 片づける。材料の半分と、物置の中身が戻る。動物のいる囲いは、片づけられない */
  tearDown(id: number) { const o = this.houses.find(p => p.id === id), kids = this.children(id); return o && !o.herd?.length ? this.op(h => { for (const k of [...kids, o]) this.refund(h.items, k); return true; }, (_, __, p) => { for (const k of [...kids, o]) { const i = p.findIndex(x => x.id === k.id); if (i >= 0) p.splice(i, 1); } const up = o.hall && p.find(x => x.id === o.hall); if (up && up.plan) up.plan = { ...up.plan, set: up.plan.set.filter(f => !this.keeps(up, f, o)) }; }) : Promise.resolve(false); }
  /** 片づけたときに、もどる物：機械と中の物は全部、建物は材料の半分 */
  private refund(items: Record<string, number>, o: House) { const add = (i: string, n: number) => { if (n > 0) items[i] = (items[i] ?? 0) + n; }; for (const [i, n] of Object.entries(o.kara ? bill(o.kara) : isMach(o.mach) ? MACHINES[o.mach].need : {})) add(i, n); add('gear', (o.cogs ?? 0) * 2); add('metal_gear', (o.fine ?? 0) * 2); for (const [i, n] of Object.entries(o.items ?? {})) add(i, n); const need = o.kind === 'cabin' ? { log: Math.min(CABIN_LOGS, o.stage ?? 0) } : o.kind === 'hall' ? o.plan && done(o) ? shell(o.plan).need : {} : HOUSES[o.kind].recipe.need; for (const [i, n] of Object.entries(need)) add(i, Math.floor(n! / 2)); }
  /** 火をおこす。55%（雨の中では 12%）でつく。燃えつきた炉は、枯れ草が1ついる */
  async ignite(id: number, wet = false): Promise<'lit' | 'smoke' | 'no_drill' | 'no_grass'> {
    let why: 'no_drill' | 'no_grass' = 'no_drill'; const luck = this.rnd() < (wet ? IGNITE_WET : 0.55), spent = !(this.fires.find(f => f.id === id)?.fuel);
    const ok = await this.op(h => { if (!(h.items.hand_drill > 0)) return false; if (spent) { if (!(h.items.dry_grass > 0)) { why = 'no_grass'; return false; } h.items.dry_grass--; } use(h as Parameters<typeof use>[0], 'hand_drill'); return true; }, (_, f) => { const x = f.find(q => q.id === id); if (x) { if (spent) x.fuel = 30; x.lit = luck; } });
    return ok ? luck ? 'lit' : 'smoke' : why;
  }
  /** くべる物：枯れ枝。無いときや、火が小さいときは、短い丸太 */
  fuelOf(id: number, items: Record<string, number>): string | null { const small = (this.fires.find(f => f.id === id)?.fuel ?? 0) <= MAX_FUEL - FUEL.log_short; return items.log_short > 0 && (small || !(items.dry_branch > 0)) ? 'log_short' : items.dry_branch > 0 ? 'dry_branch' : null; }
  feed(id: number) { let i: string | null = null; return this.op(h => { i = this.fuelOf(id, h.items); if (!i) return false; h.items[i]--; return true; }, (_, f) => { const x = f.find(q => q.id === id); if (x) x.fuel += FUEL[i!]; }); }
  /** 料理する。同じ料理を持っていたら、栄養は平均する（方法で変わるため） */
  async cook(ing: string[], way: Method): Promise<{ dish: string; found: boolean } | null> {
    const r = resultOf(ing, way); if (!r) return null;
    const ok = await this.op(h => {
      if (cookProblem(h.items, ing, way)) return false; for (const i of ing) h.items[i]--; if (way.consume) h.items[way.consume]--;
      const have = h.items[r.dish] ?? 0, old = h.dish[r.dish] ?? (have ? ITEMS[r.dish].food : undefined); h.dish[r.dish] = old ? Object.fromEntries((Object.keys(r.food) as (keyof Nutrition)[]).map(k => [k, (old[k] * have + r.food[k]) / (have + 1)])) as unknown as Nutrition : r.food; h.items[r.dish] = have + 1; return true;
    }, () => {});
    return ok ? { dish: r.dish, found: await this.store.discover(ITEMS[r.dish].atlasId, 'made', null) } : null;
  }
  async eat(id: string): Promise<'ok' | 'sick' | null> {
    const f = this.foodOf(id); if (!f) return null; const sick = this.rnd() < (f.rawRisk ?? 0);
    const ok = await this.op(h => { if (!(h.items[id] > 0)) return false; h.items[id]--; if (isWater(id)) h.items.bark_container = (h.items.bark_container ?? 0) + 1; return true; }, b => eatInto(b, f, sick)); return ok ? sick ? 'sick' : 'ok' : null;
  }
  /** 川の水を飲む。生水は 5% でおなかをこわす */
  async drink(): Promise<'ok' | 'sick'> { const sick = this.rnd() < 0.05; await this.op(() => true, b => { b.water = Math.min(MAX_WATER, b.water + 0.5); if (sick) b.sick = Math.max(b.sick, 180); }); return sick ? 'sick' : 'ok'; }
  /** くんだ水を、まとめてわかす。わかした数を返す */
  async boil(): Promise<number> { let n = 0; const ok = await this.op(h => { n = h.items.water_bark ?? 0; if (!n || !this.fires.some(f => f.lit)) return false; delete h.items.water_bark; h.items.boiled_water = (h.items.boiled_water ?? 0) + n; return true; }, () => {}); return ok ? n : 0; }
  fill() { return this.op(h => { if (!(h.items.bark_container > 0)) return false; h.items.bark_container--; h.items.water_bark = (h.items.water_bark ?? 0) + 1; return true; }, () => {}); }
  /** 気を失ったあと */
  recover() { const b = this.body; b.hp = 100; b.kcal = Math.max(b.kcal, 800); b.water = Math.max(b.water, 1.5); b.sick = 0; b.temp = 37; b.fatigue = Math.min(b.fatigue, 40); return this.save(); }
}
