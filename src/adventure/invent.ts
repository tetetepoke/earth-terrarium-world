// 自由な道具づくり（画面を使わない）。先の形・素材・反対側・柄・留め方を選ぶと、性質から強さやできることが決まる。
// 作った物の番号に組み合わせが全部入っている（iv_ と7文字）ので、物置・仲間・控えのどこへ行っても同じ道具になる
import { ITEMS, type ItemDef, type Recipe } from '@et/game/data';
import { DIGGERS, type Digger } from './dig-tools';
import { WEAPONS, type Weapon } from './weapons';

/** 素材。sharp：切れ味、tough：使える回数、heavy：重さ、work：土を掘る速さ。metal：炉のそばで作る。ここまではゲームの決まり。
 *  hv 硬さ（ビッカース硬さの概数）、dens 密度 [g/cm³]、heat とける・使えなくなる温度 [℃]、STIFF 曲がりにくさは、実際の物の性質。
 *  form 形の作り方、bite 固い鉱脈を割る力（1〜4）、forge 熱い金属をたたく槌としての力（0は使えない） */
export type Form = 'knap' | 'carve' | 'cast' | 'forge';
export interface Stuff { name: string; item: string; sharp: number; tough: number; heavy: number; work: number; metal?: true; color: number; era: Digger['era']; hv: number; dens: number; heat: number; form: Form; bite: number; forge: number }
export const FORMS: Record<Form, string> = { knap: '打ち割って作る', carve: 'けずって作る', cast: 'とかして型に流す', forge: '熱してたたく' };
export const STUFF: Record<string, Stuff> = {
  s: { name: '石', item: 'stone', sharp: 0.5, tough: 40, heavy: 1, work: 1, color: 0x8c8f98, era: 'stone', hv: 600, dens: 2.7, heat: 1100, form: 'knap', bite: 1.5, forge: 0.3 },
  f: { name: 'チャート', item: 'flint', sharp: 0.8, tough: 24, heavy: 0.9, work: 0.9, color: 0x5b6d90, era: 'stone', hv: 1000, dens: 2.6, heat: 500, form: 'knap', bite: 1.6, forge: 0 },
  q: { name: '石英', item: 'quartz', sharp: 0.75, tough: 16, heavy: 0.9, work: 0.8, color: 0xe9eaf2, era: 'stone', hv: 1100, dens: 2.65, heat: 570, form: 'knap', bite: 1.6, forge: 0 },
  b: { name: '骨', item: 'bone', sharp: 0.55, tough: 35, heavy: 0.6, work: 0.8, color: 0xefe6d0, era: 'stone', hv: 40, dens: 1.9, heat: 300, form: 'carve', bite: 1, forge: 0 },
  w: { name: '木', item: 'branch', sharp: 0.25, tough: 30, heavy: 0.4, work: 0.55, color: 0x7a5230, era: 'stone', hv: 4, dens: 0.7, heat: 250, form: 'carve', bite: 0.5, forge: 0 },
  g: { name: 'ガラス', item: 'glass', sharp: 1.3, tough: 9, heavy: 0.8, work: 0.4, color: 0x8fd6dc, era: 'stone', hv: 550, dens: 2.5, heat: 700, form: 'cast', bite: 0.5, forge: 0 },
  n: { name: 'スズ', item: 'tin_bar', sharp: 0.2, tough: 22, heavy: 1.1, work: 0.35, metal: true, color: 0xd8dade, era: 'stone', hv: 8, dens: 7.3, heat: 232, form: 'cast', bite: 0.4, forge: 0 },
  p: { name: '鉛', item: 'lead_bar', sharp: 0.15, tough: 48, heavy: 1.75, work: 0.3, metal: true, color: 0x6f7684, era: 'stone', hv: 5, dens: 11.3, heat: 327, form: 'cast', bite: 0.4, forge: 0 },
  v: { name: '銀', item: 'silver_bar', sharp: 0.45, tough: 58, heavy: 1.55, work: 0.7, metal: true, color: 0xe4e8ee, era: 'bronze', hv: 60, dens: 10.5, heat: 962, form: 'cast', bite: 0.9, forge: 0 },
  o: { name: '金', item: 'gold_bar', sharp: 0.3, tough: 60, heavy: 2.2, work: 0.7, metal: true, color: 0xf2c53d, era: 'bronze', hv: 30, dens: 19.3, heat: 1064, form: 'cast', bite: 0.7, forge: 0 },
  c: { name: '銅', item: 'copper_bar', sharp: 0.7, tough: 75, heavy: 1.2, work: 1.35, metal: true, color: 0xc8743c, era: 'bronze', hv: 100, dens: 8.9, heat: 1085, form: 'cast', bite: 1.6, forge: 0.3 },
  y: { name: '黄銅', item: 'brass_bar', sharp: 0.8, tough: 112, heavy: 1.15, work: 1.5, metal: true, color: 0xd9b24a, era: 'bronze', hv: 150, dens: 8.5, heat: 930, form: 'cast', bite: 1.9, forge: 0.4 },
  z: { name: '青銅', item: 'bronze_bar', sharp: 0.95, tough: 140, heavy: 1.2, work: 1.8, metal: true, color: 0xb08a3e, era: 'bronze', hv: 200, dens: 8.8, heat: 1000, form: 'cast', bite: 2.2, forge: 0.55 },
  i: { name: '鉄', item: 'iron_bar', sharp: 0.9, tough: 230, heavy: 1.1, work: 2.6, metal: true, color: 0x9aa3ad, era: 'iron', hv: 130, dens: 7.9, heat: 1538, form: 'forge', bite: 2.3, forge: 0.8 },
  k: { name: '鋳鉄', item: 'cast_iron', sharp: 1, tough: 85, heavy: 1.15, work: 2.3, metal: true, color: 0x55585f, era: 'iron', hv: 400, dens: 7.2, heat: 1150, form: 'cast', bite: 2.8, forge: 0.75 },
  t: { name: '鋼', item: 'steel_bar', sharp: 1.4, tough: 330, heavy: 1.1, work: 3.3, metal: true, color: 0xc9d3dc, era: 'iron', hv: 270, dens: 7.8, heat: 1470, form: 'forge', bite: 3.4, forge: 0.9 },
  u: { name: '焼き入れ鋼', item: 'hard_steel', sharp: 1.65, tough: 250, heavy: 1.1, work: 3.6, metal: true, color: 0xaebccb, era: 'iron', hv: 750, dens: 7.8, heat: 200, form: 'forge', bite: 4, forge: 0 }
};
/** 曲がりにくさ（ヤング率の概数）[GPa]。土に押しこむ刃や、うすいのこぎりで効く */
export const STIFF: Record<string, number> = { s: 60, f: 70, q: 75, b: 18, w: 11, g: 70, n: 50, p: 16, v: 80, o: 78, c: 120, y: 105, z: 110, i: 200, k: 150, t: 205, u: 205 };
/** なぜその性能になるか。hv・dens・STIFF から言えることだけを書く */
export const WHY_STUFF: Record<string, string> = {
  s: '割るとするどいが、欠けやすい。刃がすぐ丸くなる', f: 'とてもかたく、割れ口がするどい。ぶつけると欠ける', q: 'かたいが、割れ方がそろわない', b: 'やわらかいが、ねばりがあって折れにくい', w: '軽いが、刃にはならない', g: '割れ口は、どの金属よりするどい。1度ぶつけると割れる', n: 'つめで傷がつくほど、やわらかい', p: '重いが、とてもやわらかい', v: 'やわらかく、刃がすぐつぶれる', o: 'いちばん重いが、やわらかい', c: 'たたくと少しかたくなる。刃はすぐ曲がるが、たたいて直せる', y: '銅よりかたい。力がかかり続けると割れることがある', z: 'たたいた刃は、ただの鉄（錬鉄）よりかたい。型でうすい刃も作れる', i: '刃のかたさは青銅に負けるが、2倍近く曲がりにくく、折れない。鉱石が多くの土地にある', k: 'かたいが、もろくて、たたけない', t: 'かたさと、ねばりの両方がある', u: 'いちばんかたい。火で200℃をこえると、やわらかくなる'
};
export interface Shape { name: string; icon: string; /** 要る素材の数 */ n: number; power: number; verb: string; note: string }
export const SHAPES: Record<string, Shape> = {
  a: { name: '斧', icon: '🪓', n: 2, power: 17, verb: 'たたき切る', note: '木を切り倒せる' },
  k: { name: '小刀', icon: '🔪', n: 1, power: 12, verb: '切る', note: '解体や樹皮はぎに。しゃがんで不意を突くと強い' },
  l: { name: '剣', icon: '🗡️', n: 3, power: 30, verb: '切りつける', note: '近くで強い。解体もできる' },
  p: { name: '槍', icon: '🔱', n: 1, power: 23, verb: '突く', note: '投げられる。柄が長いほど届く' },
  h: { name: '槌', icon: '🔨', n: 3, power: 27, verb: 'たたきつける', note: '重い素材ほど強く、遅い' },
  m: { name: 'つるはし', icon: '⛏️', n: 2, power: 15, verb: 'たたく', note: '岩まで掘れる（かたい素材のとき）' },
  v: { name: 'シャベル', icon: '🪏', n: 2, power: 10, verb: 'たたく', note: '土を早く掘る' },
  c: { name: 'かま', icon: '🌾', n: 2, power: 13, verb: 'かる', note: '根や作物が多く取れる' },
  e: { name: 'たがね', icon: '📌', n: 1, power: 9, verb: '突く', note: '鉱石をくだかずに取れる。つるはしの反対側に付けると、固い鉱脈に強くなる' },
  d: { name: '円盤', icon: '🥏', n: 2, power: 16, verb: 'たたく', note: '遠くへ投げる' },
  w: { name: '鍬', icon: '🧑‍🌾', n: 2, power: 12, verb: 'たたく', note: '土を広くほぐす。整地と、作物の収穫に向く' },
  n: { name: 'のこぎり', icon: '🪚', n: 1, power: 8, verb: '切る', note: '丸太から、むだなく板をひく。金属か、かたい石がいる' },
  b: { name: '包丁', icon: '🍳', n: 1, power: 11, verb: '切る', note: '解体で、肉や毛皮を取り残しにくい' }
};
export const LENGTHS = [{ name: '短い', m: 0.32 }, { name: 'ふつう', m: 0.75 }, { name: '長い', m: 1.35 }] as const;
/** 柄：素材と、じょうぶさの倍率 */
export const HANDLES: Record<string, { name: string; item: string; hold: number; heavy: number; color: number; metal?: true }> = { w: { name: '木', item: 'branch', hold: 1, heavy: 0.3, color: 0x7a5230 }, b: { name: '骨', item: 'bone', hold: 1.15, heavy: 0.4, color: 0xefe6d0 }, c: { name: '銅', item: 'copper_bar', hold: 1.35, heavy: 0.9, color: 0xc8743c, metal: true }, i: { name: '鉄', item: 'iron_bar', hold: 1.8, heavy: 0.9, color: 0x7d868f, metal: true } };
export const BINDS: Record<string, { name: string; item: string; hold: number; color: number; metal?: true }> = { c: { name: 'ひも', item: 'cord', hold: 1, color: 0xcbb58a }, h: { name: '毛皮', item: 'hide', hold: 1.25, color: 0x8a5a3a }, b: { name: 'アスファルト', item: 'bitumen', hold: 1.45, color: 0x1b191f }, z: { name: '青銅のびょう', item: 'bronze_bar', hold: 1.7, color: 0xb08a3e, metal: true }, i: { name: '鉄のびょう', item: 'iron_bar', hold: 2, color: 0x7d868f, metal: true } };
export interface Design { head: string; stuff: string; /** 反対側。無ければ null */ back: string | null; backStuff: string; len: 0 | 1 | 2; handle: string; bind: string }
export const isInvented = (id: string | null | undefined): id is string => !!id && id.startsWith('iv_') && !!read(id);
export const codeOf = (d: Design) => `iv_${d.head}${d.stuff}${d.back ? d.back + d.backStuff : '00'}${d.len}${d.handle}${d.bind}`;
const own = (o: object, k: string) => Object.prototype.hasOwnProperty.call(o, k);
export function read(id: string): Design | null {
  const m = /^iv_([a-z])([a-z])(00|[a-z]{2})([012])([a-z])([a-z])$/.exec(id); if (!m) return null; const [, head, stuff, b, l, handle, bind] = m, back = b === '00' ? null : b[0], backStuff = back ? b[1] : stuff;
  return own(SHAPES, head) && own(STUFF, stuff) && (!back || (own(SHAPES, back) && own(STUFF, backStuff))) && own(HANDLES, handle) && own(BINDS, bind) ? { head, stuff, back, backStuff, len: +l as 0 | 1 | 2, handle, bind } : null;
}
/** はじめの名前 */
export const plainName = (d: Design) => `${STUFF[d.stuff].name}の${d.len === 1 ? '' : LENGTHS[d.len].name}${SHAPES[d.head].name}${d.back ? `＋${d.backStuff === d.stuff ? '' : `${STUFF[d.backStuff].name}の`}${SHAPES[d.back].name}` : ''}`;
export interface Stats { damage: number; /** 1回の秒 */ sec: number; reach: number; uses: number; kg: number; /** 木を切る速さ（石斧が1、切れなければ0） */ chop: number; cut: number; /** 投げて届く距離 [m]。0なら投げない */ throwM: number; /** 掘る道具として */ dig: { power: number; rate: number; width: number } | null; /** 固い鉱脈を割る力 */ bite: number; /** のこぎりとしての良さ。0なら、ひけない */ saw: number; /** 解体で、肉と毛皮が多く取れる割合 */ trim: number; /** 根や作物が多く取れる数 */ harvest: number; era: Digger['era'] }
const round = (x: number, k = 10) => Math.round(x * k) / k, ERAS: Digger['era'][] = ['stone', 'bronze', 'iron'];
export function statsOf(d: Design): Stats {
  const sides = [[d.head, d.stuff], ...(d.back ? [[d.back, d.backStuff]] : [])] as [string, string][], H = HANDLES[d.handle], L = LENGTHS[d.len].m, kg = sides.reduce((a, [s, m]) => a + SHAPES[s].n * STUFF[m].heavy * 0.45, 0) + H.heavy * (0.4 + L);
  const hit = ([s, m]: [string, string]) => SHAPES[s].power * (s === 'h' ? 0.35 + 0.65 * STUFF[m].heavy + 0.15 * STUFF[m].sharp : 0.5 + 0.55 * STUFF[m].sharp), has = (s: string) => sides.filter(x => x[0] === s).map(x => STUFF[x[1]]), of = (s: string, f: (m: Stuff) => number) => Math.max(0, ...has(s).map(f)), main = Math.max(...sides.map(hit)), all = sides.reduce((a, x) => a + hit(x), 0);
  const chop = of('a', m => m.sharp >= 0.5 ? m.sharp / 0.5 * 0.6 + 0.4 : 0), cut = Math.max(of('k', m => m.sharp), of('l', m => m.sharp), of('a', m => m.sharp * 0.6), of('p', m => m.sharp * 0.6), of('c', m => m.sharp * 0.7), of('b', m => m.sharp)), chisel = has('e').filter(m => m.bite >= 1.5)[0], pick = has('m').filter(m => m.sharp >= 0.5 && m.tough >= 24)[0], spade = has('v')[0], hoe = has('w')[0], saw = Math.max(0, ...sides.filter(([s, m]) => s === 'n' && STUFF[m].sharp >= 0.7 && STUFF[m].tough >= 20).map(([, m]) => STUFF[m].sharp * (STUFF[m].metal ? 1 : 0.4) * Math.sqrt(STIFF[m] / 110))), easy = 0.75 + 0.25 * d.len;
  const rate = Math.max(spade ? 0.9 * spade.work : 0, hoe ? 0.75 * hoe.work : 0, pick ? 0.45 * pick.work : 0, chisel ? 0.22 * chisel.work : 0) * (0.85 + 0.15 * d.len);
  return { damage: Math.round((main + (all - main) * 0.25) * (0.9 + 0.12 * d.len)), sec: round(Math.max(0.3, Math.min(1.7, 0.26 + kg * 0.17 + d.len * 0.08)), 100), reach: round(0.4 + L * 0.75), uses: Math.max(4, Math.round(sides.reduce((a, [, m]) => a + STUFF[m].tough, 0) / sides.length * H.hold * BINDS[d.bind].hold * (d.back ? 0.9 : 1))), kg: round(kg), chop: round(chop, 100), cut: cut >= 0.3 ? round(cut) : 0,
    throwM: Math.round(Math.max(has('p').length ? (12 + 5 * d.len) * Math.min(1, 2.2 / Math.max(1, kg)) : 0, has('d').length ? 27 * Math.min(1, 1.6 / Math.max(0.8, kg)) : 0)), bite: round(Math.max(pick?.bite ?? 0, chisel ? chisel.bite * 0.85 : 0, spade ? 1 : 0) + (pick && chisel ? chisel.bite * 0.35 : 0)), saw: round(saw), trim: Math.min(0.25, Math.round(of('b', m => Math.max(0, m.sharp - 0.4) * 0.3) * 100) / 100), dig: spade || pick || chisel || hoe ? { power: pick || chisel ? 2 : (spade ?? hoe)!.work > 0.5 ? 1 : 0, rate: round(rate, 100), width: round((pick || spade || hoe ? 1 : 0.8) + (hoe ? 0.7 : spade ? 0.4 : 0) + Math.max(0, (spade ?? hoe ?? pick ?? chisel).work - 1) * 0.25) } : null, harvest: Math.round(Math.max(of('v', () => 2), of('w', m => 2 + (m.work > 1.2 ? 1 : 0)), of('c', m => 2 + (m.sharp > 0.9 ? 1 : 0)), of('m', () => 1)) * Math.min(1, easy)), era: ERAS[Math.max(...sides.map(([, m]) => ERAS.indexOf(STUFF[m].era)))] };
}
/** 要る物。金属を使うときは、炉のそばで、炭もいる。型に流す金属は「るつぼ」と「鋳型」、たたく金属は「金床」と「ハンマー」がいる。
 *  pool：使える物の数。金床とハンマーを、持っている物から選ぶ */
