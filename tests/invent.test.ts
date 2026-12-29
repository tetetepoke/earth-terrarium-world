import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it } from 'vitest';
import { ITEMS } from '@et/game/data';
import { Camp } from '../src/adventure/camp';
import { craftAtBench, digger, digBonus, use } from '../src/adventure/craft';
import { DIGGERS, bestDigger, isDigger } from '../src/adventure/dig-tools';
import { blowFor, butcher, throwItem } from '../src/adventure/hunt';
import { BINDS, HANDLES, SHAPES, STUFF, axeIn, bladeIn, chopOf, cleanTool, codeOf, isAxe, isInvented, plainName, read, recipeOf, setNames, statsOf, type Design } from '../src/adventure/invent';
import { toolShape } from '../src/adventure/invent-view';
import { BOOK, BRICKS, FUELS, fire, heatOf, lineBricks, smelt } from '../src/adventure/smelt';
import { useText } from '../src/adventure/uses';
import { WEAPONS, givable, nextWeapon, styleOf } from '../src/adventure/weapons';
import { ALL_SPECIES } from '@et/game/catalog';
import { makeBackup, parseBackup } from '../src/world/backup';
import { WorldStore, type Hands } from '../src/world/store';
const open = async () => { const s = new WorldStore(); await s.open(); return s; }, P = { lat: 10, lon: 20 };
const D = (x: Partial<Design> = {}): Design => ({ head: 'a', stuff: 's', back: null, backStuff: 's', len: 1, handle: 'w', bind: 'c', ...x });
beforeEach(() => { (globalThis as { indexedDB: IDBFactory }).indexedDB = new IDBFactory(); setNames({}); });
const site = async (hand: Record<string, number>, box: Record<string, number> = {}, brick = false) => { const s = await open(), c = new Camp(s, () => 0.5); await c.op(h => { Object.assign(h.items, hand); return true; }, (_, __, h) => { h.push({ id: 1, kind: 'storage', ...P, rot: 0, items: { ...box } }, { id: 2, kind: 'furnace', ...P, rot: 0, stage: brick ? 1 : 0 }); }); return { s, c }; };

