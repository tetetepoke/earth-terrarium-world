// 作りたい物から、次にすることを決める（画面を使わない）。足りない材料と道具を、元の材料までたどる。
// できるかどうかは、遊ぶ人と同じ計算（smelt.ts・craft.ts・invent.ts）で確かめるので、仲間だけの近道はない
import { ITEMS, type Recipe } from '@et/game/data';
import { ALL_SPECIES, PLANT_CATALOG } from '@et/game/catalog';
import { MATTER } from '../world/matter';
import { TOOLS_TO_MAKE, TOOL_ROLES, missing, recipeName, suited } from './craft';
import { hammerIn } from './forge-tools';
import { GRIST, MACHINES, MAKES, gristFor, type Mach } from './machines';
import { isInvented, read, recipeOf } from './invent';
import { HOUSES } from './camp';
import { GOODS, type Station } from './goods';
import { SAW, buildRecipe, readBuild } from './parts';
import { AIRS, BEATS, BOOK, beaten, smelt, type Air, type Setup, type Vent } from './smelt';

type Stock = Record<string, number>;
export interface Place { furnace: boolean; brick: boolean; /** 水車の風 */ wind: boolean; /** 水車で動く機械。due：もう入っている材料と、できた物の合計 */ mills?: { id: number; mach: Mach; due: number }[]; /** 近くにある、工房の設備 */ st?: string[]; /** 故障して止まっている機械 */ broken?: Mach[] }
/** 作業場での1回の仕事。need を使い、out ができる。道具は減らない */
export interface Job { do: 'smelt' | 'beat' | 'make' | 'run'; item: string; need: Stock; out: Stock; /** 炉のそばで行う */ hot: boolean; sec: number; name: string; /** 分かったことの番号 */ key?: string; /** 使う工房の設備 */ st?: Station; /** のこぎりを使う */ saw?: boolean; /** 使う機械と、これから入れる分でほしい数。0 なら、できた物を取るだけ */ mill?: number; n?: number }
export type Raw = 'wood' | 'mine' | 'gather' | 'hunt' | 'draw' | 'fish';
export interface Fetch { do: Raw; item: string; n: number }
export interface Lack { do: 'lack'; item: string; text: string }
export type Step = Job | Fetch | Lack;