export function recipeOf(d: Design, pool: Record<string, number> = {}): { recipe: Recipe; hot: boolean; forms: Form[] } {
  const need: Record<string, number> = {}, add = (i: string, n: number) => { need[i] = (need[i] ?? 0) + n; }; add(STUFF[d.stuff].item, SHAPES[d.head].n); if (d.back) add(STUFF[d.backStuff].item, SHAPES[d.back].n); add(HANDLES[d.handle].item, d.len === 2 ? 2 : 1); add(BINDS[d.bind].item, d.back && d.bind === 'c' ? 2 : 1);
  const heads = [STUFF[d.stuff], ...(d.back ? [STUFF[d.backStuff]] : [])].filter(m => m.metal), forms = [...new Set(heads.map((m): Form => m.item === 'copper_bar' && !(pool.crucible > 0 && pool.mould > 0) ? 'forge' : m.form))], hot = !!(heads.length || HANDLES[d.handle].metal || BINDS[d.bind].metal); if (hot) add('charcoal', 1);
  const hammer = pool.hammer > 0 ? 'hammer' : Object.keys(pool).find(i => { const x = pool[i] > 0 && i.startsWith('iv_') ? read(i) : null; return x && ((x.head === 'h' && STUFF[x.stuff].forge > 0) || (x.back === 'h' && STUFF[x.backStuff].forge > 0)); }) ?? 'hammer';
  return { hot, forms, recipe: { id: codeOf(d), out: codeOf(d), n: 1, need, tools: ['flake', ...(forms.includes('cast') ? ['crucible', 'mould'] : []), ...(forms.includes('forge') ? [pool.iron_anvil > 0 ? 'iron_anvil' : 'stone_anvil', hammer] : [])], minutes: 30, note: '' } as unknown as Recipe };
}
/** 鉱石をくだかずに取れる割合。hard：鉱脈の掘りにくさ 1〜4 */
export const yieldOf = (bite: number, hard: number) => Math.max(0.2, Math.min(1, (bite / hard) ** 1.2));
const wins = (bite: number) => `10個のうち約${Math.round(yieldOf(bite, 3) * 10)}個`;
/** できることを言葉で */
export function abilities(s: Stats): string[] { return [s.chop ? `🪓 木を切る（石斧の${s.chop}倍の速さ）` : '', s.saw ? '🪚 丸太から板をひく（割るより2倍以上取れる）' : '', s.cut ? `🔪 解体・樹皮はぎ${s.trim ? `（肉と毛皮が約${Math.round(s.trim * 100)}%多く取れる）` : ''}` : '', s.dig ? `⛏️ ${s.dig.power > 1 ? '岩まで' : s.dig.power ? '粘土まで' : '土と砂を'}掘る（石のシャベルの${round(s.dig.rate / 0.9)}倍の速さ）` : '', s.bite >= 1.5 ? `💎 固い鉱脈から取れる鉱石：${wins(s.bite)}` : '', s.throwM ? `🎯 ${s.throwM} m まで投げる` : '', s.harvest ? `🌾 根や作物が${s.harvest}つ多く取れる` : ''].filter(Boolean); }