describe('自由な道具づくり', () => {
  it('組み合わせは2万通り以上。どれも番号に直せて、元に戻せて、使える値になる', () => {
    let n = 0; const S = Object.keys(SHAPES), M = Object.keys(STUFF); for (const head of S) for (const stuff of M) for (const back of [null, ...S]) for (const backStuff of back ? M : ['s']) for (const len of [0, 1, 2] as const) { n += Object.keys(HANDLES).length * Object.keys(BINDS).length; const d = D({ head, stuff, back, backStuff: back ? backStuff : stuff, len }), id = codeOf(d); expect(id).toMatch(/^[a-z][a-z0-9_]{0,40}$/); expect(id.length).toBeLessThanOrEqual(24); expect(read(id)).toEqual(d); const s = statsOf(d); if (!(s.damage > 0 && s.damage < 75 && s.sec >= 0.3 && s.sec <= 1.7 && s.uses >= 4 && s.reach > 0.4 && Number.isFinite(s.kg))) throw new Error(id + JSON.stringify(s)); }
    expect(n).toBeGreaterThan(20000); expect(read('iv_zz00000')).toBeNull(); expect(isInvented('stone_axe')).toBe(false); expect(ITEMS['iv_xx001wc']).toBeUndefined(); expect(ITEMS.nothing).toBeUndefined();
  });
  it('一覧を数えても、発明した道具は混ざらない。番号で引けば、ふつうの道具と同じに見える', () => {
    const id = codeOf(D({ stuff: 'z' })), before = Object.keys(ITEMS).length; expect(ITEMS[id].name).toBe('青銅の斧'); expect(ITEMS[id].category).toBe('weapon'); expect(ITEMS[id].durability).toBeGreaterThan(100); expect(Object.keys(ITEMS).length).toBe(before); expect(Object.keys(WEAPONS)).not.toContain(id); expect(Object.keys(DIGGERS)).not.toContain(id); expect(plainName(D({ len: 2, back: 'm', backStuff: 'i' }))).toBe('石の長い斧＋鉄のつるはし'); expect(useText(id)).toContain('木を切る');
  });
  it('素材を変えると、ちゃんと違いが出る', () => {
    const s = (x: Partial<Design>) => statsOf(D(x)); expect(s({ stuff: 'i' }).chop).toBeGreaterThan(s({ stuff: 'z' }).chop); expect(s({ stuff: 'z' }).chop).toBeGreaterThan(s({}).chop); expect(s({ stuff: 'w' }).chop).toBe(0); expect(s({ head: 'l', stuff: 't' }).damage).toBeGreaterThan(s({ head: 'l', stuff: 'f' }).damage); expect(s({ head: 'k', stuff: 'g' }).damage).toBeGreaterThan(s({ head: 'k', stuff: 'i' }).damage); expect(s({ head: 'k', stuff: 'g' }).uses).toBeLessThan(15);
    expect(s({ head: 'h', stuff: 'o' }).damage).toBeGreaterThan(s({ head: 'h', stuff: 'i' }).damage); expect(s({ head: 'h', stuff: 'o' }).sec).toBeGreaterThan(s({ head: 'h' }).sec); expect(s({ len: 2 }).reach).toBeGreaterThan(s({ len: 0 }).reach); expect(s({ bind: 'i', handle: 'i' }).uses).toBeGreaterThan(s({}).uses * 3); expect(s({ head: 'p', len: 2 }).throwM).toBeGreaterThan(s({ head: 'p', len: 0 }).throwM); expect(s({ back: 'v' }).dig).not.toBeNull(); expect(s({ back: 'v' }).chop).toBe(1); expect(s({ head: 'm', stuff: 'g' }).dig?.power ?? 0).toBeLessThan(2);
  });
  it('掘る・切る・解体・投げる・根を掘る。今ある仕組みで、そのまま使える', async () => {
    const pick = codeOf(D({ head: 'm', stuff: 'i', back: 'v', backStuff: 'i' })), axe = codeOf(D({ stuff: 'z' })), disc = codeOf(D({ head: 'd', len: 0 })), knife = codeOf(D({ head: 'k', stuff: 'b' }));
    expect(isDigger(pick)).toBe(true); expect(isDigger(axe)).toBe(false); expect(bestDigger({ stone_pick: 1, stone_shovel: 1, [pick]: 1 }, 2)).toBe(pick); expect(bestDigger({ stone_shovel: 1, [axe]: 1 }, 0)).toBe('stone_shovel'); expect(isAxe(axe)).toBe(true); expect(chopOf('stone_axe')).toBe(1); expect(axeIn({ stone_axe: 1, [axe]: 1 })).toBe(axe); expect(axeIn({ [axe]: 0 })).toBeNull(); expect(bladeIn({ [knife]: 1 })).toBe(knife); expect(bladeIn({ flake: 1, [knife]: 1 })).toBe('flake'); expect(digger({ [pick]: 1 })).toBe(pick); expect(digBonus(pick)).toBe(2); expect(digBonus('stone_shovel')).toBe(2);
    const b = blowFor(disc, 15, { [disc]: 1 })!; expect(b.kind).toBe('throw'); expect(b.ammo).toBe(disc); expect(blowFor(axe, 1)!.kind).toBe('melee'); expect(blowFor(axe, 15)).toBeNull(); expect(nextWeapon({ stone_axe: 1, [disc]: 1 }, 'stone_axe', 1)).toBe(disc); expect(givable({ [axe]: 1, arrow: 2 })).toEqual([axe]); expect(styleOf(disc).close).toBe(false); expect(styleOf(disc).every).toBeGreaterThan(0); expect(styleOf(axe).close).toBe(true);
    const s = await open(); await s.change(h => { h.items[disc] = 1; h.items[knife] = 1; h.held = disc; return []; }); expect((await throwItem(s, disc, P, true)).ok).toBe(true); expect(s.thrown[0].item).toBe(disc); expect(s.bag[disc]).toBeUndefined(); const cut = await butcher(s, ALL_SPECIES.find(x => x.yields.raw_meat)!); expect(cut!.items.length).toBeGreaterThan(0); expect(s.wear[knife]).toBe(2); const h = { items: { [knife]: 1 }, wear: { [knife]: ITEMS[knife].durability! - 1 } } as unknown as Hands; expect(use(h, knife)).toBe(true); expect(h.items[knife]).toBe(0);
  });
  it('材料が減って道具ができる。足りなければ何も減らない。金属は炭もいる', async () => {
    const d = D({ stuff: 'z', bind: 'h' }), { recipe, hot } = recipeOf(d), { s, c } = await site({ bronze_bar: 1, branch: 1, flake: 1 }, { bronze_bar: 3, hide: 1 }); expect(hot).toBe(true); expect(recipe.need).toEqual({ bronze_bar: 2, branch: 1, hide: 1, charcoal: 1 }); expect((await craftAtBench(c, s, recipe, [1])).n).toBe(0); expect(s.bag.bronze_bar).toBe(1); await s.change(h => { h.items.charcoal = 2; return []; }); expect((await craftAtBench(c, s, recipe, [1])).n).toBe(1); expect(s.bag[codeOf(d)]).toBe(1); expect(s.held).toBe(codeOf(d)); expect(s.bag.charcoal).toBe(1); expect(c.houses[0].items).toEqual({ bronze_bar: 2 }); expect(recipeOf(D()).hot).toBe(false);
    expect(recipeOf(D({ stuff: 'i', back: 'h', backStuff: 'i', handle: 'i', bind: 'i', len: 2 })).recipe.need).toEqual({ iron_bar: 8, charcoal: 1 });
  });
  it('名前を付けると、どこでもその名前になる。保存・控えにも残る。あぶない文字は入らない', async () => {
    const id = codeOf(D({ stuff: 'f' })); expect(cleanTool(' <b>かみなり&"斧" ')).toBe('bかみなり斧'); const s = await open(); await s.change(h => { h.items[id] = 1; h.craft = { names: { [id]: 'かみなり斧' }, known: ['copper'] }; return []; }); const t = await open(); setNames(t.craft.names); expect(ITEMS[id].name).toBe('かみなり斧'); expect(t.bag[id]).toBe(1);
    const x = JSON.stringify(makeBackup([], [], null, new Date(0), s.bagRecord, [])); expect(parseBackup(x).bag!.craft!.known).toEqual(['copper']); const bad = JSON.parse(x); bad.bag.craft.names[id] = '<img>'; expect(() => parseBackup(JSON.stringify(bad))).toThrow(); const old = JSON.parse(x); delete old.bag.craft; expect(parseBackup(JSON.stringify(old)).bag!.craft).toBeUndefined();
  });
  it('どの部品も形がある', () => { for (const head of Object.keys(SHAPES)) for (const back of [null, ...Object.keys(SHAPES)]) { const g = toolShape(D({ head, back, stuff: 'i', handle: 'b', bind: 'z' })); expect(g.children.length).toBeGreaterThan(back ? 4 : 3); let bad = false; g.traverse(o => { const p = (o as unknown as { geometry?: { attributes: { position: { array: Float32Array } } } }).geometry; if (p && [...p.attributes.position.array].some(v => !Number.isFinite(v))) bad = true; }); expect(bad).toBe(false); } });
});

