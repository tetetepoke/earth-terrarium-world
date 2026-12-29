// 自由な道具づくり（画面を使わない）。先の形・素材・反対側・柄・留め方を選ぶと、性質から強さやできることが決まる。
// 作った物の番号に組み合わせが全部入っている（iv_ と7文字）ので、物置・仲間・控えのどこへ行っても同じ道具になる
import { ITEMS, type ItemDef, type Recipe } from '@et/game/data';
import { DIGGERS, type Digger } from './dig-tools';
import { WEAPONS, type Weapon } from './weapons';

/** 素材。sharp：切れ味、tough：使える回数、heavy：重さ、work：土を掘る速さ。metal：炉のそばで作る。どれもゲームの決まり */
export interface Stuff { name: string; item: string; sharp: number; tough: number; heavy: number; work: number; metal?: true; color: number; era: Digger['era'] }
export const STUFF: Record<string, Stuff> = {
  s: { name: '石', item: 'stone', sharp: 0.5, tough: 40, heavy: 1, work: 1, color: 0x8c8f98, era: 'stone' },
  f: { name: 'チャート', item: 'flint', sharp: 0.8, tough: 24, heavy: 0.9, work: 0.9, color: 0x5b6d90, era: 'stone' },
  b: { name: '骨', item: 'bone', sharp: 0.55, tough: 35, heavy: 0.6, work: 0.8, color: 0xefe6d0, era: 'stone' },
  w: { name: '木', item: 'branch', sharp: 0.25, tough: 30, heavy: 0.4, work: 0.55, color: 0x7a5230, era: 'stone' },
  g: { name: 'ガラス', item: 'glass', sharp: 1.3, tough: 9, heavy: 0.8, work: 0.4, color: 0x8fd6dc, era: 'stone' },
  c: { name: '銅', item: 'copper_bar', sharp: 0.7, tough: 75, heavy: 1.2, work: 1.35, metal: true, color: 0xc8743c, era: 'bronze' },
  z: { name: '青銅', item: 'bronze_bar', sharp: 0.95, tough: 140, heavy: 1.2, work: 1.8, metal: true, color: 0xb08a3e, era: 'bronze' },
  i: { name: '鉄', item: 'iron_bar', sharp: 1.1, tough: 210, heavy: 1.1, work: 2.6, metal: true, color: 0x9aa3ad, era: 'iron' },
  t: { name: '鋼', item: 'steel_bar', sharp: 1.4, tough: 330, heavy: 1.1, work: 3.3, metal: true, color: 0xc9d3dc, era: 'iron' },
  o: { name: '金', item: 'gold_bar', sharp: 0.3, tough: 60, heavy: 2.2, work: 0.7, metal: true, color: 0xf2c53d, era: 'bronze' }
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
  d: { name: '円盤', icon: '🥏', n: 2, power: 16, verb: 'たたく', note: '遠くへ投げる' }
};
export const LENGTHS = [{ name: '短い', m: 0.32 }, { name: 'ふつう', m: 0.75 }, { name: '長い', m: 1.35 }] as const;
/** 柄：素材と、じょうぶさの倍率 */
export const HANDLES: Record<string, { name: string; item: string; hold: number; heavy: number; color: number; metal?: true }> = { w: { name: '木', item: 'branch', hold: 1, heavy: 0.3, color: 0x7a5230 }, b: { name: '骨', item: 'bone', hold: 1.15, heavy: 0.4, color: 0xefe6d0 }, c: { name: '銅', item: 'copper_bar', hold: 1.35, heavy: 0.9, color: 0xc8743c, metal: true }, i: { name: '鉄', item: 'iron_bar', hold: 1.8, heavy: 0.9, color: 0x7d868f, metal: true } };
export const BINDS: Record<string, { name: string; item: string; hold: number; color: number; metal?: true }> = { c: { name: 'ひも', item: 'cord', hold: 1, color: 0xcbb58a }, h: { name: '毛皮', item: 'hide', hold: 1.25, color: 0x8a5a3a }, z: { name: '青銅のびょう', item: 'bronze_bar', hold: 1.7, color: 0xb08a3e, metal: true }, i: { name: '鉄のびょう', item: 'iron_bar', hold: 2, color: 0x7d868f, metal: true } };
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
export interface Stats { damage: number; /** 1回の秒 */ sec: number; reach: number; uses: number; kg: number; /** 木を切る速さ（石斧が1、切れなければ0） */ chop: number; cut: number; /** 投げて届く距離 [m]。0なら投げない */ throwM: number; /** 掘る道具として */ dig: { power: number; rate: number; width: number } | null; /** 根や作物が多く取れる数 */ harvest: number; era: Digger['era'] }
const round = (x: number, k = 10) => Math.round(x * k) / k, ERAS: Digger['era'][] = ['stone', 'bronze', 'iron'];
export function statsOf(d: Design): Stats {
  const sides = [[d.head, d.stuff], ...(d.back ? [[d.back, d.backStuff]] : [])] as [string, string][], H = HANDLES[d.handle], L = LENGTHS[d.len].m, kg = sides.reduce((a, [s, m]) => a + SHAPES[s].n * STUFF[m].heavy * 0.45, 0) + H.heavy * (0.4 + L);
  const hit = ([s, m]: [string, string]) => SHAPES[s].power * (s === 'h' ? 0.35 + 0.65 * STUFF[m].heavy + 0.15 * STUFF[m].sharp : 0.5 + 0.55 * STUFF[m].sharp), has = (s: string) => sides.filter(x => x[0] === s).map(x => STUFF[x[1]]), of = (s: string, f: (m: Stuff) => number) => Math.max(0, ...has(s).map(f)), main = Math.max(...sides.map(hit)), all = sides.reduce((a, x) => a + hit(x), 0);
  const chop = of('a', m => m.sharp >= 0.5 ? m.sharp / 0.5 * 0.6 + 0.4 : 0), cut = Math.max(of('k', m => m.sharp), of('l', m => m.sharp), of('a', m => m.sharp * 0.6), of('p', m => m.sharp * 0.6), of('c', m => m.sharp * 0.7)), pick = has('m').filter(m => m.sharp >= 0.5 && m.tough >= 24)[0], spade = has('v')[0], easy = 0.75 + 0.25 * d.len;
  const rate = Math.max(spade ? 0.9 * spade.work : 0, pick ? 0.45 * pick.work : 0) * (0.85 + 0.15 * d.len);
  return { damage: Math.round((main + (all - main) * 0.25) * (0.9 + 0.12 * d.len)), sec: round(Math.max(0.3, Math.min(1.7, 0.26 + kg * 0.17 + d.len * 0.08)), 100), reach: round(0.4 + L * 0.75), uses: Math.max(4, Math.round(sides.reduce((a, [, m]) => a + STUFF[m].tough, 0) / sides.length * H.hold * BINDS[d.bind].hold * (d.back ? 0.9 : 1))), kg: round(kg), chop: round(chop), cut: cut >= 0.3 ? round(cut) : 0,
    throwM: Math.round(Math.max(has('p').length ? (12 + 5 * d.len) * Math.min(1, 2.2 / Math.max(1, kg)) : 0, has('d').length ? 27 * Math.min(1, 1.6 / Math.max(0.8, kg)) : 0)), dig: spade || pick ? { power: pick ? 2 : spade!.work > 0.5 ? 1 : 0, rate: round(rate, 100), width: round(1 + (spade ? 0.4 : 0) + Math.max(0, (spade ?? pick).work - 1) * 0.25) } : null, harvest: Math.round(Math.max(of('v', () => 2), of('c', m => 2 + (m.sharp > 0.9 ? 1 : 0)), of('m', () => 1)) * Math.min(1, easy)), era: ERAS[Math.max(...sides.map(([, m]) => ERAS.indexOf(STUFF[m].era)))] };
}
/** 要る物。金属を使うときは、炉のそばで、炭もいる */
export function recipeOf(d: Design): { recipe: Recipe; hot: boolean } {
  const need: Record<string, number> = {}, add = (i: string, n: number) => { need[i] = (need[i] ?? 0) + n; }; add(STUFF[d.stuff].item, SHAPES[d.head].n); if (d.back) add(STUFF[d.backStuff].item, SHAPES[d.back].n); add(HANDLES[d.handle].item, d.len === 2 ? 2 : 1); add(BINDS[d.bind].item, d.back && d.bind === 'c' ? 2 : 1);
  const hot = !!(STUFF[d.stuff].metal || (d.back && STUFF[d.backStuff].metal) || HANDLES[d.handle].metal || BINDS[d.bind].metal); if (hot) add('charcoal', 1); return { hot, recipe: { id: codeOf(d), out: codeOf(d), n: 1, need, tools: ['flake'], minutes: 30, note: '' } as unknown as Recipe };
}
/** できることを言葉で */
export function abilities(s: Stats): string[] { return [s.chop ? `🪓 木を切る（石斧の${s.chop}倍の速さ）` : '', s.cut ? '🔪 解体・樹皮はぎ' : '', s.dig ? `⛏️ ${s.dig.power > 1 ? '岩まで' : s.dig.power ? '粘土まで' : '土と砂を'}掘る（石のシャベルの${round(s.dig.rate / 0.9)}倍の速さ）` : '', s.throwM ? `🎯 ${s.throwM} m まで投げる` : '', s.harvest ? `🌾 根や作物が${s.harvest}つ多く取れる` : ''].filter(Boolean); }

