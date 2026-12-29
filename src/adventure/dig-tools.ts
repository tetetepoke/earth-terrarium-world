// 地面を変える道具と、掘って取れる物。道具を足すときは、DIGGERS に1行足す（画面を使わない）
import { ITEMS, type ItemDef, type ItemId, type Recipe } from '@et/game/data';
import type { Layer } from '../terrain/strata';
export interface Digger { name: string; icon: string; /** 1回で掘る幅と深さ [m] */ width: number; depth: number; /** 1回の秒 */ sec: number; /** 掘れる固さ。0：土と砂、1：粘土も、2：岩も */ power: number; /** 整地の速さ [m³/秒] */ rate: number; era: 'stone' | 'bronze' | 'iron'; /** まだ作れない道具。青銅と鉄は、精錬ができてから */ ready: boolean }
export const DIGGERS: Record<string, Digger> = {
  hand: { name: '素手', icon: '✋', width: 0.9, depth: 0.12, sec: 1.5, power: 0, rate: 0.08, era: 'stone', ready: true },
  dig_stick: { name: '掘り棒', icon: '🦯', width: 1, depth: 0.3, sec: 1.1, power: 1, rate: 0.35, era: 'stone', ready: true },
  stone_shovel: { name: '石のシャベル', icon: '🪏', width: 1.5, depth: 0.4, sec: 1.1, power: 1, rate: 0.9, era: 'stone', ready: true },
  stone_pick: { name: '石のつるはし', icon: '⛏️', width: 1, depth: 0.4, sec: 1.1, power: 2, rate: 0.45, era: 'stone', ready: true },
  bronze_shovel: { name: '青銅のシャベル', icon: '🪏', width: 1.8, depth: 0.5, sec: 1, power: 1, rate: 1.6, era: 'bronze', ready: false },
  bronze_pick: { name: '青銅のつるはし', icon: '⛏️', width: 1.3, depth: 0.5, sec: 1, power: 2, rate: 0.9, era: 'bronze', ready: false },
  iron_shovel: { name: '鉄のシャベル', icon: '🪏', width: 2.2, depth: 0.6, sec: 0.9, power: 1, rate: 2.6, era: 'iron', ready: false },
  iron_pick: { name: '鉄のつるはし', icon: '⛏️', width: 1.7, depth: 0.6, sec: 0.9, power: 2, rate: 1.6, era: 'iron', ready: false }
};
export const isDigger = (id: string | null | undefined): id is string => !!id && id !== 'hand' && !!DIGGERS[id]?.ready;
/** 持っている道具のうち、その固さを掘れて、いちばん速い物。素手もふくむ */
export function bestDigger(bag: Record<string, number>, power: number): string | null { return [...Object.keys(DIGGERS), ...Object.keys(bag).filter(i => i.startsWith('iv_') && bag[i] > 0 && DIGGERS[i])].filter(i => DIGGERS[i].ready && DIGGERS[i].power >= power && (i === 'hand' || bag[i] > 0)).sort((a, b) => DIGGERS[b].rate - DIGGERS[a].rate)[0] ?? null; }

