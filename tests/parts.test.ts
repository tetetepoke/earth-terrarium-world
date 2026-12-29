import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it } from 'vitest';
import { ALL_SPECIES } from '@et/game/catalog';
import { ITEMS } from '@et/game/data';
import ids from '../data/ids.json';
import { allItems } from '../src/atlas/items';
import { TOOLS_TO_MAKE, craft, craftAtBench, holdable, missing, suited } from '../src/adventure/craft';
import { Camp } from '../src/adventure/camp';
import { butcher } from '../src/adventure/hunt';
import { STIFF, STUFF, WHY_STUFF, codeOf, sawIn, statsOf, trimIn, type Design } from '../src/adventure/invent';
import { builtShape } from '../src/adventure/invent-view';
import { CARRY, capOf, cartOf, loadOf } from '../src/adventure/orders';
import { PARTS, PART_RECIPES, SAW, buildCode, buildRecipe, builtName, deeperBy, emptyBuild, haulOf, isBuilt, readBuild, worksOf, type Build } from '../src/adventure/parts';
import { useText } from '../src/adventure/uses';
import { provisional } from '../src/world/ids';
import { validBag, WorldStore } from '../src/world/store';
import type { Fellow } from '../src/adventure/folk-save';
const open = async () => { const s = new WorldStore(); await s.open(); return s; }, D = (x: Partial<Design> = {}): Design => ({ head: 'a', stuff: 's', back: null, backStuff: 's', len: 1, handle: 'w', bind: 'c', ...x }), B = (x: Partial<Build>): Build => ({ ...emptyBuild(), ...x });
beforeEach(() => { (globalThis as { indexedDB: IDBFactory }).indexedDB = new IDBFactory(); });