/** 炉に入れる組み合わせ。結果は smelt() が決める */
const MIX: Record<string, Stock[]> = {
  charcoal: [{ log: 1 }, { log_short: 2 }, { dry_branch: 6 }], ash: [{ log_short: 2 }, { dry_branch: 4 }], coke: [{ coal: 4 }], brick: [{ clay: 4 }], ware: [{ raw_ware: 4 }, { raw_ware: 2 }], jar: [{ raw_jar: 2 }, { raw_jar: 1 }], glass: [{ sand: 4, ash: 1 }], quicklime: [{ limestone: 2 }],
  copper_bar: [{ copper_ore: 4 }, { roasted_copper: 4 }], roasted_copper: [{ copper_sulfide: 4 }], tin_bar: [{ tin_ore: 2 }, { placer_ore: 4 }], bronze_bar: [{ copper_bar: 6, tin_bar: 1 }], lead_bar: [{ lead_ore: 6 }], silver_bar: [{ silver_ore: 4 }], gold_bar: [{ gold_ore: 4 }, { placer_ore: 4 }], brass_bar: [{ copper_bar: 4, zinc_ore: 3, charcoal: 1 }],
  iron_bloom: [{ iron_ore: 6, charcoal: 2 }, { bog_iron: 6, charcoal: 2 }, { iron_sand: 6, charcoal: 2 }], steel_bar: [{ iron_bar: 4, charcoal: 2 }], cast_iron: [{ iron_ore: 4, charcoal: 4 }, { bog_iron: 4, charcoal: 4 }]
};
export const SMELTABLE = Object.keys(MIX), BEATABLE = BEATS.map(b => b.to);
const FUEL = [['dry_branch', 2], ['dry_branch', 4], ['log_short', 2], ['log_short', 4], ['charcoal', 2], ['charcoal', 3], ['charcoal', 4]] as const, GEAR: string[][] = [[], ['bellows'], ['crucible'], ['crucible', 'bellows'], ['foot_bellows'], ['crucible', 'foot_bellows']];
interface Burn { need: Stock; out: Stock; gear: string[]; key: string }
const burns = new Map<string, Burn[]>();
/** その物ができる焼き方。燃料の少ない・道具のいらない順 */
export function burnsFor(item: string, p: Place): Burn[] {
  const k = `${item}/${p.brick}/${p.wind}`; let l = burns.get(k); if (l) return l; l = [];
  for (const mix of MIX[item] ?? []) for (const gear of GEAR) { const airs = [0, ...(gear.includes('bellows') ? [2] : []), ...(gear.includes('foot_bellows') ? [3] : []), ...(p.wind ? [4] : [])] as Air[]; let hit = false; for (const [fuel, n] of FUEL) { for (const air of airs) for (const vent of ['shut', 'open'] as Vent[]) { if (hit) break; const s: Setup = { fuel, n, air, vent, pot: gear.includes('crucible'), brick: p.brick }, r = smelt(mix, s); if (!r.key || !(r.out[item] > 0) || (mix[item] ?? 0) >= r.out[item]) continue; hit = true; const used = gear.filter(g => g !== 'bellows' && g !== 'foot_bellows' || g === AIRS[air].item); l.push({ need: { ...mix, [fuel]: (mix[fuel] ?? 0) + n }, out: Object.fromEntries(Object.entries(r.out).filter(([, x]) => x > 0)), gear: used, key: r.key }); } if (hit) break; } if (hit && !gear.length) break; }
  burns.set(k, l); return l;
}
const PLANT = new Set(PLANT_CATALOG.flatMap(p => p.parts.map(q => q.item as string))), BEAST = new Set(ALL_SPECIES.flatMap(s => Object.keys(s.yields)));
/** 掘って取る物 */ export const DUG = new Set(['clay', 'sand', 'soil', 'iron_sand']);
/** 元の材料の取り方 */
export function rawOf(i: string): Raw | null { return i === 'log' ? 'wood' : i === 'water_bark' ? 'draw' : i === 'raw_fish' ? 'fish' : MATTER[i]?.kind === 'ore' && !DUG.has(i) || DUG.has(i) ? 'mine' : i === 'stone' || i === 'flint' || PLANT.has(i) ? 'gather' : BEAST.has(i) ? 'hunt' : null; }
export const recipesFor = (i: string): Recipe[] => TOOLS_TO_MAKE.filter(r => r.out === i);
/** 仲間に頼んで作れる物か */ export const makeable = (i: string) => !!MIX[i] || BEATS.some(b => b.to === i) || GOODS.some(g => g.out === i) || recipesFor(i).length > 0 || isInvented(i) || !!readBuild(i);
const short = (i: string) => ITEMS[i].name.replace(/（.*）/, '');
const has = (s: Stock, need: Stock) => Object.entries(need).every(([i, n]) => (s[i] ?? 0) >= n);

