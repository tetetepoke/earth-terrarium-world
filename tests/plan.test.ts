import { describe, expect, it } from 'vitest';
import { CROPS } from '@et/game/village';
import { supports, bestCrop, plotsFor, spareFor, teams, type Look } from '../src/adventure/plan';
import { cropYield, fieldRate, growIn, harvestOf, plotKcal } from '../src/adventure/soil';
const look = (o: Partial<Look> = {}): Look => ({ n: 20, pop: 20, days: 2, min: 3, aim: 7, tight: false, work: 0, raw: 0, pen: false, due: 0, ready: false, lack: 0, ...o }), sum = (t: ReturnType<typeof teams>) => t.cook + t.farm + t.herd + t.food + t.build + t.mats;
describe('土地が養える人数', () => { it('実りのよい土地ほど多い。寒い高地や、作物の育たない土地では少ない', () => { expect(supports(0)).toBe(5); expect(supports(300)).toBeGreaterThan(15); expect(supports(300)).toBeLessThan(25); expect(supports(1200)).toBeGreaterThan(60); }); });
describe('集落全体の計画', () => {
  it('作物は、種があって、その土地でいちばん多くの食べ物を生む物を選ぶ。育たない土地では、選ばない', () => {
    const land = { tempC: 20, suit: 1, soil: 1 }; expect(bestCrop(k => k === 'berry' || k === 'hazel', () => land)!.kind).toBe('hazel'); expect(bestCrop(k => k === 'nettle', () => land)).toBeNull(); expect(bestCrop(() => true, () => ({ ...land, tempC: 3 }))).toBeNull(); expect(bestCrop(() => false, () => land)).toBeNull(); expect(plotKcal('berry', 20, 1)).toBeGreaterThan(plotKcal('berry', 10, 1)); expect(plotKcal('berry', 20, 1, 1.1)).toBeGreaterThan(plotKcal('berry', 20, 1, 0.75));
  });
  it('畑の数は、これから来る人の分も入れて決め、へらさない。蓄えが十分なら、ふやさない', () => { const a = plotsFor(11, 1500, 0, 10); expect(a).toBeGreaterThan(8); expect(plotsFor(16, 1500, 0, 15)).toBeGreaterThan(a); expect(plotsFor(11, 1500, 30, 10)).toBe(30); expect(plotsFor(40, 1500, 30, 39, true)).toBe(30); expect(plotsFor(200, 300, 0, 200)).toBe(120); expect(plotsFor(4, 200, 0, 3)).toBe(12); expect(spareFor(30, 6, 3)).toBeGreaterThan(spareFor(30, 1, 3)); });
  it('手のあいている人より多くは出さない。食べ物が少ないほど、食べ物の係がふえる', () => {
    for (let n = 0; n < 40; n++) for (const days of [0.2, 2, 5, 9]) { const t = teams(look({ n, pop: Math.max(n, 3), days, tight: days < 1.5, work: 3, raw: 12, due: 5, ready: true, lack: 20 })); expect(t.food + t.build + t.mats).toBeGreaterThanOrEqual(0); if (n >= 6) expect(sum(t), `${n}/${days}`).toBeLessThanOrEqual(n + 1); }
    const f = (o: Partial<Look>) => teams(look(o)).food; expect(f({ days: 1, tight: true })).toBeGreaterThan(f({ days: 2 })); expect(f({ days: 2 })).toBeGreaterThan(f({ days: 5 })); expect(f({ days: 8 })).toBe(0); expect(teams(look({ days: 1, tight: true, dry: true, lack: 30 })).mats).toBeGreaterThan(f({ days: 1, tight: true, dry: true, lack: 30 }));
  });
});
describe('収穫の量', () => {
  it('広さ・土・水と気候・道具・腕で変わる。どれか1つだけで、何倍にもならない', () => {
    expect(harvestOf('berry')).toBe(cropYield('berry')); expect(fieldRate({ m2: 18 })).toBeCloseTo(2); expect(fieldRate({ soil: 0.75 })).toBeCloseTo(0.75); expect(fieldRate({ well: 0 })).toBeCloseTo(0.6); expect(fieldRate({ tool: 2 })).toBeGreaterThan(fieldRate({ tool: 1 })); expect(fieldRate({ skill: 1 })).toBeCloseTo(1.15); expect(fieldRate({ soil: 1.15, tool: 9, skill: 1 })).toBeLessThan(1.6); expect(harvestOf('yam', { soil: 0.75, well: 0, m2: 0.1 })).toBe(CROPS.yam.seedN);
  });
  it('育つ間に乾いた畑は、水がよく合った畑より、取れる数が少ない。前の記録の作物も、そのまま育つ', () => {
    const run = (moist: number) => { const c = { kind: 'berry', growth: 0, moist } as Parameters<typeof growIn>[0]; for (let i = 0; i < 4000 && c.growth < 1; i++) { c.moist = moist; growIn(c, 30, 20, false, 1); } return c; }, dry = run(0.2), good = run(0.6); expect(good.well).toBeGreaterThan(0.95); expect(dry.well).toBeLessThan(good.well! - 0.2); expect(dry.well).toBeGreaterThanOrEqual(0);
    const old = { kind: 'berry', growth: 0.9, moist: 0.6 } as Parameters<typeof growIn>[0]; growIn(old, 9000, 20, false, 1); expect(old.growth).toBe(1); expect(old.well).toBeGreaterThan(0.85);
  });
});
