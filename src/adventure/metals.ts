// 金属づくりの道具：風を送る物、とかす入れ物、型、金床（画面を使わない）。素材の一覧は world/matter.ts
import { ITEMS, type ItemDef, type Recipe } from '@et/game/data';
import '../world/matter';
const NEW: Record<string, Omit<ItemDef, 'id'>> = {
  blowpipe: { atlasId: 'T00007', category: 'material', name: '火吹き竹', icon: '🎋', massKg: 0.3, note: '中を空にした枝から、息を吹きこむ道具。少しの物を焼くとき（3つまで）、火が熱くなる。昔の人は、これで銅をとかした', source: '「道具と服」で作る' },
  bellows: { atlasId: 'T00008', category: 'material', name: 'ふいご', icon: '🪗', massKg: 1.5, note: '毛皮の袋で風を送る道具。持っているか、近くの物置に入れておくと、炉の火がずっと熱くなる', source: '「道具と服」で作る' },
  foot_bellows: { atlasId: 'T00009', category: 'material', name: '足ふみふいご', icon: '🦶', massKg: 6, note: '2つの袋を、足で交互にふむ送風機。風が切れないので、いちばん熱い火になる', source: '「道具と服」で作る' },
  crucible: { atlasId: 'T00010', category: 'material', name: 'るつぼ', icon: '🏺', massKg: 1.5, note: '粘土に砂を混ぜて焼いた、熱に強い入れ物。ふたをすると、中の気体が逃げない。金属を混ぜたり、型へ流したりできる', source: '「道具と服」で作る' },
  mould: { atlasId: 'T00011', category: 'material', name: '鋳型', icon: '🧱', massKg: 3, note: 'とけた金属を流しこむ型。銅・青銅・鋳鉄などの道具を作るのに使う', source: '「道具と服」で作る' },
  stone_anvil: { atlasId: 'T00012', category: 'material', name: '石の金床', icon: '🪨', massKg: 12, note: '平らで大きな石の台。この上で金属をたたく', source: '「道具と服」で作る' },
  iron_anvil: { atlasId: 'T00013', category: 'material', name: '鉄の金床', icon: '⚒️', massKg: 20, note: '鉄でできた、かたくて平らな台。石の金床より、力がむだなく伝わる', source: '「道具と服」で作る' }
};
for (const [id, d] of Object.entries(NEW)) (ITEMS as Record<string, ItemDef>)[id] = { ...d, id } as ItemDef;
/** 図鑑に載せる、金属づくりの道具 */ export const FURNACE_TOOLS = Object.keys(NEW);
export const SMELT_RECIPES = [
  { id: 'blowpipe', out: 'blowpipe', n: 1, need: { branch: 2, clay: 1 }, tools: ['flake'], minutes: 15, note: '枝の中をくりぬき、先に粘土をぬる' },
  { id: 'bellows', out: 'bellows', n: 1, need: { hide: 2, branch: 2, cord: 1 }, tools: ['flake'], minutes: 30, note: '毛皮を袋にして、枝の取っ手を付ける' },
  { id: 'foot_bellows', out: 'foot_bellows', n: 1, need: { hide: 4, log_short: 2, cord: 4 }, tools: ['flake'], minutes: 60, note: '2つの大きな袋を、木の台に付ける' },
  { id: 'crucible', out: 'crucible', n: 1, need: { clay: 2, sand: 1, charcoal: 1 }, minutes: 40, note: '粘土と砂をこねて形を作り、炭の火で焼く' },
  { id: 'mould', out: 'mould', n: 1, need: { clay: 2, sand: 1 }, tools: ['flake'], minutes: 30, note: '粘土と砂をかためて、道具の形をほる' },
  { id: 'stone_anvil', out: 'stone_anvil', n: 1, need: { stone: 5 }, minutes: 20, note: '平らな面のある石を選び、すわりをよくする' },
  { id: 'iron_anvil', out: 'iron_anvil', n: 1, need: { iron_bar: 8, charcoal: 2 }, tools: ['stone_anvil'], minutes: 90, note: '鉄を重ねて、熱いうちにたたき、ひとつにまとめる' }
] as unknown as Recipe[];