/** 1つ分の量 [L]。土も砂も粘土も石も、4つで 1 m³ */
export const UNIT = 250;
/** 層を掘って取れる物 */
export const YIELD: Record<Layer, string> = { soil: 'soil', sand: 'sand', clay: 'clay', rock: 'stone' };
/** 埋めたり盛ったりするのに使う物。この順に使う。石は、ほかの道具に使うので数えない */
export const FILLERS = ['soil', 'sand', 'clay'];
/** 鉱物：図鑑の番号 → 取れる物と、出る層。海底の鉱石（M00008）は、陸では掘れない */
export const ORES: Record<string, { item: string; layers: Layer[] }> = { M00004: { item: 'copper_ore', layers: ['rock'] }, M00005: { item: 'placer_ore', layers: ['sand', 'clay'] }, M00006: { item: 'rock_salt', layers: ['rock', 'clay'] }, M00007: { item: 'bauxite', layers: ['clay'] } };
type Def = Omit<ItemDef, 'id' | 'atlasId'> & { atlasId?: string };
const NEW: Record<string, Def> = {
  sand: { category: 'material', name: '砂', icon: '🟡', massKg: 20, note: '掘り出した砂', source: '川や海のそば、雨の少ない土地を掘る' },
  clay: { category: 'material', name: '粘土', icon: '🟠', massKg: 20, note: 'ねばりのある土。水を通しにくい', source: '掘り棒かシャベルで、土の下の層を掘る' },
  copper_ore: { category: 'material', name: '銅鉱石', icon: '🟢', massKg: 5, note: '銅をふくむ緑がかった石', source: 'この地球には、まだ銅の鉱床ができていない', atlasId: 'M00004' },
  placer_ore: { category: 'material', name: '砂金・砂スズ', icon: '✨', massKg: 0.2, note: '川が運んだ、重い金とスズの粒', source: '漂砂鉱床がある土地の、砂や粘土を掘る', atlasId: 'M00005' },
  rock_salt: { category: 'material', name: '岩塩・石こう', icon: '🧂', massKg: 3, note: '昔の海や湖が干上がって残った塩と石こう', source: '蒸発岩がある土地の、粘土や岩を掘る', atlasId: 'M00006' },
  bauxite: { category: 'material', name: 'ボーキサイト', icon: '🔴', massKg: 4, note: 'アルミニウムをふくむ赤い土', source: '暑くて雨の多い土地の、粘土を掘る', atlasId: 'M00007' },
  iron_sand: { category: 'material', name: '砂鉄', icon: '🌑', massKg: 1.5, note: '岩からくずれ出た、黒くて重い鉄の粒', source: '花こう岩や安山岩の土地で、砂の層を掘る。左下の地名を押すと、足もとの地面が分かる' },
  stone_pick: { category: 'tool', name: '石のつるはし', icon: '⛏️', massKg: 2.2, holdM: 0.85, durability: 60, note: 'とがった石を木の柄にしばった道具。固い岩を割って掘れる' }
};
for (const [id, d] of Object.entries(NEW)) (ITEMS as Record<string, ItemDef>)[id] ??= { atlasId: '', ...d, id } as ItemDef;
export const isEarthItem = (id: string) => id in NEW;
export const DIG_RECIPES = [{ id: 'stone_pick', out: 'stone_pick' as ItemId, n: 1, need: { stone: 2, branch: 1, cord: 2 }, tools: ['flake'], minutes: 30, note: 'とがった石を、柄に横向きにしばる' }] as unknown as Recipe[];

// ---------- 土の出入り。掘った量と使った量は、1 L 単位で合う ----------
export interface Pile { items: Record<string, number>; loose: Record<string, number> }
/** その物の合計 [L] */ export const litres = (p: Pile, i: string) => (p.items[i] ?? 0) * UNIT + (p.loose[i] ?? 0);
const put = (p: Pile, i: string, l: number) => { l = Math.round(l * 1000) / 1000; p.items[i] = Math.floor(l / UNIT + 1e-9); const r = Math.max(0, Math.round((l - p.items[i] * UNIT) * 1000) / 1000); if (r > 0) p.loose[i] = r; else delete p.loose[i]; if (!p.items[i]) delete p.items[i]; };
export function gain(p: Pile, i: string, l: number) { put(p, i, litres(p, i) + l); }
/** 埋めるのに使える量 [L] */ export const fillable = (p: Pile) => FILLERS.reduce((a, i) => a + litres(p, i), 0);
/** 埋めるのに使う。足りなければ何もしない */
export function spend(p: Pile, l: number): boolean { if (fillable(p) + 0.01 < l) return false; for (const i of FILLERS) { const n = Math.min(l, litres(p, i)); if (n > 0) { put(p, i, litres(p, i) - n); l -= n; } } return true; }
