// 体（体力・おなか・水分）、焚き火、料理、食べる・飲む（画面を使わない）。
// 消費の速さ・料理・栄養・火のつきやすさは、今までの冒険のデータのまま。体温・疲れ・けがの出血は、服と寝床ができてからつなぐ
import { ITEMS, RECIPES, type ItemId, type Nutrition } from '@et/game/data';
import { DISHES, INGREDIENTS, METHODS, cookNutrition, methodById, resolveDish, type Method } from '@et/game/cooking';
import { KCAL_PER_MIN, MAX_KCAL, MAX_WATER, type Activity } from '@et/game/survival';
import type { WorldStore } from '../world/store';
import type { GeoPos } from '../world/geo';
import { missing, use } from './craft';

export interface BodyState { hp: number; kcal: number; water: number; /** おなかをこわしている残りの秒 */ sick: number; protein: number; fat: number; carb: number; vitC: number }
export interface Fire { id: number; lat: number; lon: number; lit: boolean; /** 燃える残りの秒（遊んでいる間だけ減る） */ fuel: number }
export const freshBody = (): BodyState => ({ hp: 100, kcal: 1800, water: 2.4, sick: 0, protein: 0.7, fat: 0.7, carb: 0.7, vitC: 0.7 });
export const MAX_FIRES = 20, MAX_FUEL = 180, SLOTS = 4;
export const FIRE_RECIPE = RECIPES.find(r => r.id === 'campfire')!;
/** いまの時代（石器）で使える調理方法 */
export const WAYS: Method[] = METHODS.filter(m => m.era === 'stone');
const WATER_PER_SEC = 3 / 3600, NUTR = ['protein', 'fat', 'carb', 'vitC'] as const;
const DAILY = { protein: 60, fat: 60, carb: 300, vitC: 100 };

/** dt 秒（遊びの dt 分）進める。calm：しばらく襲われていない */
export function tickBody(b: BodyState, dt: number, act: Activity, airC: number, calm: boolean) {
  b.kcal = Math.max(0, b.kcal - KCAL_PER_MIN[act] * dt);
  let w = WATER_PER_SEC * (act === 'run' ? 2 : act === 'walk' || act === 'work' ? 1.4 : 1); if (airC > 28) w *= 1 + (airC - 28) * 0.08; if (b.sick > 0) w *= 2.2;
  b.water = Math.max(0, b.water - w * dt); b.sick = Math.max(0, b.sick - dt); for (const k of NUTR) b[k] = Math.max(0, b[k] - dt / (7 * 1440));
  let hurt = 0; if (b.kcal <= 0) hurt += 100 / (4 * 1440); if (b.water <= 0) hurt += 100 / (1.5 * 1440); if (b.sick > 0) hurt += 0.01;
  // 休むと少しずつ治る。食べた栄養がかたよると遅い
  if (calm && b.kcal > 300 && b.water > 0.3 && !b.sick) b.hp = Math.min(100, b.hp + 0.3 * dt * Math.min(1, NUTR.reduce((a, k) => a + b[k], 0) / 3));
  b.hp = Math.max(0, b.hp - hurt * dt);
}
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

