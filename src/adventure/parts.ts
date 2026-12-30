// 部品と、部品の組み合わせ（画面を使わない）。部品の数を選ぶと、てこ・摩擦・丈夫さの計算から、できることが決まる。
// 作った物の番号に部品の数が入っている（mk_ と10けた）ので、物置・仲間・控えのどこへ行っても同じ物になる
import { ITEMS, type ItemDef, type Recipe } from '@et/game/data';
import '../world/matter';
import { codeOf, extend } from './invent';

/** 部品。番号は、図鑑側と照らし合わせるまでの暫定 */
const NEW: Record<string, { id: string; name: string; icon: string; kg: number; note: string; use: string }> = {
  board: { id: 'T00014', name: '板材', icon: '🟫', kg: 6, note: '丸太を割るか、のこぎりでひいた平らな板。割ると、けずりくずが多く出る', use: '台・歯車・車輪になる' },
  nail: { id: 'T00015', name: '釘', icon: '📍', kg: 0.12, note: '細くのばした金属。板どうしを、すき間なく留める', use: '板をしっかり留める' },
  fitting: { id: 'T00016', name: '金具', icon: '🔗', kg: 0.5, note: '曲げた金属の輪や帯。力のかかる所をささえる', use: '力のかかる所をささえる' },
  rope: { id: 'T00017', name: 'ロープ', icon: '🪢', kg: 0.12, note: 'ひもを何本もより合わせた、太い綱。重い物をつるせる', use: '引く・つるす' },
  wheel: { id: 'T00018', name: '車輪', icon: '🛞', kg: 9, note: 'すべらせる代わりに、転がす。地面とのまさつが、そりの4分の1くらいになる', use: '重い物を転がして運ぶ' },
  axle: { id: 'T00019', name: '車軸', icon: '➖', kg: 5, note: 'まっすぐな、かたい棒。車輪や歯車の回転を伝える', use: '車輪や歯車を支える' },
  pulley: { id: 'T00020', name: '滑車', icon: '🎡', kg: 2, note: '溝のある小さな輪。1つ増やすごとに、引く力が少なくてすむ（引く長さは増える）', use: '小さな力で持ち上げる' },
  gear: { id: 'T00021', name: '木の歯車', icon: '⚙️', kg: 7, note: '板の輪に、木の歯を差しこんだ物。回る速さと力を変える', use: '回る速さと力を変える' },
  metal_gear: { id: 'T00022', name: '金属の歯車', icon: '⚙️', kg: 3, note: '型に流して作る歯車。木の歯車より、力をむだにしない', use: '力をむだにせず伝える' },
  bearing: { id: 'T00023', name: '軸受け', icon: '⭕', kg: 0.6, note: '回る軸をささえる、なめらかな金属の輪。木どうしより、まさつが半分くらいになる', use: '軸のまさつを減らす' },
  crank: { id: 'T00024', name: 'クランク', icon: '🔧', kg: 4, note: '軸の先に付ける、曲がった腕。回る動きと、行ったり来たりの動きを、たがいに変える', use: '回る動きを、往復の動きに変える' },
  piston: { id: 'T00025', name: 'ピストン', icon: '🧯', kg: 9, note: '筒の中を、ぴったりの板が行き来する。風を送ったり、水をくみ上げたりする', use: '風や水を、おし出す' },
  belt: { id: 'T00026', name: 'ベルト', icon: '➰', kg: 1.2, note: '皮をぬい合わせた、輪になった帯。はなれた滑車へ、回転を伝える', use: 'はなれた滑車を、一緒に回す' }
};
/** 機械の組み立て（karakuri.ts）だけに使う部品 */ export const MORE_PARTS = ['crank', 'piston', 'belt'];
export type Part = 'board' | 'wheel' | 'axle' | 'pulley' | 'gear' | 'metal_gear' | 'bearing' | 'rope' | 'fitting' | 'nail';
/** 番号の中のならび。順を変えると、前に作った物が別の物になる */
export const PARTS: Part[] = ['board', 'wheel', 'axle', 'pulley', 'gear', 'metal_gear', 'bearing', 'rope', 'fitting', 'nail'];
export const PART_USE = Object.fromEntries(Object.entries(NEW).map(([k, x]) => [k, x.use]));
for (const [id, d] of Object.entries(NEW)) (ITEMS as Record<string, ItemDef>)[id] = { id, atlasId: d.id, category: 'material', name: d.name, icon: d.icon, massKg: d.kg, note: d.note, source: '「部品」で作る' } as unknown as ItemDef;

