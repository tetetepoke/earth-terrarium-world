// 工房で作る物と、その設備（画面を使わない）。どの設備で、何から、何分で作るか
import { ITEMS, RECIPES } from '@et/game/data';
import type { HouseKind } from './camp';
import { SAW } from './parts';
type ItemDef = typeof ITEMS[string]; export type Recipe = typeof RECIPES[number];
export type Station = Extract<HouseKind, 'workbench' | 'anvil' | 'potter' | 'loom' | 'stove' | 'mason'>;
export interface Good { id: string; out: string; n: number; need: Record<string, number>; tools?: string[]; minutes: number; st: Station; note: string; /** 空になって、もどる入れ物 */ back?: Record<string, number> }
const I = ITEMS as unknown as Record<string, ItemDef>, add = (id: string, atlasId: string, category: string, name: string, icon: string, massKg: number, note: string, source: string, more: object = {}) => { I[id] ??= { id, atlasId, category, name, icon, massKg, note, source, ...more } as unknown as ItemDef; };
add('beam', 'T00027', 'material', '角材', '🪵', 12, '丸太の丸い所を落とした、四角い材木', '製材所の作業台で、丸太からひく');
add('cut_stone', 'T00028', 'material', '切り石', '⬜', 5, '石をわって、四角くそろえた物。まっすぐ積める', '石切り台で、石からたたき出す');
add('raw_ware', 'T00029', 'material', '器の生地', '🥣', 1.2, '粘土で形を作り、かわかした器。まだ焼いていない', 'ろくろで、粘土から作る');
add('ware', 'T00030', 'material', '食器', '🍽️', 0.9, '焼いた土の器。汁物や粉の入れ物になる', '器の生地を、炉で焼く');
add('raw_jar', 'T00031', 'material', 'つぼの生地', '🏺', 4, '粘土のひもを積んだ、大きなつぼ。まだ焼いていない', 'ろくろで、粘土から作る');
add('jar', 'T00032', 'material', 'つぼ', '🏺', 3.2, '食べ物を入れて、ふたをする土の入れ物', 'つぼの生地を、炉で焼く');
add('thread', 'T00033', 'material', '糸', '🧵', 0.1, '繊維を細くよった物', '織機のそばで、繊維からよる');
add('cloth', 'T00034', 'material', '布', '🧣', 0.5, '糸をたてと横に組んで織った物', '織機で、糸から織る');
const eat = (kcal: number, protein: number, fat: number, carb: number, water = 0) => ({ food: { kcal, protein, fat, carb, vitC: 0, water, digest: 1, rawRisk: 0 } });
add('jerky', 'R00033', 'food', '干し肉', '🥓', 0.2, '塩とけむりで水をぬいた肉。長持ちして、軽い', 'かまどで、生肉から作る', eat(300, 45, 9, 2)); add('nut_bread', 'R00034', 'food', '木の実パン', '🍞', 0.4, '粉をねって、かまどで焼いた物', 'かまどで、粉と水から焼く', eat(420, 11, 14, 62, 0.1)); add('stew', 'R00035', 'food', 'ごった煮', '🍲', 0.7, '肉と木の実を、つぼで煮た物。体が温まる', 'かまどで、つぼを使って煮る', eat(520, 34, 20, 42, 0.4)); add('jam', 'R00036', 'food', '木の実の煮つめ', '🫙', 0.4, '木の実を煮つめて、つぼに入れた保存食', 'かまどで、木の実を煮る', { food: { kcal: 260, protein: 2, fat: 1, carb: 58, vitC: 30, water: 0.1, digest: 1, rawRisk: 0 } });
const wearable = (id: string, atlasId: string, name: string, icon: string, slot: string, insulation: number, note: string) => add(id, atlasId, 'armor', name, icon, 0.7, note, '織機で、布から作る', { wear: { slot, insulation, defense: 0.5 } }); wearable('cloth_shirt', 'T00035', '布の服', '👕', 'body', 0.14, '軽くて、よくかわく'); wearable('cloth_trousers', 'T00036', '布のズボン', '👖', 'legs', 0.1, '動きやすい');
/** 焼いて仕上げる物：炉に入れるだけで、形のまま焼ける */ export const FIRED: Record<string, string> = { raw_ware: 'ware', raw_jar: 'jar' };
export const GOODS: Good[] = [
  { id: 'beam', out: 'beam', n: 2, need: { log: 1 }, tools: [SAW], minutes: 30, st: 'workbench', note: 'のこぎりで、四つの面を落とす' },
  { id: 'cut_stone', out: 'cut_stone', n: 2, need: { stone: 3 }, tools: ['hammer'], minutes: 20, st: 'mason', note: '石の目にそってわり、角をそろえる' },
  { id: 'raw_ware', out: 'raw_ware', n: 2, need: { clay: 1, water_bark: 1 }, minutes: 20, st: 'potter', note: '回る台の上で、うすくのばす' }, { id: 'raw_jar', out: 'raw_jar', n: 1, need: { clay: 2, water_bark: 1 }, minutes: 30, st: 'potter', note: '粘土のひもを、輪に積む' },
  { id: 'thread', out: 'thread', n: 2, need: { fiber: 2 }, minutes: 12, st: 'loom', note: '繊維をそろえて、細くよる' }, { id: 'cloth', out: 'cloth', n: 1, need: { thread: 4 }, minutes: 40, st: 'loom', note: 'たて糸の間に、横糸を通す' }, { id: 'cloth_shirt', out: 'cloth_shirt', n: 1, need: { cloth: 3, thread: 1 }, tools: ['flake'], minutes: 40, st: 'loom', note: '' }, { id: 'cloth_trousers', out: 'cloth_trousers', n: 1, need: { cloth: 2, thread: 1 }, tools: ['flake'], minutes: 35, st: 'loom', note: '' },
  { id: 'jerky', out: 'jerky', n: 2, need: { raw_meat: 2, dry_branch: 1 }, minutes: 60, st: 'stove', note: 'うすく切って、けむりでかわかす' }, { id: 'nut_bread', out: 'nut_bread', n: 2, need: { flour: 3, water_bark: 1, dry_branch: 1 }, minutes: 30, st: 'stove', note: '粉をねって焼く' }, { id: 'stew', out: 'stew', n: 2, need: { raw_meat: 1, walnut: 2, water_bark: 1, dry_branch: 1 }, tools: ['jar'], minutes: 40, st: 'stove', note: 'つぼで、ことこと煮る' }, { id: 'jam', out: 'jam', n: 1, need: { berries: 5, jar: 1, dry_branch: 1 }, minutes: 40, st: 'stove', note: '水気をとばして、つぼに入れる' }
];
for (const g of GOODS) if (g.need.water_bark) g.back = { bark_container: g.need.water_bark }; // 水を使うと、樹皮の入れ物が残る
/** 工房で作る品物。図鑑にのせる順 */ export const WARES = ['beam', 'cut_stone', 'raw_ware', 'ware', 'raw_jar', 'jar', 'thread', 'cloth', 'cloth_shirt', 'cloth_trousers', 'jerky', 'nut_bread', 'stew', 'jam'];
export const STATIONS = ['anvil', 'potter', 'loom', 'stove', 'mason'] as const;
export const goodsAt = (k: string) => GOODS.filter(g => g.st === k);