describe('炉', () => {
  const all = (o: Record<string, number>) => Object.values(o).reduce((a, n) => a + n, 0);
  it('燃料・れんが・ふいごで、順に熱くなる。すぐに鉄は作れない', () => {
    const h = (f: string, brick = false, bellows = false) => heatOf(f, 3, 8, { brick, bellows }); expect(h('dry_branch')).toBeLessThan(800); expect(h('log_short')).toBeGreaterThan(800); expect(h('log_short')).toBeLessThan(1070); expect(h('charcoal')).toBeGreaterThan(1090); expect(h('charcoal')).toBeLessThan(1200); expect(h('charcoal', true)).toBeGreaterThan(1250); expect(h('charcoal', true)).toBeLessThan(1400); expect(h('charcoal', true, true)).toBeGreaterThan(1400); expect(heatOf('charcoal', 1, 8, { brick: false, bellows: false })).toBeLessThan(h('charcoal')); expect(heatOf('charcoal', 0, 8, { brick: true, bellows: true })).toBe(0);
  });
  it('混ぜる物と熱さで、結果が変わる。うまくいかなければ、物はそのまま残る', () => {
    expect(smelt({ log: 1 }, 700).out).toEqual({ charcoal: 4 }); expect(smelt({ clay: 3 }, 860).out).toEqual({ brick: 6 }); expect(smelt({ sand: 5 }, 1270).out).toEqual({ glass: 2, sand: 1 }); expect(smelt({ copper_ore: 3 }, 1120).out).toEqual({ copper_bar: 3 }); expect(smelt({ copper_ore: 4, placer_ore: 1 }, 1120).out).toEqual({ bronze_bar: 5 }); expect(smelt({ copper_bar: 2, placer_ore: 2 }, 1120).key).toBeNull(); expect(smelt({ placer_ore: 5 }, 1120).out).toEqual({ gold_bar: 2, placer_ore: 1 }); expect(smelt({ iron_sand: 5 }, 1270).out).toEqual({ iron_bar: 2, iron_sand: 1 }); expect(smelt({ iron_sand: 6, charcoal: 2 }, 1480).out).toEqual({ steel_bar: 3 }); expect(smelt({ iron_bar: 3, charcoal: 1 }, 1480).key).toBeNull(); expect(smelt({ iron_bar: 2, charcoal: 1 }, 1480).out).toEqual({ steel_bar: 2 });
    for (const [m, t] of [[{ copper_ore: 3 }, 860], [{ iron_sand: 4 }, 1120], [{ sand: 2, clay: 2 }, 1480], [{ stone: 1 }, 1480], [{ iron_bar: 2 }, 1480], [{ copper_ore: 1, log: 1 }, 1200]] as [Record<string, number>, number][]) expect(smelt(m, t)).toMatchObject({ out: m, key: null }); expect(smelt({ copper_ore: 1 }, 1000).text).toContain('あと少し'); const keys = new Set([[{ log: 1 }, 700], [{ clay: 1 }, 900], [{ sand: 2 }, 1300], [{ copper_ore: 1 }, 1200], [{ copper_bar: 3, placer_ore: 1 }, 1200], [{ placer_ore: 2 }, 1200], [{ iron_sand: 2 }, 1300], [{ iron_sand: 2, charcoal: 1 }, 1480]].map(([m, t]) => smelt(m as Record<string, number>, t as number).key)); expect(keys.size).toBe(Object.keys(BOOK).length); for (const i of Object.keys(FUELS)) expect(ITEMS[i]).toBeTruthy();
  });
  it('手もとと物置から取り、燃料が減り、できた物が入る。分かったことが残る。続けて押しても増えない', async () => {
    const { s, c } = await site({ copper_ore: 2, charcoal: 1 }, { copper_ore: 4, charcoal: 3, placer_ore: 1 }), go = () => fire(c, 2, { copper_ore: 5, placer_ore: 1 }, 'charcoal', 2, [1]); const r = await Promise.all([go(), go()]); expect(r.filter(Boolean).length).toBe(1); expect(r[0]!.key).toBe('bronze'); expect(s.bag).toEqual({ bronze_bar: 6 }); expect(c.houses[0].items).toEqual({ copper_ore: 1, charcoal: 2 }); expect(s.craft.known).toEqual(['bronze']); const t = await open(); expect(t.craft.known).toEqual(['bronze']); expect(t.camp.houses[1].kind).toBe('furnace');
    const low = await fire(c, 2, { copper_ore: 1 }, 'charcoal', 1, [1]); expect(low!.key).toBe('copper'); expect(await fire(c, 2, { copper_ore: 1 }, 'charcoal', 1, [])).toBeNull(); expect(all(c.houses[0].items!)).toBe(1); expect(await fire(c, 1, { charcoal: 1 }, 'charcoal', 1, [1])).toBeNull();
  });
  it('燃料と材料が同じ物でも、足りなければ始まらない。ふいごは減らない', async () => { const { s, c } = await site({ iron_sand: 4, charcoal: 3, bellows: 1 }, {}, true); expect(await fire(c, 2, { iron_sand: 4, charcoal: 2 }, 'charcoal', 2, [])).toBeNull(); expect(s.bag.charcoal).toBe(3); await s.change(h => { h.items.charcoal = 4; return []; }); const r = await fire(c, 2, { iron_sand: 4, charcoal: 2 }, 'charcoal', 2, []); expect(r!.key).toBe('steel'); expect(s.bag).toEqual({ steel_bar: 2, bellows: 1 }); });
  it('れんがの炉に作り変えられる', async () => { const { s, c } = await site({ brick: 3 }, { brick: 6 }); expect(await lineBricks(c, 2, [])).toBe(false); expect(await lineBricks(c, 2, [1])).toBe(true); expect(c.houses[1].stage).toBe(1); expect(s.bag.brick).toBeUndefined(); expect(c.houses[0].items).toEqual({ brick: 9 - BRICKS }); expect(await lineBricks(c, 2, [1])).toBe(false); });
});