// ---------- 名前と、番号からの読み出し ----------
let NAMES: Record<string, string> = {}; const defs = new Map<string, ItemDef>(), arms = new Map<string, Weapon>(), digs = new Map<string, Digger>();
export const cleanTool = (s: string) => [...s.replace(/[\u0000-\u001f<>&"'`]/g, '').trim()].slice(0, 12).join('');
export function setNames(n: Record<string, string>) { NAMES = { ...n }; defs.clear(); digs.clear(); }
const iconOf = (d: Design) => SHAPES[d.head].icon;
function def(id: string): ItemDef | undefined {
  let o = defs.get(id); if (o) return o; const d = read(id); if (!d) return undefined; const s = statsOf(d), name = NAMES[id] || plainName(d); defs.set(id, o = { id, atlasId: '', category: s.dig && !s.chop && !['l', 'p', 'h', 'd', 'k'].includes(d.head) || d.head === 'n' ? 'tool' : 'weapon', name, icon: iconOf(d), massKg: s.kg, holdM: LENGTHS[d.len].m + 0.25, durability: s.uses, tool: { reach: s.reach, damage: s.damage, chop: s.chop, cut: s.cut }, note: `自分で考えた道具：${plainName(d)}` } as unknown as ItemDef); return o;
}
function weapon(id: string): Weapon | undefined { let o = arms.get(id); if (o) return o; const d = read(id); if (!d) return undefined; const s = statsOf(d); arms.set(id, o = { verb: SHAPES[d.head].verb, sec: s.sec, ...(s.throwM && { shoot: { ammo: id, range: s.throwM, damage: Math.round(s.damage * 1.25), speed: 23, verb: 'を投げる' } }), ...((['k', 'b'].includes(d.head) || d.back === 'k') && { sneak: 3 }) }); return o; }
function digger(id: string): Digger | undefined { let o = digs.get(id); if (o) return o; const d = read(id), s = d && statsOf(d); if (!d || !s?.dig) return undefined; digs.set(id, o = { name: def(id)!.name, icon: iconOf(d), width: s.dig.width, depth: round(0.36 + 0.08 * ERAS.indexOf(s.era), 100), sec: Math.min(1.3, s.sec), power: s.dig.power, rate: s.dig.rate, era: s.era, ready: true, bite: s.bite }); return o; }
/** 決まった一覧に無い番号だけ、組み合わせから作る。一覧を数えるときには出てこない */
export const extend = (o: object, head: string, f: (id: string) => unknown) => Object.setPrototypeOf(o, new Proxy(Object.create(Object.getPrototypeOf(o)), { get: (t, k) => typeof k === 'string' && k.startsWith(head) ? f(k) : Reflect.get(t, k), has: (t, k) => typeof k === 'string' && k.startsWith(head) ? !!f(k) : Reflect.has(t, k) }));
extend(ITEMS, 'iv_', def); extend(WEAPONS, 'iv_', weapon); extend(DIGGERS, 'iv_', digger);

// ---------- 道具の役目 ----------
const made = (items: Record<string, number>) => Object.keys(items).filter(i => items[i] > 0 && isInvented(i));
/** 木を切れる道具か。chopOf：石斧の何倍か */
export const chopOf = (id: string | null | undefined): number => id === 'stone_axe' ? 1 : isInvented(id) ? statsOf(read(id)!).chop : 0;
export const isAxe = (id: string | null | undefined): id is string => chopOf(id) > 0;
export const axeIn = (items: Record<string, number>): string | null => [...(items.stone_axe > 0 ? ['stone_axe'] : []), ...made(items).filter(isAxe)].sort((a, b) => chopOf(b) - chopOf(a))[0] ?? null;
/** 解体や樹皮はぎに使う刃物。安い物から使う */
export const bladeIn = (items: Record<string, number>): string | null => ['flake', 'stone_axe', 'spear'].find(i => items[i] > 0) ?? made(items).find(i => ITEMS[i].tool!.cut > 0) ?? null;
export const harvestOf = (id: string) => { const d = read(id); return d ? statsOf(d).harvest : 0; };
export const inventedIn = made;
/** のこぎり。良い物から */
export const sawIn = (items: Record<string, number>): string | null => made(items).map(i => [i, statsOf(read(i)!).saw] as const).filter(x => x[1] > 0).sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
/** 解体で多く取れる割合と、その道具 */
export const trimIn = (items: Record<string, number>): { id: string; trim: number } | null => made(items).map(id => ({ id, trim: statsOf(read(id)!).trim })).filter(x => x.trim > 0).sort((a, b) => b.trim - a.trim)[0] ?? null;
