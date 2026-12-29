// 炉でできる物と、ふいご。図鑑の正式な番号はまだ無いので、atlasId は空にし、図鑑には記録しない
import { ITEMS, type ItemDef, type Recipe } from '@et/game/data';
type Def = Omit<ItemDef, 'id' | 'atlasId'>;
const NEW: Record<string, Def> = {
  charcoal: { category: 'material', name: '炭', icon: '⚫', massKg: 0.3, note: '木をむし焼きにした燃料。木より熱く燃える', source: '炉に、木だけを入れて焼く' },
  brick: { category: 'material', name: 'れんが', icon: '🧱', massKg: 2.5, note: '粘土を焼きかためた物。熱に強い', source: '炉で、粘土を焼く' },
  glass: { category: 'material', name: 'ガラス', icon: '🔷', massKg: 0.8, note: '砂がとけて固まった物。とても鋭いが、割れやすい', source: '炉で、砂をとても熱い火で焼く' },
  copper_bar: { category: 'material', name: '銅', icon: '🟧', massKg: 1.2, note: '銅鉱石から取り出した、赤い金属', source: 'この地球には、まだ銅の鉱床ができていない' },
  bronze_bar: { category: 'material', name: '青銅', icon: '🟫', massKg: 1.2, note: '銅にスズを少し混ぜた金属。銅よりずっとかたい', source: 'この地球には、まだ銅の鉱床ができていない' },
  gold_bar: { category: 'material', name: '金', icon: '🟨', massKg: 2, note: 'さびない、やわらかくて重い金属', source: '炉で、砂金を熱い火でとかす' },
  iron_bar: { category: 'material', name: '鉄', icon: '⬜', massKg: 1.1, note: '砂鉄から取り出した、強い金属', source: '炉で、砂鉄をとても熱い火で焼く' },
  steel_bar: { category: 'material', name: '鋼', icon: '⬛', massKg: 1.1, note: '炭をふくんだ、いちばんかたい鉄', source: '炉で、鉄か砂鉄に炭を混ぜ、いちばん熱い火で焼く' },
  bellows: { category: 'material', name: 'ふいご', icon: '🪗', massKg: 1.5, note: '毛皮の袋で風を送る道具。持っているか、近くの物置に入れておくと、炉の火がずっと熱くなる', source: '「道具と服」で作る' }
};
for (const [id, d] of Object.entries(NEW)) (ITEMS as Record<string, ItemDef>)[id] ??= { ...d, id, atlasId: '' } as ItemDef;
export const SMELT_RECIPES = [{ id: 'bellows', out: 'bellows', n: 1, need: { hide: 2, branch: 2, cord: 1 }, tools: ['flake'], minutes: 30, note: '毛皮を袋にして、枝の取っ手を付ける' }] as unknown as Recipe[];
