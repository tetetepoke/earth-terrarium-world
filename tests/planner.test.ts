import { describe, expect, it } from 'vitest';
import { ITEMS } from '@et/game/data';
import { SHAPES, codeOf } from '../src/adventure/invent';
import { validGoals, validOrder, freshGoals } from '../src/adventure/order-save';
import { HOUSES } from '../src/adventure/camp';
import { MACHINES, gristFor, type Mach } from '../src/adventure/machines';
import { BEATABLE, SMELTABLE, amountOf, burnsFor, makeable, nextFor, rawOf, type Place, type Step } from '../src/adventure/planner';
import { PARTS, buildCode, emptyBuild } from '../src/adventure/parts';
import { TOOL_ROLES } from '../src/adventure/craft';
import { nextGoalNumber } from '../src/adventure/steward';
const F: Place = { furnace: true, brick: false, wind: false }, NONE: Place = { furnace: false, brick: false, wind: false };
/** 計画どおりに進め、材料は言われた物だけを足す。なにも無い所から目標まで行けるか */
function reach(item: string, n: number, have: Record<string, number>, p: Place = F, most = 400) {
  const s = { ...have }, log: string[] = [], fetched: Record<string, number> = {}; for (let k = 0; k < most && (s[item] ?? 0) < n; k++) { const x: Step = nextFor(item, n - (s[item] ?? 0), s, p); if (x.do === 'lack') return { s, log, fetched, lack: x.text, k }; if ('need' in x) { for (const [i, q] of Object.entries(x.need)) { expect(s[i] ?? 0, `${x.name}:${i}`).toBeGreaterThanOrEqual(q); s[i] -= q; } for (const [i, q] of Object.entries(x.out)) s[i] = (s[i] ?? 0) + q; log.push(x.name); } else { expect(x.n).toBeGreaterThan(0); s[x.item] = (s[x.item] ?? 0) + x.n; fetched[x.item] = (fetched[x.item] ?? 0) + x.n; log.push(`${x.do}:${x.item}`); } } return { s, log, fetched, lack: '', k: log.length };
}
describe('作る順番の計画', () => {
  it('何も無い所から、道具・部品・金属・釘・荷車まで、足りない物をたどって作れる', () => {
    for (const [i, n] of [['charcoal', 8], ['stone_axe', 1], ['board', 4], ['brick', 8], ['copper_bar', 4], ['bronze_bar', 7], ['iron_bar', 3], ['steel_bar', 4], ['nail', 8], ['bearing', 2], ['hard_steel', 1], ['rope', 2], ['wheel', 1], [codeOf({ head: 'm', stuff: 'i', back: null, backStuff: 'i', len: 1, handle: 'w', bind: 'c' }), 1], [buildCode({ ...emptyBuild(), board: 3, wheel: 2, axle: 1, nail: 6 }), 1]] as [string, number][]) { const r = reach(i, n, {}); expect(r.lack, i).toBe(''); expect(r.s[i], `${i}: ${r.log.slice(-6).join(' → ')}`).toBeGreaterThanOrEqual(n); for (const q of Object.keys(r.fetched)) expect(rawOf(q), q).toBeTruthy(); }
  });
  it('鉱石は、近くの鉱脈に多い物をねらう。近くに無い物は、ほかに手が無いときだけ', () => {
    const have = { charcoal: 12, bellows: 1, hammer: 1, stone_anvil: 1, stone_pick: 1 }, dig = (ore?: Record<string, number>) => nextFor('copper_bar', 2, have, { ...F, ...(ore && { ore }) }); expect(dig({ copper_ore: 0.5, native_copper: 0.05 })).toMatchObject({ do: 'mine', item: 'copper_ore' }); expect(dig({ native_copper: 0.9 })).toMatchObject({ do: 'mine', item: 'native_copper' }); expect(dig({ copper_sulfide: 0.5 })).toMatchObject({ do: 'mine', item: 'copper_sulfide' }); expect(dig()).toMatchObject({ do: 'mine' }); expect(dig({})).toMatchObject({ do: 'mine' });
  });
  it('材料がそろっていれば、すぐに作る。余計な物は取りに行かない', () => {
    expect(nextFor('charcoal', 4, { log: 3, dry_branch: 9 }, F)).toMatchObject({ do: 'smelt', need: { log: 1 }, out: { charcoal: 4 } }); expect(nextFor('iron_bloom', 3, { iron_ore: 6, charcoal: 9, bellows: 1 }, F)).toMatchObject({ do: 'smelt' }); expect(nextFor('iron_bar', 3, { iron_bloom: 5, charcoal: 1, hammer: 1, stone_anvil: 1 }, F)).toMatchObject({ do: 'beat', need: { iron_bloom: 5 } }); expect(nextFor('copper_bar', 2, { native_copper: 3, hammer: 1, stone_anvil: 1 }, F)).toMatchObject({ do: 'beat', out: { copper_bar: 3 } });
    expect((nextFor('board', 4, { log: 3, stone_axe: 1 }, F) as { item: string }).item).toMatch(/stone|branch|cord|dry_grass|bark|fiber/); const n = nextFor('nail', 8, { iron_bar: 1, charcoal: 1, stone_anvil: 1, hammer: 1 }, F); expect(n).toMatchObject({ do: 'make', out: { nail: 8 } }); expect(nextFor('board', 2, { log: 1, stone_axe: 1 }, F)).not.toMatchObject({ item: 'log' });
  });
  it('炉が無い・道具が無いときは、そのわけか、先に作る物を言う', () => { expect(nextFor('copper_bar', 1, { copper_ore: 9 }, NONE)).toMatchObject({ do: 'lack', item: 'furnace' }); expect(nextFor('rope', 1, {}, NONE).do).not.toBe('lack'); const s = nextFor('iron_bloom', 1, { iron_ore: 9, charcoal: 20 }, F); expect(['bellows', 'hide', 'branch', 'cord', 'foot_bellows', 'log_short', 'log', 'flake', 'fiber', 'stone']).toContain((s as { item: string }).item); expect(nextFor('nickel_bar' in ITEMS ? 'nickel_bar' : 'egg', 1, {}, F).do).toBeTruthy(); expect(nextFor('cast_iron', 1, {}, F)).toMatchObject({ do: 'lack' }); });
  it('水車の風やれんがの炉があると、ふいごがいらなくなる', () => { const g = (p: Place) => burnsFor('iron_bloom', p).some(b => !b.gear.length); expect(g(F)).toBe(false); expect(g({ furnace: true, brick: true, wind: true })).toBe(true); });
  it('頼める物は、どれも名前があり、行き止まりにならない', () => { for (const i of [...SMELTABLE, ...BEATABLE, ...PARTS, ...Object.keys(TOOL_ROLES)]) { expect(ITEMS[i], i).toBeTruthy(); expect(makeable(i), i).toBe(true); const r = reach(i, 1, {}, { furnace: true, brick: true, wind: false, st: ['potter'] }); expect(r.lack, `${i} ${r.log.slice(-4)}`).toBe(''); } expect(Object.keys(SHAPES).length).toBe(13); });
  it('水車・機械小屋と、中の機械の材料は、どれも何も無い所からそろう', () => { for (const need of [HOUSES.furnace.recipe.need, HOUSES.waterwheel.recipe.need, HOUSES.shaft.recipe.need, HOUSES.mill.recipe.need, ...Object.values(MACHINES).map(m => m.need), { gear: 2 }]) for (const [i, n] of Object.entries(need)) { const r = reach(i, n!, {}, i === 'clay' || i === 'stone' ? NONE : F); expect(r.lack, i).toBe(''); expect(r.s[i], i).toBeGreaterThanOrEqual(n!); } });
  it('機械があれば機械で作り、入っている分は、入れ直さずに待つ', () => {
    const P = (due: number, mach: Mach = 'saw'): Place => ({ ...F, mills: [{ id: 9, mach, due }] }); expect(nextFor('board', 10, { log: 4 }, P(0))).toMatchObject({ do: 'run', mill: 9, need: { log: 1 }, n: 10 }); expect(nextFor('board', 10, { log: 4 }, P(10))).toMatchObject({ do: 'run', n: 0, need: {} }); expect(nextFor('board', 10, { log: 4 }, P(5))).toMatchObject({ do: 'run', n: 5, need: { log: 1 } }); expect(nextFor('board', 5, {}, P(0))).toMatchObject({ do: 'wood' });
    expect(nextFor('flour', 2, { acorn: 40 }, F)).toMatchObject({ do: 'lack' }); expect((nextFor('flour', 2, {}, F) as { text: string }).text).toContain('製粉機'); expect(nextFor('flour', 2, { chestnut: 40 }, P(0, 'grind'))).toMatchObject({ do: 'run', need: { chestnut: gristFor('chestnut') } }); expect(nextFor('iron_bar', 4, { iron_bloom: 6, charcoal: 2 }, P(0, 'forge'))).toMatchObject({ do: 'run', out: { iron_bar: 5 } }); expect(nextFor('water_bark', 2, { bark_container: 2 }, P(0, 'pump'))).toMatchObject({ do: 'run' });
    const cart = buildCode({ ...emptyBuild(), board: 3, wheel: 2, axle: 1, nail: 6 }); expect(amountOf(cart, 2, 'board', F)).toBeGreaterThanOrEqual(6); expect(amountOf('charcoal', 9, 'board', F)).toBe(0);
  });
});
describe('目標と指示の保存', () => {
  it('正しい形だけを受け入れる', () => { expect(validGoals(freshGoals())).toBe(true); expect(validGoals({ on: true, food: 3, want: [['log', 20]] })).toBe(true); for (const b of [{ on: 1 }, { on: true, food: 99, want: [] }, { on: true, food: 1, want: [['LOG', 1]] }, { on: true, food: 1, want: [['log', 1.5]] }]) expect(validGoals(b)).toBe(false); const o = { id: 1, kind: 'smelt', lat: 0, lon: 0, rot: 0, w: 1, h: 1, who: [], box: 1, total: 1, done: 0, state: 'on', made: 0, pile: {}, loose: {}, item: 'iron_bar', auto: true }; expect(validOrder(o)).toBe(true); expect(validOrder({ ...o, item: '<b>' })).toBe(false); expect(validOrder({ ...o, kind: 'fly' })).toBe(false); });
  it('目標の数は、少ないうちは細かく変わり、0より下にならない', () => { let n = 0; const l = []; for (let k = 0; k < 12; k++) l.push(n = nextGoalNumber(n, 1)); expect(l.slice(0, 7)).toEqual([2, 4, 6, 8, 10, 15, 20]); for (let k = 0; k < 40; k++) n = nextGoalNumber(n, -1); expect(n).toBe(0); });
});
