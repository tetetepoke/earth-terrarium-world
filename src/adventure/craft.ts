// 道具づくり：作り方・要る物・使える回数は、今までの冒険のデータのまま（画面を使わない）
import { ITEMS, RECIPES, type ItemId, type Recipe } from '@et/game/data';
import { Inventory } from '@et/game/inventory';
import type { Hands, WorldStore } from '../world/store';

/** 作れる物（道具と服）。置く物は camp.ts */
export const TOOLS_TO_MAKE: Recipe[] = RECIPES.filter(r => !r.place);
/** 身につける所。頭・体・脚・足・左手 */
export const SLOTS_WORN = ['head', 'body', 'legs', 'feet', 'lhand'] as const;
export const wearSlot = (id: string) => ITEMS[id]?.wear?.slot as string | undefined;
type Gear = Record<string, string>;
const sum = (gear: Gear, k: 'insulation' | 'defense') => Object.values(gear).reduce((a, i) => a + (ITEMS[i]?.wear?.[k] ?? 0), 0);
/** 服の暖かさ 0〜0.9 と、けがを減らす割合 0〜0.6 */
export const warmth = (gear: Gear) => Math.min(0.9, sum(gear, 'insulation')), guard = (gear: Gear) => Math.min(0.6, sum(gear, 'defense') * 0.06);
/** 新しい地球で、もう使い道がある物 */
const USEFUL = new Set<string>(['flake', 'cord', 'stone_axe', 'log_short', 'spear', 'hand_drill', 'bark_container']);
export const usable = (id: string) => USEFUL.has(id) || !!wearSlot(id);
export const holdable = (id: string) => ['weapon', 'tool'].includes(ITEMS[id]?.category);
const inv = (items: Record<string, number>) => { const v = new Inventory(); for (const [k, n] of Object.entries(items)) if (n > 0) v.items.set(k, n); return v; };
export const missing = (items: Record<string, number>, r: Recipe) => inv(items).missing(r);
/** のこりの使える割合（0〜1）。傷まない物は null */
export const left = (wear: Record<string, number>, id: string) => { const m = ITEMS[id]?.durability; return m ? 1 - (wear[id] ?? 0) / m : null; };
/** 道具を使う。使い切って壊れたら true */
export function use(h: Hands, id: string, times = 1): boolean {
  const max = ITEMS[id]?.durability; if (!max || !(h.items[id] > 0)) return false; const w = (h.wear[id] ?? 0) + times;
  if (w < max) { h.wear[id] = w; return false; } h.items[id]--; h.wear[id] = 0; return true;
}
type Bag = Pick<WorldStore, 'change' | 'discover'>;
export async function craft(store: Bag, r: Recipe): Promise<{ ok: boolean; found: boolean }> {
  const out = r.out as ItemId;
  const ok = await store.change(h => {
    const v = inv(h.items); if (!v.craft(r)) return false; h.items = Object.fromEntries(v.items);
    const slot = wearSlot(out); if (slot && !h.gear[slot]) h.gear[slot] = out; if (holdable(out) && (!h.held || out !== 'flake')) h.held = out; return []; // 作った道具は手に持つ。石の刃は、持っているだけで使える
  });
  return { ok, found: ok && await store.discover(ITEMS[out].atlasId, 'made', null) };
}
export const hold = (store: Bag, id: string | null) => store.change(h => { if (id && !(h.items[id] > 0)) return false; h.held = id; return []; });
/** 着る。もう着ていたら脱ぐ */
export const wear = (store: Bag, id: string) => store.change(h => { const s = wearSlot(id); if (!s || !(h.items[id] > 0)) return false; if (h.gear[s] === id) delete h.gear[s]; else h.gear[s] = id; return []; });
