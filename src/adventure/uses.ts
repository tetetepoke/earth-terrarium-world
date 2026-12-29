// 持ち物の「使い道」：作り方のデータから調べて言葉にする。作れるのに使い道の無い物を、作らないための点検にも使う（画面を使わない）
import { ITEMS, type Recipe } from '@et/game/data';
import { CROPS } from '@et/game/village';
import { FIRE_RECIPE, HOUSES, HOUSE_KINDS, ROOF, foodLike } from './camp';
import { TOOLS_TO_MAKE, wearSlot } from './craft';
import { weaponText } from './weapons';
import { abilities, isInvented, read, statsOf } from './invent';

/** 材料のほかの使い道 */
const ALSO: Record<string, string> = {
  flake: '持っているだけで、動物を解体したり、樹皮をはいだりできます', cord: '弱った動物や、気づいていない動物を捕まえられます', stone: '投石ひもの弾になります',
  hand_drill: '焚き火に火をつけます', bark_container: '川や湖で水をくんで運べます。畑の水やりにも使います', water_bark: '畑の水やりにも使えます。焚き火でわかすと、安全に飲めます',
  dry_branch: '焚き火にくべられます', log_short: '焚き火にくべると、枯れ枝の3倍長く燃えます', log: '丸太の家を建てます',
  dig_stick: '手に持つと、地面を掘る・埋める・整地できます（粘土まで）<br>持っているだけで、ヤムなどの根と畑の作物が、1つ多く取れます', stone_shovel: '手に持つと、地面を早く掘る・埋める・整地できます（粘土まで）<br>持っているだけで、ヤムなどの根と畑の作物が、2つ多く取れます', stone_pick: '手に持つと、岩まで掘れます。鉱物が見つかることがあります',
  rod_wood: '手に持って水ぎわに立つと、釣りができます', rod_bone: '手に持って水ぎわに立つと、釣りができます。合わせやすく、大きな魚にも強い', worm: '釣りのえさになります。ウナギやナマズが好きです', hopper: '釣りのえさになります。サケが好きです', raw_fish: '焚き火で焼けます。釣りのえさにもなります',
  soil: '穴を埋めたり、地面を盛ったりできます', sand: '穴を埋めたり、地面を盛ったりできます', clay: '穴を埋めたり、地面を盛ったりできます', copper_ore: '見つけると図鑑に残ります。炉で焼いてみましょう', placer_ore: '見つけると図鑑に残ります。炉で焼いたり、ほかの金属に混ぜたりできます', iron_sand: '炉で焼いてみましょう。とても熱い火がいります', charcoal: '炉の燃料。木より熱く燃えます。金属の道具を作るときにもいります', brick: '炉をれんがで作り変えると、もっと熱い火になります', glass: '「自由に発明する」で、鋭い刃になります', copper_bar: '「自由に発明する」で、道具の先・柄に使えます', bronze_bar: '「自由に発明する」で、道具の先・びょうに使えます', gold_bar: '「自由に発明する」で、道具の先に使えます。やわらかいけれど重い金属です', iron_bar: '「自由に発明する」で、道具の先・柄・びょうに使えます', steel_bar: '「自由に発明する」で、いちばん強い道具の先になります', bellows: '持っているか、近くの物置に入れておくと、炉の火がずっと熱くなります', rock_salt: '見つけると図鑑に残ります。塩としての使い道は、これからです', bauxite: '見つけると図鑑に残ります。使い道は、これからです'
};
/** 前のゲームのままだと、今と合わない説明 */
const NOTE: Record<string, string> = { bone: '獲物の硬い骨', hide: '獲物の皮。縫い合わせて服にする', soil: '掘り出した土。4つで約1 m³' };
export const noteOf = (id: string) => NOTE[id] ?? ITEMS[id].note;
/** これを材料にする物の名前 */
export function madeInto(id: string): string[] {
  const l = TOOLS_TO_MAKE.filter(r => r.need[id as keyof Recipe['need']]).map(r => ITEMS[r.out].name); if (FIRE_RECIPE.need[id as keyof Recipe['need']]) l.push('焚き火');
  for (const k of HOUSE_KINDS) if (k !== 'cabin' && HOUSES[k].recipe.need[id as keyof Recipe['need']]) l.push(HOUSES[k].name); if (id in ROOF) l.push('丸太の家の屋根'); return [...new Set(l)].filter(n => n !== ITEMS[id].name);
}
/** 使い道。服と食べ物の効き目は、別に出している */
export function useText(id: string, max = 6): string {
  if (isInvented(id)) return [weaponText(id), ...abilities(statsOf(read(id)!)).filter(t => !t.startsWith('🎯'))].join('<br>');
  const l = madeInto(id), seed = Object.values(CROPS).some(c => c.seed === id);
  return [ALSO[id] ?? '', weaponText(id), l.length ? `${l.slice(0, max).join('・')}${l.length > max ? 'など' : ''}の材料` : '', seed ? '畑に植えられます' : ''].filter(Boolean).join('<br>');
}
/** 使い道が1つでもあるか */
export const useful = (id: string) => !!useText(id) || !!wearSlot(id) || foodLike(id);
