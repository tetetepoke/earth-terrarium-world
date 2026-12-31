// 道具づくり：作り方・要る物・使える回数は、今までの冒険のデータのまま（画面を使わない）
import { ITEMS, RECIPES, type ItemId, type Recipe } from '@et/game/data';
import { Inventory } from '@et/game/inventory';
import type { Hands, WorldStore } from '../world/store';
import type { Camp } from './camp';
import { DIG_RECIPES } from './dig-tools';
import { FISH_RECIPES } from './fish';
import { axeIn, bladeIn, harvestOf, inventedIn, isInvented, sawIn } from './invent';
import { anvilIn, hammerIn } from './forge-tools';
import { PART_RECIPES, PART_WAY, SAW, isBuilt } from './parts';
import { SMELT_RECIPES } from './metals';
import { WEAPON_RECIPES } from './weapons';

/** 作れる物（道具と服）。置く物は camp.ts */
export const TOOLS_TO_MAKE: Recipe[] = RECIPES.filter(r => !r.place);
/** ひもの、ほかの作り方。イラクサは生えない土地が多いので、どこにでもある材料でも作れるようにする（樹皮の内側の繊維や草をよる、昔からある作り方） */
export const CORD_WAYS: Recipe[] = [RECIPES.find(r => r.id === 'cord')!,
  { id: 'cord_bark', out: 'cord', n: 1, need: { bark: 1 }, tools: ['flake'], minutes: 12, note: '樹皮の内側の繊維をはがして、よる' },
  { id: 'cord_grass', out: 'cord', n: 1, need: { dry_grass: 4 }, minutes: 12, note: '枯れ草を束ねて、かたくよる' }];
