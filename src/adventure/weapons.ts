// 新しい地球だけの武器。どれも、大昔の人が使っていた物。今までの冒険のデータ（vendor）は変えず、動いている間だけ道具の一覧に足す
// 図鑑の正式な番号はまだ無いので、atlasId は空にし、図鑑には記録しない
import { ITEMS, type ItemDef, type Recipe } from '@et/game/data';

export interface Weapon {
  /** 近くで：届く長さ [m] は ITEMS の tool.reach */ verb: string;
  /** 1回にかかる時間 [秒] */ sec: number;
  /** 遠くへ飛ばす：飛ばす物・届く距離 [m]・強さ・速さ [m/秒] */ shoot?: { ammo: string; range: number; damage: number; speed: number; verb: string };
  /** しゃがんで、気づかれていない相手に当てたときの倍率 */ sneak?: number;
}
export const WEAPONS: Record<string, Weapon> = {
  club: { verb: 'なぐる', sec: 0.6 },
  hammer: { verb: 'たたきつける', sec: 1.05 },
  bone_dagger: { verb: '刺す', sec: 0.34, sneak: 3 },
  throw_stick: { verb: 'たたく', sec: 0.5, shoot: { ammo: 'throw_stick', range: 22, damage: 15, speed: 20, verb: 'を投げる' } },
  sling: { verb: 'たたく', sec: 0.75, shoot: { ammo: 'stone', range: 28, damage: 18, speed: 32, verb: 'で石を飛ばす' } },
  bow: { verb: 'たたく', sec: 0.8, shoot: { ammo: 'arrow', range: 40, damage: 27, speed: 46, verb: 'で射る' } },
  atlatl: { verb: 'たたく', sec: 0.9, shoot: { ammo: 'spear', range: 32, damage: 46, speed: 34, verb: 'で槍を飛ばす' } }
};
type Def = Omit<ItemDef, 'id' | 'atlasId'>;
const tool = (reach: number, damage: number, cut = 0) => ({ reach, damage, chop: 0, cut });
const NEW: Record<string, Def> = {
  club: { category: 'weapon', name: 'こん棒', icon: '🏏', massKg: 1.5, holdM: 0.9, durability: 60, tool: tool(1.1, 19), note: '太い枝の先を重くした棒。作りやすく、じょうぶ' },
  hammer: { category: 'weapon', name: '石の大槌', icon: '🔨', massKg: 3.2, holdM: 1.15, durability: 45, tool: tool(1.4, 40), note: '大きな石を枝にしばった槌。遅いけれど、近くでいちばん強い' },
  bone_dagger: { category: 'weapon', name: '骨の短剣', icon: '🗡️', massKg: 0.25, holdM: 0.34, durability: 35, tool: tool(0.6, 13, 0.5), note: '骨をけずった短剣。すばやい。しゃがんで近づき、気づかれずに刺すと3倍強い' },
  throw_stick: { category: 'weapon', name: '投げ棒', icon: '🪃', massKg: 0.5, holdM: 0.6, durability: 25, tool: tool(0.7, 8), note: '曲がった平たい棒。22 m まで投げられる。ウサギなど小さな動物の狩りに' },
  sling: { category: 'weapon', name: '投石ひも', icon: '➰', massKg: 0.1, holdM: 0.6, durability: 80, tool: tool(0.4, 2), note: 'ひもで石を回して飛ばす。28 m まで届く。使うのは、拾った石' },
  bow: { category: 'weapon', name: '弓', icon: '🏹', massKg: 0.7, holdM: 1.35, durability: 80, tool: tool(0.7, 4), note: '枝をしならせ、ひもを張った弓。40 m まで届く。矢がいる' },
  atlatl: { category: 'weapon', name: '投槍器', icon: '🪝', massKg: 0.4, holdM: 0.65, durability: 60, tool: tool(0.6, 6), note: '骨のかぎに槍をかけて飛ばす棒。手で投げるより遠く、強い。石槍がいる' },
  arrow: { category: 'material', name: '矢', icon: '🪶', massKg: 0.04, holdM: 0.72, durability: 5, note: '細い枝の先に石の刃を付けた矢。弓で使う。当たっても外れても、拾えることが多い', source: '枝と石の刃で作る' }
};
for (const [id, d] of Object.entries(NEW)) (ITEMS as Record<string, ItemDef>)[id] ??= { ...d, id, atlasId: '' } as ItemDef;
export const isNew = (id: string) => id in NEW;
export const WEAPON_RECIPES = ([
  { id: 'club', out: 'club', n: 1, need: { branch: 2, stone: 1, cord: 1 }, minutes: 15, note: '枝の太い所を残し、先に石をしばる' },
  { id: 'bow', out: 'bow', n: 1, need: { branch: 2, cord: 2 }, tools: ['flake'], minutes: 40, note: '枝をけずってしならせ、ひもを張る' },
  { id: 'arrow', out: 'arrow', n: 4, need: { branch: 1, flake: 1, cord: 1 }, minutes: 25, note: '細くけずった枝に、小さな刃をしばる' },
  { id: 'throw_stick', out: 'throw_stick', n: 1, need: { branch: 1 }, tools: ['flake'], minutes: 20, note: '曲がった枝を、平たくけずる' },
  { id: 'sling', out: 'sling', n: 1, need: { cord: 3 }, minutes: 15, note: 'ひもを編んで、石を包む所を作る' },
  { id: 'hammer', out: 'hammer', n: 1, need: { branch: 2, stone: 3, cord: 2 }, minutes: 30, note: '大きな石を、2本の枝ではさんでしばる' },
  { id: 'bone_dagger', out: 'bone_dagger', n: 1, need: { bone: 2, cord: 1 }, tools: ['flake'], minutes: 25, note: '骨を割り、先をとがらせる' },
  { id: 'atlatl', out: 'atlatl', n: 1, need: { branch: 1, bone: 1, cord: 1 }, tools: ['flake'], minutes: 25, note: '枝の端に、骨のかぎをしばる' }
] as unknown[]) as Recipe[];
/** 持ちかえる順番：素手、持っている武器 */
export const ORDER = ['stone_axe', 'spear', 'club', 'hammer', 'bone_dagger', 'throw_stick', 'sling', 'bow', 'atlatl'];
/** 武器のあとに持ちかえられる、地面を掘る道具 */
export const CARRY = ['stone_shovel', 'stone_pick', 'dig_stick', 'rod_bone', 'rod_wood'];
/** 次に持つ武器。d：1で次、−1で前。武器が無ければ、今のまま */
export function nextWeapon(items: Record<string, number>, held: string | null, d: number): string | null { const l: (string | null)[] = [null, ...[...ORDER, ...CARRY].filter(i => items[i] > 0), ...Object.keys(items).filter(i => i.startsWith('iv_') && items[i] > 0 && ITEMS[i])], i = l.indexOf(held); return l.length === 1 ? held : l[((i < 0 ? 0 : i) + d + l.length) % l.length]; }
/** 作る一覧に出す、強さと届く距離 */
export function weaponText(id: string): string {
  if (id === 'arrow') return '弓で使います。落ちた矢は拾えます'; if (id === 'spear') return '近くで突く・18 m まで投げる：強さ30'; if (id === 'stone_axe') return '近くでたたく：強さ14。木も切れます';
  const w = WEAPONS[id], s = w?.shoot; if (!w) return ''; return s ? `${s.range} m まで届く：強さ${s.damage}${s.ammo === id ? '' : `（${ITEMS[s.ammo].name}を使う）`}` : `近くで${w.verb}：強さ${ITEMS[id].tool!.damage}${w.sec > 1 ? '。動きは遅い' : w.sneak ? '。すばやい。しゃがんで不意を突くと3倍' : ''}`;
}
/** 仲間が持ったときの戦い方。矢や石は自分で用意し、武器も手入れするので、減りも傷みもしない */
export interface Style { range: number; /** 強さの幅 */ power: [number, number]; /** 何秒に1度 */ every: number; /** 当てやすさ（0〜1）。勇敢さが加わる */ aim: number; /** 近づいて戦う */ close: boolean; /** 飛ばす物 */ flies: string | null; speed: number; name: string }
const PACE: Record<string, number> = { stone_axe: 1.8, club: 1.7, hammer: 3, bone_dagger: 1.2, throw_stick: 3, sling: 2.8, bow: 3, atlatl: 4.5 };
export function styleOf(arm: string | undefined): Style {
  const it = arm ? ITEMS[arm] : undefined, w = arm ? WEAPONS[arm] : undefined, s = w?.shoot; if (!arm || !it?.tool || arm === 'spear') return { range: 18, power: [25, 45], every: arm ? 3 : 4, aim: arm ? 0.3 : 0.2, close: false, flies: 'spear', speed: 22, name: '石槍' };
  if (s) return { range: s.range - 6, power: [s.damage * 0.8, s.damage * 1.25], every: PACE[arm] ?? 3, aim: arm === 'bow' ? 0.42 : 0.32, close: false, flies: s.ammo, speed: s.speed, name: it.name };
  return { range: it.tool.reach + 1, power: [it.tool.damage * 0.8, it.tool.damage * 1.2], every: PACE[arm] ?? 1.8, aim: 0.5, close: true, flies: null, speed: 0, name: it.name };
}
/** 持ち物のうち、仲間に渡せる武器 */
export const givable = (items: Record<string, number>) => [...ORDER.filter(i => items[i] > 0), ...Object.keys(items).filter(i => i.startsWith('iv_') && items[i] > 0 && ITEMS[i])];