// ---------- 名前と、番号からの読み出し ----------
let NAMES: Record<string, string> = {}; const defs = new Map<string, ItemDef>(), arms = new Map<string, Weapon>(), digs = new Map<string, Digger>();
export const cleanTool = (s: string) => [...s.replace(/[\u0000-\u001f<>&"'`]/g, '').trim()].slice(0, 12).join('');
export function setNames(n: Record<string, string>) { NAMES = { ...n }; defs.clear(); digs.clear(); }
const iconOf = (d: Design) => SHAPES[d.head].icon;
function def(id: string): ItemDef | undefined {
  let o = defs.get(id); if (o) return o; const d = read(id); if (!d) return undefined; const s = statsOf(d), name = NAMES[id] || plainName(d); defs.set(id, o = { id, atlasId: '', category: s.dig && !s.chop && !['l', 'p', 'h', 'd', 'k'].includes(d.head) ? 'tool' : 'weapon', name, icon: iconOf(d), massKg: s.kg, holdM: LENGTHS[d.len].m + 0.25, durability: s.uses, tool: { reach: s.reach, damage: s.damage, chop: s.chop, cut: s.cut }, note: `自分で考えた道具：${plainName(d)}` } as unknown as ItemDef); return o;
}
function weapon(id: string): Weapon | undefined { let o = arms.get(id); if (o) return o; const d = read(id); if (!d) return undefined; const s = statsOf(d); arms.set(id, o = { verb: SHAPES[d.head].verb, sec: s.sec, ...(s.throwM && { shoot: { ammo: id, range: s.throwM, damage: Math.round(s.damage * 1.25), speed: 23, verb: 'を投げる' } }), ...((d.head === 'k' || d.back === 'k') && { sneak: 3 }) }); return o; }
function digger(id: string): Digger | undefined { let o = digs.get(id); if (o) return o; const d = read(id), s = d && statsOf(d); if (!d || !s?.dig) return undefined; digs.set(id, o = { name: def(id)!.name, icon: iconOf(d), width: s.dig.width, depth: round(0.36 + 0.08 * ERAS.indexOf(s.era), 100), sec: Math.min(1.3, s.sec), power: s.dig.power, rate: s.dig.rate, era: s.era, ready: true }); return o; }
/** 決まった一覧に無い番号だけ、組み合わせから作る。一覧を数えるときには出てこない */
const extend = (o: object, f: (id: string) => unknown) => Object.setPrototypeOf(o, new Proxy(Object.create(Object.prototype), { get: (t, k) => typeof k === 'string' && k.startsWith('iv_') ? f(k) : Reflect.get(t, k), has: (t, k) => typeof k === 'string' && k.startsWith('iv_') ? !!f(k) : Reflect.has(t, k) }));
extend(ITEMS, def); extend(WEAPONS, weapon); extend(DIGGERS, digger);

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