/** のこぎりの代表。のこぎりなら、どの素材でもよい（craft.ts の TOOL_ROLES） */ export const SAW = codeOf({ head: 'n', stuff: 'z', back: null, backStuff: 'z', len: 1, handle: 'w', bind: 'c' });
const metal = (out: string, n: number, each: number, from: string[], tools: string[], note: string) => from.map(m => ({ id: `${out}_${m.replace(/_bar$/, '')}`, out, n, need: { [m]: each, charcoal: 1 }, tools, minutes: 20, note }));
const BEAT = ['stone_anvil', 'hammer'], POUR = ['crucible', 'mould'];
/** 重さは、もとの材料より増えない（tests/parts.test.ts） */
export const PART_RECIPES = [
  { id: 'board_split', out: 'board', n: 2, need: { log: 1 }, tools: ['stone_axe', 'hammer'], minutes: 40, note: 'くさびを打って割り、斧で平らにけずる' },
  { id: 'board_saw', out: 'board', n: 5, need: { log: 1 }, tools: [SAW], minutes: 40, note: 'のこぎりで、むだなくひく' },
  { id: 'rope', out: 'rope', n: 1, need: { cord: 4 }, minutes: 20, note: 'ひもを、逆向きにより合わせる' },
  { id: 'axle', out: 'axle', n: 1, need: { log_short: 1 }, tools: ['stone_axe'], minutes: 30, note: '短い丸太を、丸くけずる' },
  { id: 'wheel_log', out: 'wheel', n: 1, need: { log: 1 }, tools: ['stone_axe', 'flake'], minutes: 60, note: '太い丸太を輪切りにする。金属はいらない' },
  { id: 'wheel_board', out: 'wheel', n: 1, need: { board: 2, nail: 4 }, tools: ['stone_axe'], minutes: 60, note: '板をはぎ合わせて、丸く切る' },
  { id: 'pulley', out: 'pulley', n: 2, need: { log_short: 1, branch: 1 }, tools: ['stone_axe', 'flake'], minutes: 40, note: '丸い木に、綱の通る溝をほる' },
  { id: 'gear', out: 'gear', n: 1, need: { board: 2, branch: 2 }, tools: ['stone_axe', 'flake'], minutes: 60, note: '板の輪に、かたい枝の歯を差しこむ' },
  { id: 'crank', out: 'crank', n: 1, need: { axle: 1, fitting: 1 }, tools: ['stone_axe'], minutes: 40, note: '軸を切って、腕を直角につなぐ' },
  { id: 'piston', out: 'piston', n: 1, need: { board: 2, hide: 1, fitting: 1 }, tools: ['stone_axe'], minutes: 60, note: '板の筒に、皮をまいた板をはめる' },
  { id: 'belt', out: 'belt', n: 1, need: { hide: 1, cord: 1 }, tools: ['flake'], minutes: 30, note: '皮を帯に切り、ひもで輪にぬう' },
  ...metal('nail', 8, 1, ['copper_bar', 'bronze_bar', 'iron_bar', 'steel_bar'], BEAT, '細くたたきのばして、切る'),
  ...metal('fitting', 2, 1, ['copper_bar', 'bronze_bar', 'iron_bar', 'steel_bar'], BEAT, '帯にのばして、曲げる'),
  ...metal('metal_gear', 1, 3, ['bronze_bar', 'brass_bar', 'cast_iron'], POUR, '歯のある型に流す'),
  ...metal('bearing', 2, 1, ['bronze_bar', 'brass_bar', 'lead_bar'], POUR, '輪の型に流し、内側をなめらかにする')
] as unknown as Recipe[];
const METAL: Record<string, string> = { copper: '銅から', bronze: '青銅から', iron: '鉄から', steel: '鋼から', brass: '黄銅から', cast_iron: '鋳鉄から', lead: '鉛から' };
/** 同じ物のほかの作り方を、名前で見分ける */
export const PART_WAY: Record<string, string> = { board_split: '割る', board_saw: 'のこぎりでひく', wheel_log: '丸太から', wheel_board: '板から', ...Object.fromEntries(PART_RECIPES.filter(r => /^(nail|fitting|metal_gear|bearing)_/.test(r.id)).map(r => [r.id, METAL[r.id.replace(`${r.out}_`, '')]])) };