TOOLS_TO_MAKE.splice(TOOLS_TO_MAKE.indexOf(CORD_WAYS[0]) + 1, 0, ...CORD_WAYS.slice(1));
/** 繊維の、ほかの取り方。イラクサの無い土地でも、繊維の衣を作れるようにする */
TOOLS_TO_MAKE.splice(TOOLS_TO_MAKE.indexOf(CORD_WAYS[0]), 0, { id: 'fiber_bark', out: 'fiber', n: 3, need: { bark: 1 }, tools: ['flake'], minutes: 10, note: '樹皮の内側をはがして、細くさく' });
TOOLS_TO_MAKE.push(...DIG_RECIPES, ...SMELT_RECIPES, ...WEAPON_RECIPES, ...FISH_RECIPES, ...PART_RECIPES);
const WAY: Record<string, string> = { cord: '繊維から', cord_bark: '樹皮から', cord_grass: '枯れ草から', fiber_bark: '樹皮から', ...PART_WAY };
/** 作る一覧での名前 */
export const recipeName = (r: Recipe) => ITEMS[r.out as ItemId].name + (WAY[r.id] ? `（${WAY[r.id]}）` : '');
const HOW: Record<string, string> = { cord: '繊維・樹皮・枯れ草のどれかで作る', flake: '青い石を、石で割って作る', fiber: 'イラクサ（細長い草）から取るか、樹皮から作る', hide: '動物を倒して、石の刃で解体する', bone: '動物を倒して、石の刃で解体する', [SAW]: '「自由に発明する」で、先の形を「のこぎり」にして作る' };
/** 足りない材料のうち、はじめの1つの手に入れ方。足りていれば空 */
export function howToGet(items: Record<string, number>, r: Pick<Recipe, 'need' | 'tools'>): string {
  const i = [...Object.entries(r.need), ...(r.tools ?? []).map(t => [t, 1] as const)].find(([k, n]) => (items[k] ?? 0) < n!)?.[0], s = i && (HOW[i] ?? ITEMS[i].source ?? (isInvented(i) ? '「自由に発明する」で作る' : null) ?? (TOOLS_TO_MAKE.some(q => q.out === i) ? '「道具と服」で作る' : '')); return s ? `${ITEMS[i!].name}：${s}` : '';
}
/** 身につける所。頭・体・脚・足・左手 */
export const SLOTS_WORN = ['head', 'body', 'legs', 'feet', 'lhand'] as const;
export const wearSlot = (id: string) => ITEMS[id]?.wear?.slot as string | undefined;
type Gear = Record<string, string>;
const sum = (gear: Gear, k: 'insulation' | 'defense') => Object.values(gear).reduce((a, i) => a + (ITEMS[i]?.wear?.[k] ?? 0), 0);
/** 服の暖かさ 0〜0.9 と、けがを減らす割合 0〜0.6 */
export const warmth = (gear: Gear) => Math.min(0.9, sum(gear, 'insulation')), guard = (gear: Gear) => Math.min(0.6, sum(gear, 'defense') * 0.06);
/** 掘る道具。持っていれば、根や畑の作物が多く取れる */
export const DIG: Record<string, number> = { stone_shovel: 2, dig_stick: 1 };
export const digBonus = (id: string) => DIG[id] ?? harvestOf(id);
export const digger = (items: Record<string, number>) => [...Object.keys(DIG).filter(i => items[i] > 0), ...inventedIn(items).filter(i => harvestOf(i))].sort((a, b) => digBonus(b) - digBonus(a))[0] ?? null;
export const holdable = (id: string) => ['weapon', 'tool'].includes(ITEMS[id]?.category) && !isBuilt(id);
const inv = (items: Record<string, number>) => { const v = new Inventory(); for (const [k, n] of Object.entries(items)) if (n > 0) v.items.set(k, n); return v; };
/** 道具の役目：決まった道具の代わりに、発明した道具も使える */
export const TOOL_ROLES: Record<string, (have: Record<string, number>) => string | null> = { stone_axe: axeIn, flake: bladeIn, hammer: h => hammerIn(h)?.id ?? null, stone_anvil: anvilIn, [SAW]: sawIn };
/** 持っている道具に読みかえた作り方 */
export const suited = (items: Record<string, number>, r: Recipe): Recipe => r.tools?.some(t => TOOL_ROLES[t] && !(items[t] > 0)) ? { ...r, tools: r.tools.map(t => items[t] > 0 ? t : (TOOL_ROLES[t]?.(items) ?? t) as ItemId) } : r;
export const missing = (items: Record<string, number>, r: Recipe) => inv(items).missing(suited(items, r));
/** のこりの使える割合（0〜1）。傷まない物は null */
export const left = (wear: Record<string, number>, id: string) => { const m = ITEMS[id]?.durability; return m ? 1 - (wear[id] ?? 0) / m : null; };
/** 道具を使う。使い切って壊れたら true */
export function use(h: Hands, id: string, times = 1): boolean {
  const max = ITEMS[id]?.durability; if (!max || !(h.items[id] > 0)) return false; const w = (h.wear[id] ?? 0) + times;
  if (w < max) { h.wear[id] = w; return false; } h.items[id]--; h.wear[id] = 0; return true;
}
type Bag = Pick<WorldStore, 'change' | 'discover'>;
/** 1回作る。足りなければ何もしない */
function make(h: Pick<Hands, 'items' | 'gear' | 'held'>, r0: Recipe): boolean {
  const r = suited(h.items, r0), out = r.out as ItemId, v = inv(h.items); if (!v.craft(r)) return false; for (const k of Object.keys(h.items)) delete h.items[k]; Object.assign(h.items, Object.fromEntries(v.items)); for (const [i, n] of Object.entries((r0 as { back?: Record<string, number> }).back ?? {})) h.items[i] = (h.items[i] ?? 0) + n;
  const slot = wearSlot(out); if (slot && !h.gear[slot]) h.gear[slot] = out; if (holdable(out) && (!h.held || out !== 'flake')) h.held = out; return true; // 作った道具は手に持つ。石の刃は、持っているだけで使える
}
/** 作業台で材料を出せる広さ [m]、作業台のそば [m]、まとめて作る回数 */
export const BENCH_BOX = 20, BENCH_NEAR = 4, MANY = 5;
type Boxes = { id: number; items?: Record<string, number> }[];
/** 手もとと物置を合わせた数 */
export const pooled = (items: Record<string, number>, boxes: Boxes) => { const o = { ...items }; for (const b of boxes) for (const [i, n] of Object.entries(b.items ?? {})) o[i] = (o[i] ?? 0) + n; return o; };
/** 作業台で作る：足りない材料は、物置（boxes）から出す。道具は物置の物を借りる。作れた回数を返す */
export async function craftAtBench(camp: Camp, store: Bag, r0: Recipe, boxes: number[], times = 1): Promise<{ n: number; found: boolean }> {
  let n = 0, rest = new Map<number, Record<string, number>>();
  const ok = await camp.op(h0 => {
    const h = h0 as unknown as Hands; n = 0; rest = new Map(camp.houses.filter(b => boxes.includes(b.id)).map(b => [b.id, { ...b.items }]));
    for (; n < times; n++) {
      const all = pooled(h.items, [...rest].map(([id, items]) => ({ id, items }))), r = suited(all, r0); if (missing(all, r).length) break;
      for (const [i, k] of Object.entries(r.need)) for (const b of rest.values()) { const m = Math.min(b[i] ?? 0, k! - (h.items[i] ?? 0)); if (m > 0) { h.items[i] = (h.items[i] ?? 0) + m; if (!(b[i] -= m)) delete b[i]; } }
      const lend = (r.tools ?? []).filter(i => !((h.items[i] ?? 0) - (r.need[i] ?? 0) > 0)); for (const i of lend) h.items[i] = (h.items[i] ?? 0) + 1; const done = make(h, r); for (const i of lend) h.items[i]--; if (!done) return false;
    }
    return n > 0;
  }, (_, __, p) => { for (const b of p) { const x = rest.get(b.id); if (x) b.items = { ...x }; } });
  return { n: ok ? n : 0, found: ok && !!ITEMS[r0.out as ItemId].atlasId && await store.discover(ITEMS[r0.out as ItemId].atlasId, 'made', null) };
}
export async function craft(store: Bag, r: Recipe): Promise<{ ok: boolean; found: boolean }> {
  const out = r.out as ItemId;
  const ok = await store.change(h => make(h, r) ? [] : false);
  return { ok, found: ok && !!ITEMS[out].atlasId && await store.discover(ITEMS[out].atlasId, 'made', null) };
}
export const hold = (store: Bag, id: string | null) => store.change(h => { if (id && !(h.items[id] > 0)) return false; h.held = id; return []; });
/** 着る。もう着ていたら脱ぐ */
export const wear = (store: Bag, id: string) => store.change(h => { const s = wearSlot(id); if (!s || !(h.items[id] > 0)) return false; if (h.gear[s] === id) delete h.gear[s]; else h.gear[s] = id; return []; });
