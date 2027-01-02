// 【試作・ゲームには入れていない】「困りごと」の大きさから、村が次に作る物を選ぶ。作り方は、ゲームの本物の一覧を使う。docs/SELF_DEVELOPMENT.md
import { HOUSES } from '../src/adventure/camp';
import { TOOLS_TO_MAKE } from '../src/adventure/craft';
import { GOODS } from '../src/adventure/goods';
import { BEATS } from '../src/adventure/smelt';
import { SMELTABLE, burnsFor } from '../src/adventure/planner';

/** 村のようす。時間は、村全体の1日の手間 [人時] */
export interface Village { pop: number; /** 起きている人の時間の合計 */ hands: number; water: number; gather: number; hunt: number; farm: number; cook: number; build: number; haul: number; /** 寒さ 0〜1 */ cold: number; /** 川や湖が近い */ fish: boolean }
export const village = (pop: number, o: { /** 水場まで [m] */ waterM: number; tempC: number; /** 食べ物のうち、畑・狩り・採集の割合 */ farm: number; hunt: number; gather: number; fish?: boolean }): Village => ({ pop, hands: pop * 15, water: pop * 3 / 8 * (o.waterM * 2 / 1.9 + 5) / 60, farm: pop * 1.2 * o.farm, hunt: pop * 3 * o.hunt, gather: pop * 2.5 * o.gather, cook: pop * 0.5, build: pop * 0.5, haul: pop * 0.6, cold: Math.max(0, Math.min(1, (16 - o.tempC) / 20)), fish: !!o.fish });
/** その物があると、1日に何人時 助かるか（住み心地・楽しみも、人時に直して足す）。効き目の数は仮の値 */
type Worth = (v: Village) => number;
const part = (k: 'water' | 'gather' | 'hunt' | 'farm' | 'cook' | 'build' | 'haul', f: number): Worth => v => v[k] * f, warm = (x: number): Worth => v => v.pop * v.cold * x * 2 + v.pop * x * 0.1, joy = (x: number): Worth => v => v.pop * x;
export const WORTH: Record<string, Worth> = {
  flake: part('hunt', 0.2), dig_stick: part('farm', 0.1), stone_shovel: part('farm', 0.2), stone_axe: part('build', 0.4), stone_pick: joy(0.02), bark_container: part('water', 0.3), jar: part('water', 0.35), ware: part('cook', 0.2), hand_drill: part('cook', 0.1),
  spear: part('hunt', 0.15), bow: part('hunt', 0.25), arrow: part('hunt', 0.1), atlatl: part('hunt', 0.1), sling: part('hunt', 0.06), throw_stick: part('hunt', 0.05), club: joy(0.005), bone_dagger: part('hunt', 0.03), bark_shield: joy(0.005), rod_wood: v => v.fish ? v.gather * 0.15 + v.hunt * 0.1 : 0, rod_bone: v => v.fish ? v.gather * 0.1 + v.hunt * 0.15 : 0,
  fur_vest: warm(0.35), fur_hood: warm(0.12), fur_leggings: warm(0.18), fur_boots: warm(0.1), fiber_tunic: warm(0.12), grass_skirt: warm(0.05), cloth_shirt: warm(0.14), cloth_trousers: warm(0.1),
  jerky: v => v.hunt * 0.06, dried_fish: v => v.fish ? v.gather * 0.05 : 0, rope: part('build', 0.08), pulley: part('build', 0.1), wheel: part('haul', 0.25), board: part('build', 0.15), cut_stone: part('build', 0.08), brick: part('build', 0.1), charcoal: part('cook', 0.1), glass: joy(0.01), hammer: part('build', 0.06), copper_bar: part('build', 0.3), bronze_bar: part('farm', 0.3), iron_bar: v => (v.build + v.farm) * 0.3, steel_bar: part('build', 0.15)
};
/** 建物の効き目（作れる物をふやすための建物は、その先の物の点で決まる） */
const PLACE: Record<string, Worth> = { shelter: joy(0.3), storage: part('haul', 0.3), cabin: v => v.pop * (0.05 + v.cold * 0.3), stove: part('cook', 0.3), pen: part('hunt', 0.2) };
/** 材料から順に作る道すじ。作れなければ null。たどった物は、途中で作る物もふくむ */
export function way(target: string, have: Set<string>, built: Set<string>, seen = new Set<string>()): { items: string[]; places: string[] } | null {
  if (have.has(target)) return { items: [], places: [] }; if (seen.has(target) || seen.size > 14) return null; const s2 = new Set(seen).add(target); let best: { items: string[]; places: string[] } | null = null; const cost = (x: { items: string[]; places: string[] }) => x.items.length + x.places.length * 4;
  const join = (parts: string[], place?: string) => { const it = new Set<string>(), pl = new Set<string>(); for (const p of parts) { const w = way(p, have, built, s2); if (!w) return; w.items.forEach(i => it.add(i)); w.places.forEach(i => pl.add(i)); } if (place && !built.has(place)) { const w = site(place, have, built, s2); if (!w) return; w.items.forEach(i => it.add(i)); w.places.forEach(i => pl.add(i)); } it.add(target); const x = { items: [...it], places: [...pl] }; if (!best || cost(x) < cost(best)) best = x; };
  for (const r of TOOLS_TO_MAKE) if (r.out === target) join([...Object.keys(r.need), ...(r.tools ?? [])]); for (const g of GOODS) if (g.out === target) join([...Object.keys(g.need), ...(g.tools ?? [])], g.st); if (SMELTABLE.includes(target)) for (const b of burnsFor(target, { furnace: true, brick: built.has('brick'), wind: false }).slice(0, 3)) join([...Object.keys(b.need), ...b.gear], 'furnace'); for (const b of BEATS) if (b.to === target) join([b.from, ...Object.keys(b.need)], 'furnace');
  return best;
}
export function site(kind: string, have: Set<string>, built: Set<string>, seen = new Set<string>()): { items: string[]; places: string[] } | null { if (built.has(kind)) return { items: [], places: [] }; const r = HOUSES[kind as keyof typeof HOUSES].recipe as { need: Record<string, number>; tools?: string[] }, it = new Set<string>(), pl = new Set<string>(); for (const p of [...Object.keys(r.need), ...(r.tools ?? [])]) { const w = way(p, have, built, seen); if (!w) return null; w.items.forEach(i => it.add(i)); w.places.forEach(i => pl.add(i)); } return { items: [...it], places: [...pl, kind] }; }
interface Goal { id: string; place: boolean; w: { items: string[]; places: string[] }; score: number }
export interface Made { day: number; what: string; why: number }
/** 村を1年進め、作った順を返す。raw：まわりで採れる素材。taste：村の人の好み（物の名前 → 倍率） */
export function grow(v: Village, raw: Iterable<string>, days: number, rnd: () => number, taste: Record<string, number> = {}) {
  const have = new Set(raw), built = new Set<string>(), log: Made[] = [], kinds = new Set<string>(); let left = 0, goal: Goal | null = null;
  for (let day = 1; day <= days; day++) {
    if (!goal) { // 1日に1回だけ考える
      const l: Goal[] = []; for (const [id, f] of Object.entries(WORTH)) { if (have.has(id)) continue; const good = f(v) * (taste[id] ?? 1); if (good <= 0) continue; const w = way(id, have, built); if (w) l.push({ id, place: false, w, score: good / (w.items.length + w.places.length * 4) }); } for (const [id, f] of Object.entries(PLACE)) { if (built.has(id)) continue; const w = site(id, have, built); if (w) l.push({ id, place: true, w, score: f(v) * (taste[id] ?? 1) / (w.items.length + w.places.length * 4) }); }
      const top = l.sort((a, b) => b.score - a.score).slice(0, 3); let r = rnd() * top.reduce((a, x) => a + x.score, 0); goal = top.find(x => (r -= x.score) <= 0) ?? top[0] ?? null; if (!goal) break; left = (goal.w.items.length * 3 + goal.w.places.length * 20) / 0.4; }
    left -= v.hands * 0.4 * 0.25; // 手のあいた人の4割のうち、その日に集まれる分
    if (left <= 0 && goal) { for (const i of goal.w.items) { have.add(i); kinds.add(i); } for (const p of goal.w.places) built.add(p); log.push({ day, what: goal.id, why: goal.score }); goal = null; } }
  return { log, kinds, built };
}
