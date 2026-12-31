import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it } from 'vitest';
import { Camp } from '../src/adventure/camp';
import { MAX_DESIGNS, dropDesign, factsOf, renameDesign, saveDesign, validDesign } from '../src/adventure/designs';
import { READY, done, validPlan, type Plan } from '../src/adventure/hall';
import { SAMPLES } from '../src/adventure/karakuri';
import { MACHINES } from '../src/adventure/machines';
import { WorldStore, validBag } from '../src/world/store';
beforeEach(() => { (globalThis as { indexedDB: IDBFactory }).indexedDB = new IDBFactory(); });
const mill: Plan = { ...READY.saw, run: [{ x: 0, z: 0, mach: 'saw', cogs: 2 }] };
describe('設計図', () => {
  it('名前を付けて残し、変え、消せる。閉じても残る。こわれた設計図は残さない', async () => {
    const s = new WorldStore(); await s.open(); const a = await saveDesign(s, { kind: 'hall', name: 'ててて<b>製材', plan: mill, use: 'saw' }), b = await saveDesign(s, { kind: 'kara', name: '', kara: SAMPLES[0].k }); expect([a, b]).toEqual([1, 2]); expect(s.designs.map(d => d.name)).toEqual(['てててb製材', '機械']); await renameDesign(s, 2, '粉ひき2号'); const t = new WorldStore(); await t.open(); expect(t.designs.length).toBe(2); expect(t.designs[1].name).toBe('粉ひき2号'); expect(t.designs[0].plan).toEqual(mill); expect(validBag(JSON.parse(JSON.stringify(t.bagRecord)))).toBe(true);
    expect(await saveDesign(s, { kind: 'hall', name: 'x', plan: { ...mill, w: 99 }, use: 'saw' })).toBe(0); expect(validDesign({ id: 1, at: 1, kind: 'kara', name: 'x', kara: { parts: [], links: [] } })).toBe(false); await saveDesign(s, { id: 1, kind: 'hall', name: '直した', plan: READY.saw, use: 'store' }); expect(s.designs.length).toBe(2); expect(s.designs[0]).toMatchObject({ name: '直した', use: 'store' }); await dropDesign(s, 1); expect(s.designs.map(d => d.id)).toEqual([2]); for (let i = 0; i < MAX_DESIGNS + 3; i++) await saveDesign(s, { kind: 'kara', name: `k${i}`, kara: SAMPLES[1].k }); expect(s.designs.length).toBe(MAX_DESIGNS);
  });
  it('材料・部品・動力・時間が分かる', () => { const f = factsOf({ plan: mill }), g = factsOf({ plan: READY.saw }), n = Object.fromEntries(f.need), m = Object.fromEntries(g.need); expect(f.watts).toBe(MACHINES.saw.watts); expect(g.watts).toBe(0); expect(n.gear).toBe(4); expect(n.iron_bar - (m.iron_bar ?? 0)).toBe(2); expect(f.min).toBeGreaterThan(60); expect(f.parts.some(([i]) => i === 'gear')).toBe(true); expect(factsOf({ kara: SAMPLES[1].k }).watts).toBe(MACHINES.blow.watts); });
  it('機械ごと建てて、建った建物からまた同じ設計図が作れる', async () => { const s = new WorldStore(); await s.open(); const c = new Camp(s); expect(validPlan(mill)).toBe(true); await s.change(h => { Object.assign(h.items, Camp.bill(mill)); return []; }); const id = await c.plot(mill, 'saw', { lat: 10, lon: 10 }, 45); await c.supply(id); for (let i = 0; i < 25; i++) await c.erect(id); expect(done(c.houses[0])).toBe(true); expect(Object.values(s.bag).reduce((a, n) => a + n, 0)).toBe(0); const m = c.children(id).find(h => h.kind === 'mill')!; expect(m).toMatchObject({ mach: 'saw', cogs: 2 }); expect(c.blueprint(c.houses[0])).toEqual(mill); await c.tearDown(id); expect(s.bag.gear).toBe(4); expect(s.bag.iron_bar).toBe(2); });
});