export class Camp {
  body: BodyState; fires: Fire[]; private since = 0;
  constructor(private store: Pick<WorldStore, 'change' | 'discover' | 'camp'>, private rnd: () => number = Math.random) { const c = store.camp; this.body = c.body ? { ...c.body } : freshBody(); this.fires = c.fires.map(f => ({ ...f })); }
  /** 体と火を dt 秒進める。燃えつきた火を返す */
  tick(dt: number, act: Activity, airC: number, calm: boolean): Fire[] {
    tickBody(this.body, dt, act, airC, calm); const out: Fire[] = []; for (const f of this.fires) if (f.lit) { f.fuel = Math.max(0, f.fuel - dt); if (!f.fuel) { f.lit = false; out.push(f); } }
    this.since += dt; if (this.since > 15 || out.length) void this.save().catch(e => console.error(e)); return out;
  }
  save() { this.since = 0; return this.op(() => true, () => {}); }
  /** 持ち物・体・火を、1回の書き込みで変える。書けたときだけ、今の体と火にも反映する */
  private async op(items: (h: { items: Record<string, number>; wear: Record<string, number>; held: string | null; dish: Record<string, Nutrition> }) => boolean, live: (b: BodyState, f: Fire[]) => void): Promise<boolean> {
    const ok = await this.store.change(h => { if (!items(h)) return false; const b = { ...this.body }, f = this.fires.map(x => ({ ...x })); live(b, f); h.body = b; h.fires = f; return []; });
    if (ok) live(this.body, this.fires); return ok;
  }
  foodOf(id: string): (Nutrition & { rawRisk?: number }) | undefined { return this.store.camp.dish[id] ?? ITEMS[id]?.food; }
  build(at: GeoPos) {
    const id = Math.max(0, ...this.fires.map(f => f.id)) + 1; if (this.fires.length >= MAX_FIRES) return Promise.resolve(false);
    return this.op(h => { if (missing(h.items, FIRE_RECIPE).length) return false; for (const [i, n] of Object.entries(FIRE_RECIPE.need)) h.items[i] -= n!; return true; }, (_, f) => { f.push({ id, lat: at.lat, lon: at.lon, lit: false, fuel: 120 }); });
  }
  /** 片づける。石3つが戻る */
  clear(id: number) { return this.op(h => { if (!this.fires.some(f => f.id === id)) return false; h.items.stone = (h.items.stone ?? 0) + 3; return true; }, (_, f) => { const i = f.findIndex(x => x.id === id); if (i >= 0) f.splice(i, 1); }); }
  /** 火をおこす。55% でつく。燃えつきた炉は、枯れ草が1ついる */
  async ignite(id: number): Promise<'lit' | 'smoke' | 'no_drill' | 'no_grass'> {
    let why: 'no_drill' | 'no_grass' = 'no_drill'; const luck = this.rnd() < 0.55, spent = !(this.fires.find(f => f.id === id)?.fuel);
    const ok = await this.op(h => { if (!(h.items.hand_drill > 0)) return false; if (spent) { if (!(h.items.dry_grass > 0)) { why = 'no_grass'; return false; } h.items.dry_grass--; } use(h as Parameters<typeof use>[0], 'hand_drill'); return true; }, (_, f) => { const x = f.find(q => q.id === id); if (x) { if (spent) x.fuel = 30; x.lit = luck; } });
    return ok ? luck ? 'lit' : 'smoke' : why;
  }
  feed(id: number) { return this.op(h => { if (!(h.items.dry_branch > 0)) return false; h.items.dry_branch--; return true; }, (_, f) => { const x = f.find(q => q.id === id); if (x) x.fuel += 40; }); }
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
    const ok = await this.op(h => { if (!(h.items[id] > 0)) return false; h.items[id]--; if (id === 'water_bark') h.items.bark_container = (h.items.bark_container ?? 0) + 1; return true; }, b => eatInto(b, f, sick)); return ok ? sick ? 'sick' : 'ok' : null;
  }
  /** 川の水を飲む。生水は 5% でおなかをこわす */
  async drink(): Promise<'ok' | 'sick'> { const sick = this.rnd() < 0.05; await this.op(() => true, b => { b.water = Math.min(MAX_WATER, b.water + 0.5); if (sick) b.sick = Math.max(b.sick, 180); }); return sick ? 'sick' : 'ok'; }
  fill() { return this.op(h => { if (!(h.items.bark_container > 0)) return false; h.items.bark_container--; h.items.water_bark = (h.items.water_bark ?? 0) + 1; return true; }, () => {}); }
  /** 気を失ったあと */
  recover() { const b = this.body; b.hp = 100; b.kcal = Math.max(b.kcal, 800); b.water = Math.max(b.water, 1.5); b.sick = 0; return this.save(); }
}