const runName = (m: Mach, item: string) => `${MACHINES[m].name}で${short(item)}を作る`;
interface Way { need: Stock; tools: string[]; n: number; /** 1回の手間 */ ease?: number; job: (have: Stock) => Job }
/** その物の作り方の全部。have は、たたく数や道具の選び方に使う */
function waysOf(item: string, have: Stock, p: Place): Way[] {
  const l: Way[] = []; for (const m of p.mills ?? []) if (MAKES[m.mach] === item) { const k = Math.min(8, Math.max(2, have.iron_bloom ?? 0)), ways: [Stock, number][] = m.mach === 'grind' ? GRIST.map(g => [{ [g]: gristFor(g) }, 1]) : m.mach === 'saw' ? [[{ log: 1 }, 5]] : m.mach === 'pump' ? [[{ bark_container: 1 }, 1]] : [[{ iron_bloom: k, charcoal: 1 }, Math.max(1, Math.floor(k * 0.95))]]; for (const [need, n] of ways) l.push({ need, tools: [], n, ease: 0.2, job: () => ({ do: 'run', item, need, out: { [item]: n }, hot: false, sec: 0, name: runName(m.mach, item), mill: m.id }) }); }
  if (p.furnace) {
    for (const b of BEATS) if (b.to === item) { const k = Math.min(8, Math.max(b.key === 'wrought' ? 2 : 1, b.key === 'quench' ? 1 : have[b.from] ?? 0)), need = { ...b.need, [b.from]: k }, out = (h: Stock) => beaten(b, k, hammerIn(h)?.skill ?? 0.35); l.push({ need, tools: ['stone_anvil', 'hammer'], n: out(have), job: h => ({ do: 'beat', item, need, out: { [b.to]: out(h), ...b.back }, hot: true, sec: 9, name: b.name, key: b.key }) }); }
    for (const b of burnsFor(item, p)) l.push({ need: b.need, tools: b.gear, n: b.out[item], job: () => ({ do: 'smelt', item, need: b.need, out: b.out, hot: true, sec: 14, name: `${short(item)}を焼く`, key: b.key }) });
  }
  for (const g of GOODS) if (g.out === item && p.st?.includes(g.st)) l.push({ need: g.need, tools: g.tools ?? [], n: g.n, job: () => ({ do: 'make', item, need: { ...g.need }, out: { ...g.back, [g.out]: g.n }, hot: false, sec: Math.min(14, 5 + g.minutes / 6), name: `${short(item)}を作る`, st: g.st, saw: !!g.tools?.includes(SAW) }) });
  const inv = isInvented(item) ? recipeOf(read(item)!, have) : null; if (inv?.hot && !p.furnace) return l;
  for (const r of inv ? [inv.recipe] : readBuild(item) ? [buildRecipe(readBuild(item)!)] : recipesFor(item)) l.push({ need: r.need as Stock, tools: r.tools ?? [], n: r.n, job: h => ({ do: 'make', item, need: { ...r.need } as Stock, out: { [r.out]: r.n }, hot: !!inv?.hot, sec: Math.min(12, 4 + (suited(h, r).minutes ?? 10) / 10), name: `${recipeName(r)}を作る`, saw: !!r.tools?.includes(SAW as never) }) }); return l;
}
const owned = (t: string, have: Stock) => have[t] > 0 || !!TOOL_ROLES[t]?.(have), HARDSHIP: Record<Raw, number> = { gather: 1, wood: 2, draw: 2, mine: 3, hunt: 4, fish: 3 };
/** その物をそろえる手間。作れなければ Infinity */
function toil(item: string, n: number, have: Stock, p: Place, memo: Map<string, number>, depth: number): number {
  const m = n - (have[item] ?? 0); if (m <= 0) return 0; const old = memo.get(item); if (old !== undefined) return old * m; if (depth > 8) return Infinity; memo.set(item, Infinity); // 自分にもどる作り方は使わない
  const raw = rawOf(item); let best = raw ? HARDSHIP[raw] * m : Infinity; for (const w of waysOf(item, have, p)) best = Math.min(best, effort(w, have, p, memo, depth, Math.ceil(m / w.n))); memo.set(item, best / m); return best;
}
function effort(w: Way, have: Stock, p: Place, memo: Map<string, number>, depth: number, times = 1): number { let c = (w.ease ?? 0.5) * times; for (const t of w.tools) if (!owned(t, have)) c += toil(t, 1, have, p, memo, depth + 1); for (const [i, k] of Object.entries(w.need)) c += toil(i, k * times, have, p, memo, depth + 1); return c; }

