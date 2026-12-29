// 持ち物の「使い道」：作り方のデータから調べて言葉にする。作れるのに使い道の無い物を、作らないための点検にも使う（画面を使わない）
import { ITEMS, type Recipe } from '@et/game/data';
import { CROPS } from '@et/game/village';
import { FIRE_RECIPE, HOUSES, HOUSE_KINDS, ROOF, foodLike } from './camp';
import { TOOLS_TO_MAKE, wearSlot } from './craft';
import { weaponText } from './weapons';
import { FEED, GRIST, MACHINES } from './machines';
import { MATTER } from '../world/matter';
import { PART_USE, builtText, isBuilt, readBuild, worksOf } from './parts';
import { abilities, isInvented, read, statsOf } from './invent';

/** 材料のほかの使い道 */
const ALSO: Record<string, string> = {
  flake: '持っているだけで、動物を解体したり、樹皮をはいだりできます', cord: '弱った動物や、気づいていない動物を捕まえられます', stone: '投石ひもの弾になります',
  hand_drill: '焚き火に火をつけます', bark_container: '川や湖で水をくんで運べます。畑の水やりにも使います', water_bark: '畑の水やりにも使えます。焚き火でわかすと、安全に飲めます',
  dry_branch: '焚き火にくべられます', log_short: '焚き火にくべると、枯れ枝の3倍長く燃えます', log: '丸太の家を建てます',
  dig_stick: '手に持つと、地面を掘る・埋める・整地できます（粘土まで）<br>持っているだけで、ヤムなどの根と畑の作物が、1つ多く取れます', stone_shovel: '手に持つと、地面を早く掘る・埋める・整地できます（粘土まで）<br>持っているだけで、ヤムなどの根と畑の作物が、2つ多く取れます', stone_pick: '手に持つと、岩まで掘れます。鉱物が見つかることがあります',
  rod_wood: '手に持って水ぎわに立つと、釣りができます', rod_bone: '手に持って水ぎわに立つと、釣りができます。合わせやすく、大きな魚にも強い', worm: '釣りのえさになります。ウナギやナマズが好きです', hopper: '釣りのえさになります。サケが好きです', raw_fish: '焚き火で焼けます。釣りのえさにもなります',
  flour: '焚き火で、平焼きパンを焼けます。小さな実をそのまま食べるより、早く食べられます',
  soil: '穴を埋めたり、地面を盛ったりできます', sand: '穴を埋めたり、地面を盛ったりできます', clay: '穴を埋めたり、地面を盛ったりできます', placer_ore: '炉でとかすと、金が取れます。炭を使って空気をしぼると、スズも少し取れます', blowpipe: '炉で、火を少し熱くします（3つまで）', bellows: '持っているか、近くの物置に入れておくと、炉の火がずっと熱くなります', foot_bellows: '持っているか、近くの物置に入れておくと、炉の火がいちばん熱くなります', crucible: '炉で、金属を混ぜたり、鋼を作ったりするときに使います。型に流す道具づくりにもいります', mould: '「自由に発明する」で、銅・青銅などを型に流すときにいります', stone_anvil: '炉のそばで、自然銅や鉄をたたくのにいります', iron_anvil: '石の金床より、鉄がたくさん取れます', rock_salt: '見つけると図鑑に残ります。塩としての使い道は、これからです', bauxite: '見つけると図鑑に残ります。使い道は、これからです'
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
  if (isBuilt(id)) { const w = worksOf(readBuild(id)!); return [...builtText(w), w.haul ? '物置に入れておくと、仲間が使い、一度に多く運びます' : '', w.lift >= 50 ? '持っているか物置にあると、もっと深く掘れます' : '', ...w.lack].filter(Boolean).join('<br>'); }
  const l = madeInto(id), mach = Object.values(MACHINES).filter(m => m.need[id]).map(m => m.name), seed = Object.values(CROPS).some(c => c.seed === id);
  return [ALSO[id] ?? MATTER[id]?.use ?? (PART_USE[id] ? `${PART_USE[id]}部品。「部品を組み立てる」で使えます` : ''), weaponText(id), l.length ? `${l.slice(0, max).join('・')}${l.length > max ? 'など' : ''}の材料` : '', mach.length ? `水車の${mach.join('・')}の材料` : '', GRIST.includes(id) ? '水車の製粉機で、粉にできます' : FEED.saw.includes(id) ? '水車の製材機で、板になります' : '', seed ? '畑に植えられます' : ''].filter(Boolean).join('<br>');
}
/** 使い道が1つでもあるか */
export const useful = (id: string) => !!useText(id) || !!wearSlot(id) || foodLike(id);