describe('金属の道具と素材の差', () => {
  it('どの素材にも、性質と、性能のわけがある。ただの鉄は青銅よりやわらかい', () => {
    for (const k of Object.keys(STUFF)) { expect(STIFF[k], k).toBeGreaterThan(0); expect(WHY_STUFF[k], k).toBeTruthy(); }
    const c = (stuff: string) => statsOf(D({ stuff })); expect(STUFF.i.hv).toBeLessThan(STUFF.z.hv); expect(c('i').chop).toBeLessThan(c('z').chop); expect(c('i').uses).toBeGreaterThan(c('z').uses); expect(c('t').chop).toBeGreaterThan(c('z').chop); expect(c('z').chop).toBeGreaterThan(c('c').chop); expect(c('u').chop).toBeGreaterThan(c('t').chop);
  });
  it('鍬・のこぎり・包丁は、それぞれの役目を持つ', async () => {
    const hoe = statsOf(D({ head: 'w', stuff: 'i' })), spade = statsOf(D({ head: 'v', stuff: 'i' })); expect(hoe.dig!.width).toBeGreaterThan(spade.dig!.width); expect(hoe.dig!.rate).toBeLessThan(spade.dig!.rate); expect(hoe.harvest).toBe(3);
    const saw = (stuff: string) => statsOf(D({ head: 'n', stuff })).saw; expect(saw('w')).toBe(0); expect(saw('p')).toBe(0); expect(saw('c')).toBeGreaterThan(0); expect(saw('t')).toBeGreaterThan(saw('z')); expect(saw('i')).toBeGreaterThan(saw('c')); const a = codeOf(D({ head: 'n', stuff: 'c' })), b = codeOf(D({ head: 'n', stuff: 't' })); expect(sawIn({ [a]: 1, [b]: 1 })).toBe(b);
    const knife = codeOf(D({ head: 'b', stuff: 't' })), sp = ALL_SPECIES.find(x => (x.yields.raw_meat ?? 0) >= 8)!, plain = await open(); await plain.change(h => { h.items.flake = 1; return []; }); const x = await butcher(plain, sp); (globalThis as { indexedDB: IDBFactory }).indexedDB = new IDBFactory(); const s = await open(); await s.change(h => { h.items[knife] = 1; h.items.flake = 1; return []; }); const y = await butcher(s, sp), meat = (r: typeof x) => r!.items.find(i => i[0] === 'raw_meat')![1]; expect(meat(y)).toBeGreaterThan(meat(x)); expect(meat(y)).toBeLessThanOrEqual(meat(x) * 1.25); expect(s.bag.flake).toBe(1); expect(trimIn({ flake: 1 })).toBeNull();
  });
  it('決まった道具の代わりに、発明した道具で作れる', async () => {
    const axe = codeOf(D({ stuff: 'z' })), maul = codeOf(D({ head: 'h', stuff: 'i' })), r = PART_RECIPES.find(q => q.id === 'board_split')!, s = await open(); expect(missing({ log: 1, stone_axe: 1, hammer: 1 }, r)).toEqual([]); expect(missing({ log: 1, [axe]: 1 }, r).length).toBeGreaterThan(0); expect(suited({ [axe]: 1, [maul]: 1 }, r).tools).toEqual([axe, maul]);
    await s.change(h => { Object.assign(h.items, { log: 1, [axe]: 1, [maul]: 1 }); return []; }); expect((await craft(s, r)).ok).toBe(true); expect(s.bag).toEqual({ board: 2, [axe]: 1, [maul]: 1 }); const saw = PART_RECIPES.find(q => q.id === 'board_saw')!; expect(saw.tools).toEqual([SAW]); expect(missing({ log: 1, [codeOf(D({ head: 'n', stuff: 'i' }))]: 1 }, saw)).toEqual([]);
  });
});
describe('部品', () => {
  it('材料より重い部品はできない。どれも作り方と使い道があり、番号は暫定', () => {
    for (const r of PART_RECIPES) { const kg = Object.entries(r.need).filter(([i]) => i !== 'charcoal').reduce((a, [i, n]) => a + ITEMS[i].massKg * n!, 0); expect(ITEMS[r.out].massKg * r.n, r.id).toBeLessThanOrEqual(kg + 1e-9); expect(TOOLS_TO_MAKE).toContain(r); }
    for (const p of PARTS) { expect(PART_RECIPES.some(r => r.out === p), p).toBe(true); expect(useText(p)).toContain('組み立てる'); expect(provisional(ITEMS[p].atlasId), p).toBe(true); }
    expect(PART_RECIPES.filter(r => r.out === 'nail').length).toBe(4); expect(PART_RECIPES.some(r => r.out === 'wheel' && !r.need.nail)).toBe(true); // 金属がなくても車輪は作れる
  });
  it('番号：今までの番号は変わらず、重なりもない。確認待ちの物だけが暫定で、図鑑にもそう出る', () => {
    const l = ids.issued as { id: string; name: string; status?: string; basis?: string }[]; expect(new Set(l.map(x => x.id)).size).toBe(l.length); for (const x of l) expect(x.status === 'provisional', x.id).toBe(/図鑑側の確認待ち/.test(x.basis ?? '')); for (const [i, n] of [['M00001', '石'], ['M00014', '孔雀石（銅鉱石）'], ['R00021', '青銅'], ['T00013', '鉄の金床'], ['E00029', '銅']]) expect(l.find(x => x.id === i)?.name).toBe(n);
    const all = allItems(); expect(new Set(all.map(e => e.id)).size).toBe(all.length); expect(all.find(e => e.id === 'T00018')!.line).toContain('暫定'); expect(all.find(e => e.id === 'M00001')!.line ?? '').not.toContain('暫定');
  });
  it('組み合わせで、できることが変わる。力の計算に合う', () => {
    const cart = worksOf(B({ board: 3, wheel: 2, axle: 1, nail: 6 })), sled = worksOf(B({ board: 3, rope: 1, nail: 6 })), oiled = worksOf(B({ board: 9, wheel: 4, axle: 2, nail: 9, fitting: 3, bearing: 2 })), rough = worksOf(B({ board: 9, wheel: 4, axle: 2, nail: 9, fitting: 3 })); expect(cart.haul).toBeGreaterThan(sled.haul * 2); expect(oiled.haul).toBeGreaterThan(rough.haul); expect(worksOf(B({ board: 3, wheel: 1, axle: 1, nail: 6 })).haul).toBeLessThan(cart.haul); expect(worksOf(B({ board: 3, wheel: 2, axle: 1 })).haul).toBeLessThan(cart.haul);
    const p = (n: number, x = {}) => worksOf(B({ pulley: n, rope: 9, fitting: 1, ...x })); expect(p(2).lift).toBeGreaterThan(p(1).lift); expect(p(2).gain).toBeLessThan(3); expect(p(2, { bearing: 2 }).gain).toBeGreaterThan(p(2).gain); expect(worksOf(B({ pulley: 9, rope: 1, fitting: 1 })).lift).toBeLessThanOrEqual(250); const w = worksOf(B({ gear: 2, axle: 1, rope: 4 })); expect(w.gain).toBeGreaterThan(6); expect(w.gain).toBeLessThan(9); expect(worksOf(B({ metal_gear: 2, axle: 1, rope: 4 })).gain).toBeGreaterThan(w.gain);
    expect(worksOf(B({ wheel: 2, board: 1, nail: 2 })).haul).toBe(0); expect(worksOf(B({ wheel: 2, board: 1 })).lack.join()).toContain('車軸'); expect(worksOf(B({ gear: 2 })).lack.length).toBeGreaterThan(0); expect(builtName(B({ board: 3, wheel: 2, axle: 1 }))).toBe('荷車'); expect(builtName(B({ board: 2, rope: 1 }))).toBe('そり');
  });
  it('番号から元に戻せて、作れて、保存できる。仲間が一度に多く運べ、深く掘れる', async () => {
    const b = B({ board: 3, wheel: 2, axle: 1, nail: 6 }), id = buildCode(b); expect(readBuild(id)).toEqual(b); expect(readBuild('mk_0000000000')).toBeNull(); expect(ITEMS['mk_12']).toBeUndefined(); expect(ITEMS[id].name).toBe('荷車'); expect(ITEMS.iv_as001wc.name).toBe('石の斧'); expect(Object.keys(ITEMS)).not.toContain(id); expect(isBuilt(id)).toBe(true); expect(holdable(id)).toBe(false);
    const s = await open(), c = new Camp(s, () => 0.5); await s.change(h => { Object.assign(h.items, { board: 3, wheel: 2, axle: 1, nail: 5 }); return []; }); expect((await craftAtBench(c, s, buildRecipe(b), [])).n).toBe(0); await s.change(h => { h.items.nail = 7; return []; }); expect((await craftAtBench(c, s, buildRecipe(b), [])).n).toBe(1); expect(s.bag).toEqual({ nail: 1, [id]: 1 }); expect(validBag(s.bagRecord)).toBe(true);
    const p = { bag: [[id, 1], ['log', 4]] } as unknown as Fellow; expect(cartOf(p)).toBe(id); expect(capOf(p)).toBe(Math.round(CARRY * haulOf(id))); expect(capOf(p)).toBeGreaterThan(CARRY * 2); expect(capOf(p)).toBeLessThanOrEqual(CARRY * 4); expect(loadOf(p)).toBe(12); expect(capOf({ bag: [] } as unknown as Fellow)).toBe(CARRY);
    expect(deeperBy({ [buildCode(B({ pulley: 3, rope: 2, fitting: 1 }))]: 1 })).toBeGreaterThan(1); expect(deeperBy({ [id]: 1 })).toBe(0);
  });
  it('どんな数でも、計算と形がこわれない', () => { let q = 7; const r = () => (q = q * 16807 % 2147483647) % 10; for (let k = 0; k < 400; k++) { const b = Object.fromEntries(PARTS.map(p => [p, r() < 5 ? 0 : r()])) as Build; if (!PARTS.some(p => b[p])) continue; const w = worksOf(b); for (const v of [w.haul, w.lift, w.gain, w.uses, w.kg]) expect(Number.isFinite(v) && v >= 0).toBe(true); expect(w.haul).toBeLessThan(400); if (k % 9 === 0) expect(builtShape(b).children.length).toBeGreaterThan(0); } });
});