/** item をあと n 個ふやすために、今できる次の1つ。いちばん手間の少ない作り方をたどる。作れなければ、何が足りないか */
export function nextFor(item: string, n: number, have: Stock, p: Place, seen: ReadonlySet<string> = new Set()): Step {
  // 機械に入っている分があれば、それを待って取る。足りない分だけ、材料を足す
  const due = p.mills?.find(m => m.due > 0 && MAKES[m.mach] === item); if (due) { if (due.due < n) { const s = nextFor(item, n - due.due, have, { ...p, mills: p.mills!.map(m => m === due ? { ...m, due: 0 } : m) }, seen); if ('need' in s) return s; } return { do: 'run', item, need: {}, out: { [item]: Math.min(n, due.due) }, hot: false, sec: 0, name: runName(due.mach, item), mill: due.id, n: 0 }; }
  const lack = (text: string, i = item): Lack => ({ do: 'lack', item: i, text }), hot = !!MIX[item] || BEATS.some(b => b.to === item), raw = rawOf(item); if (seen.has(item)) return lack(`${short(item)}が足りません`); const deep = new Set([...seen, item]);
  const cost = (w: Way) => { const memo = new Map<string, number>([...deep].map(i => [i, Infinity])); return effort(w, have, p, memo, 0, Math.ceil(n / w.n)); }, l = waysOf(item, have, p).map(w => ({ w, c: cost(w) })).filter(x => x.c < Infinity).sort((a, b) => a.c - b.c)[0];
  if (raw && (!l || HARDSHIP[raw] * n <= l.c)) return { do: raw, item, n }; if (l) { const t = l.w.tools.find(x => !owned(x, have)); if (t) return nextFor(t, 1, have, p, deep); for (const [i, k] of Object.entries(l.w.need)) { const m = k - (have[i] ?? 0); if (m > 0) return nextFor(i, m, have, p, deep); } const j = l.w.job(have); return j.do === 'run' ? { ...j, n } : j; }
  if (!p.furnace && (hot || (isInvented(item) && recipeOf(read(item)!, have).hot))) return lack('炉がありません。村に炉を建てると、精錬できます', 'furnace'); if (MIX[item] && !burnsFor(item, p).length) return lack(`${short(item)}には、もっと熱い火がいります。れんがの炉か、水車の送風機を用意してください`, 'heat');
  const desk = GOODS.find(g => g.out === item); if (desk && !p.st?.includes(desk.st)) return lack(`${short(item)}を作るには、「${HOUSES[desk.st].name}」がいります。工房に置いてください`, `st:${desk.st}`);
  const mach = (Object.keys(MAKES) as Mach[]).find(m => MAKES[m] === item); if (mach && p.broken?.includes(mach) && !waysOf(item, have, p).length) return lack(`${MACHINES[mach].name}が故障しています。直すと、また動きます`, 'mend');
  if (mach && !waysOf(item, have, p).length) return lack(`${short(item)}を作るには、水車で動く「${MACHINES[mach].name}」がいります`);
  // 材料のどれかが行き止まり。そのわけを返す
  for (const w of waysOf(item, have, p)) for (const i of [...w.tools.filter(t => !owned(t, have)), ...Object.keys(w.need).filter(k => w.need[k] > (have[k] ?? 0))]) if (!deep.has(i)) { const s = nextFor(i, 1, have, p, deep); if (s.do === 'lack') return s; } return lack(`${short(item)}は、仲間には用意できません。物置に入れてください`);
}
/** 元の材料から、その物ができるまでの道すじ。いちばん手間のかからない作り方で、主な材料だけをたどる */
export interface Hop { item: string; how: Raw | Job['do']; mach?: Mach; st?: string }
export function pathOf(item: string, p: Place, seen: ReadonlySet<string> = new Set()): Hop[] {
  const raw = rawOf(item), memo = () => new Map<string, number>([...seen, item].map(i => [i, Infinity])), l = seen.size > 7 ? undefined : waysOf(item, {}, p).map(w => ({ w, c: effort(w, {}, p, memo(), 0) })).filter(x => x.c < Infinity).sort((a, b) => a.c - b.c)[0]; if (raw && (!l || HARDSHIP[raw] <= l.c / l.w.n)) return [{ item, how: raw }]; if (!l) return [];
  const j = l.w.job({}), deep = new Set([...seen, item]), SIDE = ['dry_branch', 'charcoal', 'water_bark'], main = Object.entries(l.w.need).filter(([i]) => !deep.has(i) && !SIDE.includes(i)).sort((a, b) => (ITEMS[b[0]]?.massKg ?? 0) * b[1] - (ITEMS[a[0]]?.massKg ?? 0) * a[1])[0] ?? Object.entries(l.w.need).find(([i]) => !deep.has(i)), mill = p.mills?.find(m => m.id === j.mill)?.mach; return [...(main ? pathOf(main[0], p, deep) : []), { item, how: j.do, ...(mill && { mach: mill }), ...(j.st && { st: j.st }) }];
}
/** その場の材料で、本当にできるか（保存の瞬間に確かめる） */
export const doable = (j: Job, have: Stock) => has(have, j.need); export const knows = (key?: string) => !!key && key in BOOK; export { missing };

/** item を n 個作るのに、途中で product が何個いるか（手持ちは数えない、おおよその数） */
export function amountOf(item: string, n: number, product: string, p: Place, seen: ReadonlySet<string> = new Set()): number { if (item === product) return n; if (seen.has(item) || seen.size > 7 || rawOf(item)) return 0; const w = waysOf(item, {}, { ...p, mills: [] })[0], deep = new Set([...seen, item]); return w ? Object.entries(w.need).reduce((a, [i, k]) => a + amountOf(i, k * Math.ceil(n / w.n), product, p, deep), 0) : 0; }