// ---------- 組み立てた物 ----------
export type Build = Record<Part, number>;
export const emptyBuild = (): Build => Object.fromEntries(PARTS.map(p => [p, 0])) as Build;
export const buildCode = (b: Partial<Build>) => `mk_${PARTS.map(p => Math.max(0, Math.min(9, b[p] ?? 0))).join('')}`;
export function readBuild(id: string | null | undefined): Build | null { const m = /^mk_(\d{10})$/.exec(id ?? ''); if (!m || +m[1] === 0) return null; return Object.fromEntries(PARTS.map((p, k) => [p, +m[1][k]])) as Build; }
export const isBuilt = (id: string | null | undefined): id is string => !!readBuild(id);
export interface Works { /** 1人で運べる重さ [kg]。0なら運べない */ haul: number; /** 地面とのまさつ */ rub: number; /** 1人でつり上げられる重さ [kg] */ lift: number; /** 力が何倍になるか */ gain: number; uses: number; kg: number; /** 動かすのに足りない物 */ lack: string[] }
/** 人が押し続けられる力と、引き上げられる力 [N]。坂とでこぼこの分のまさつ */ const PUSH = 200, PULL = 400, G = 9.8, ROUGH = 0.05;
export function worksOf(b: Build): Works {
  const lack: string[] = [], join = b.nail + b.fitting * 3 + b.rope * 2, firm = b.board ? Math.min(1, 0.35 + 0.65 * join / (b.board * 2)) : 0, kg = PARTS.reduce((a, p) => a + ITEMS[p].massKg * b[p], 0), cogs = Math.min(3, b.gear + b.metal_gear);
  // 運ぶ：車輪は1本の軸に2つまで。車輪が1つなら、重さの一部を手でささえる
  const wheels = Math.min(b.wheel, b.axle * 2), rolls = wheels > 0 && b.board > 0, slides = !b.wheel && b.board >= 2 && b.rope > 0, smooth = Math.min(1, b.bearing / Math.max(1, b.axle)), rub = rolls ? 0.08 - 0.04 * smooth : 0.35;
  const strong = b.board * 45 * firm, haul = rolls ? Math.min(strong, wheels * 70, PUSH / (rub + ROUGH) / G) * (wheels === 1 ? 0.65 : 1) : slides ? Math.min(strong, PUSH / (rub + ROUGH) / G) : 0;
  if (b.wheel && !b.axle) lack.push('車輪を回すには、車軸がいります'); if (b.wheel && !b.board) lack.push('荷物をのせる板材がいります'); if (b.board && !join) lack.push('板材を留める、釘・金具・ロープのどれかがあると、丈夫になります');
  // 持ち上げる：滑車は1つごとに引く力が分かれ、歯車は1組で3倍。そのたびに、まさつで少しずつ失う
  const hangs = b.pulley > 0 && b.rope > 0 && (b.fitting > 0 || b.board > 0 || b.axle > 0), turns = cogs > 0 && b.axle > 0 && b.rope > 0, slip = 0.9 + 0.06 * Math.min(1, b.bearing / Math.max(1, b.pulley + cogs)), gain = (hangs ? b.pulley + 1 : 1) * (turns ? 3 ** Math.min(2, cogs) : 1), good = slip ** ((hangs ? b.pulley : 0) + (turns ? Math.min(2, cogs) - 0.4 * Math.min(2, b.metal_gear) : 0)), lift = hangs || turns ? Math.min(PULL / G * gain * good, b.rope * 250) : 0;
  if (b.pulley && !b.rope) lack.push('滑車には、ロープがいります'); else if (b.pulley && !hangs) lack.push('滑車をつるす、金具・板材・車軸のどれかがいります'); if (cogs && !b.axle) lack.push('歯車を回すには、車軸がいります'); else if (cogs && !b.rope) lack.push('歯車で物を巻き上げるには、ロープがいります。水車につなぐと、別の使い方もできます');
  if (!lack.length && !haul && !lift) lack.push('この組み合わせでは、まだ何も起こりません。車輪・車軸・板材か、滑車・ロープ・金具を合わせてみましょう');
  return { haul: Math.round(haul), rub, lift: Math.round(lift), gain: Math.round(gain * good * 10) / 10, uses: Math.round((40 + 160 * (b.board ? firm : 0.6) + 60 * smooth) * (1 + 0.1 * Math.min(5, b.fitting))), kg: Math.round(kg * 10) / 10, lack };
}
export function builtName(b: Build): string { const w = worksOf(b), crane = w.lift > 0 ? (b.gear + b.metal_gear && b.axle ? '巻き上げ機' : b.pulley > 1 ? '組み滑車' : '滑車の綱') : ''; const cart = w.haul > 0 ? (!b.wheel ? 'そり' : Math.min(b.wheel, b.axle * 2) === 1 ? '手押し車' : Math.min(b.wheel, b.axle * 2) > 2 ? '四輪の荷車' : '荷車') : ''; return cart && crane ? `${crane}つきの${cart}` : cart || crane || '組みかけの仕掛け'; }
export const builtText = (w: Works): string[] => [w.haul ? `🛒 1人で約${w.haul} kg運べる（まさつ ${w.rub.toFixed(2)}）` : '', w.lift ? `🏗️ 1人で約${w.lift} kgを持ち上げる（力が${w.gain}倍）` : ''].filter(Boolean);
/** 仲間が一度に運べる量の倍率。60 kg で2倍、いちばんで4倍 */
export const haulOf = (id: string) => { const b = readBuild(id); return b ? 1 + Math.min(3, worksOf(b).haul / 60) : 1; };
export const isCart = (id: string) => haulOf(id) > 1;
/** 深い穴から土や石を上げられる分、深く掘れる [m]。いちばんで6 m */
export const deeperBy = (items: Record<string, number>) => Math.max(0, ...Object.keys(items).filter(i => items[i] > 0).map(i => { const b = readBuild(i); return b ? Math.min(6, Math.floor(worksOf(b).lift / 50)) : 0; }));
export const buildRecipe = (b: Build): Recipe => ({ id: buildCode(b), out: buildCode(b), n: 1, need: Object.fromEntries(PARTS.filter(p => b[p]).map(p => [p, b[p]])), minutes: 20, note: '' } as unknown as Recipe);
const defs = new Map<string, ItemDef>();
extend(ITEMS, 'mk_', id => { let d = defs.get(id); if (d) return d; const b = readBuild(id); if (!b) return undefined; const w = worksOf(b); defs.set(id, d = { id, atlasId: '', category: 'tool', name: builtName(b), icon: w.haul ? '🛒' : w.lift ? '🏗️' : '🧩', massKg: w.kg, durability: w.uses, note: `部品を組み立てた物：${PARTS.filter(p => b[p]).map(p => `${ITEMS[p].name}${b[p]}`).join('・')}` } as unknown as ItemDef); return d; });
