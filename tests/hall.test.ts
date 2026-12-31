import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it } from 'vitest';
import type { Vec3 } from '@et/sim/cubesphere';
import { ITEMS } from '@et/game/data';
import { Camp, HOUSES } from '../src/adventure/camp';
import { resize } from '../src/adventure/hall-ui';
import { READY, USE_KINDS, blank, boxed, cellAt, covered, done, flaw, hints, lacking, put, reach, sagging, shell, stepsOf, validPlan, wallSegs, type Plan, type Use } from '../src/adventure/hall';
import { hallMesh, stationMesh } from '../src/adventure/hall-view';
import { GOODS, STATIONS, goodsAt } from '../src/adventure/goods';
import { craftAtBench } from '../src/adventure/craft';
import { smelt } from '../src/adventure/smelt';
import { Yard, frameOf, tooClose } from '../src/adventure/yard';
import { network } from '../src/adventure/machines';
import { comb, unit } from '../src/terrain/vec';
import { WorldStore, validBag } from '../src/world/store';
beforeEach(() => { (globalThis as { indexedDB: IDBFactory }).indexedDB = new IDBFactory(); });
const types = Object.keys(READY) as Exclude<Use, 'free'>[], SPOT = { lat: 20, lon: 30 }, R = 6371000;
const ready = async (u: Exclude<Use, 'free'>, rot = 30) => { (globalThis as { indexedDB: IDBFactory }).indexedDB = new IDBFactory(); const s = new WorldStore(); await s.open(); const c = new Camp(s); await s.change(h => { Object.assign(h.items, Camp.bill(READY[u])); return []; }); const id = await c.plot(READY[u], u, SPOT, rot); return { s, c, id }; };
const finish = async (c: Camp, id: number) => { await c.supply(id); for (let i = 0; i < 25 && !done(c.houses.find(h => h.id === id)!); i++) await c.erect(id); };
describe('建物の設計', () => {
  it('完成済みの工房は、どれも建てられる形で、用途の設備がそろい、扉から全部の設備へ行ける', () => { for (const u of types) { const p = READY[u]; expect(validPlan(p), u).toBe(true); expect(flaw(p), u).toBeNull(); expect(lacking(u, p.set.map(f => f[0])), u).toEqual([]); expect(sagging(p), u).toEqual([]); expect(reach(p).size).toBeGreaterThan(4); for (const i of Object.keys(Camp.bill(p))) expect(ITEMS[i], i).toBeTruthy(); expect(stepsOf(p)).toBeLessThanOrEqual(20); } expect(USE_KINDS.length).toBe(10); });
  it('支えの無い広い屋根、行けない設備、はみ出し、重なりは、わけを出して止める', () => {
    const p = { ...blank(8, 8), roof: 't'.repeat(64), h: 'm'.repeat(8) + '.'.repeat(64) }; expect(flaw(p)).toContain('支えられません'); const q = { ...p, post: [...p.post].map((_, k) => (k % 9) % 3 === 0 && ((k / 9) | 0) % 3 === 0 || (k % 9 === 8 && ((k / 9) | 0) % 3 === 0) || ((k / 9) | 0) === 8 && (k % 9) % 3 === 0 ? 'p' : '.').join('') }; expect(flaw(q)).toBeNull();
    const shut = boxed(4, 4, 'm', 'm', 'e', 't', [['storage', 0, 0, 0]]); expect(flaw({ ...shut, h: shut.h.replace('d', 'm') })).toContain('行けない'); expect(flaw({ ...shut, set: [['storage', 0, 0, 0], ['anvil', 0, 0, 0]] })).toContain('重なって'); expect(flaw({ ...shut, set: [['mill', 3, 3, 0]] })).toContain('はみ出'); expect(flaw(blank(4, 4))).toContain('置きましょう'); expect(hints(READY.smith)).toEqual([]); expect(hints({ ...READY.kitchen, floor: 'b'.repeat(16) })[0]).toContain('床');
  });
  it('こわれた設計は読まない。広さを変えても、のこる所はそのまま', () => { const p = READY.saw; for (const b of [null, {}, { ...p, w: 99 }, { ...p, h: p.h + 'm' }, { ...p, floor: p.floor.replace('e', 'x') }, { ...p, set: [['rocket', 0, 0, 0]] }, { ...p, set: [['anvil', 9, 0, 0]] }]) expect(validPlan(b)).toBe(false); const q = resize(p, 8, 7); expect(validPlan(q)).toBe(true); expect(q.set).toEqual(p.set); const r = resize(q, 6, 5); expect(r.h).toBe(p.h); expect(r.floor).toBe(p.floor); expect(resize(p, 3, 3).set.every(f => f[1] < 3 && f[2] < 3)).toBe(true); });
  it('材料と時間は、置いた数だけ増える', () => { const a = shell(blank(3, 3)), p = { ...blank(3, 3), h: put(blank(3, 3).h, 0, 's') }; expect(a.need).toEqual({}); expect(shell(p).need).toEqual({ cut_stone: 3 }); expect(shell(p).min).toBeGreaterThan(a.min); });
});
describe('建てる・変える・片づける', () => {
  it('運びこんだ分だけ建ち、全部そろうと完成して、中の設備ができる。材料は増えも減りもしない', async () => {
    const { s, c, id } = await ready('smith'), bill = Camp.bill(READY.smith); expect(id).toBe(1); expect(await c.erect(id)).toBe(false); await s.change(h => { h.items.branch -= 20; return []; }); expect(await c.supply(id)).toBeGreaterThan(0); expect(c.owed(c.houses[0])).toEqual([['branch', 20]]); const up = c.upTo(c.houses[0]); expect(up).toBeGreaterThan(0); expect(up).toBeLessThan(stepsOf(READY.smith)); for (let i = 0; i < 25; i++) await c.erect(id); expect(c.houses[0].stage).toBe(up); expect(done(c.houses[0])).toBe(false);
    await s.change(h => { h.items.branch = 20; return []; }); await finish(c, id); expect(done(c.houses[0])).toBe(true); expect(c.children(id).map(h => h.kind).sort()).toEqual(['anvil', 'furnace', 'storage', 'workbench']); expect(Object.values(s.bag).reduce((a, n) => a + n, 0)).toBe(0); expect(validBag(JSON.parse(JSON.stringify(s.bagRecord)))).toBe(true); const t = new WorldStore(); await t.open(); expect(t.camp.houses.length).toBe(5); expect(t.camp.houses[0].plan).toEqual(READY.smith); void bill;
  });
  it('建てている途中で片づけると、運びこんだ材料が全部もどる。完成後は、半分と、中の物', async () => { const a = await ready('kitchen'); await a.c.supply(a.id); await a.c.erect(a.id); await a.c.tearDown(a.id); expect(a.s.bag).toMatchObject(Camp.bill(READY.kitchen)); expect(a.c.houses.length).toBe(0); await finish(a.c, await a.c.plot(READY.kitchen, 'kitchen', SPOT, 0)); await a.s.change(h => { h.items.log = 5; return []; }); await a.c.stow(a.c.houses.find(h => h.kind === 'storage')!.id, 'log', 5); await a.c.tearDown(1); expect(a.c.houses.length).toBe(0); expect(a.s.bag.log).toBe(5); expect(a.s.bag.branch).toBeGreaterThanOrEqual(Math.floor(shell(READY.kitchen).need.branch / 2)); });
  it('用途はいつでも変えられ、設備を足す・外すと、差だけ動く', async () => {
    const { s, c, id } = await ready('pottery'); await finish(c, id); expect(await c.setUse(id, 'weave', 'ててて工房<b>')).toBe(true); expect(c.houses[0]).toMatchObject({ use: 'weave', name: 'ててて工房b' }); expect(lacking('weave', c.children(id).map(h => h.kind))).toEqual(['loom']); const kiln = c.houses.find(h => h.kind === 'furnace')!.id, p: Plan = { ...READY.pottery, set: [['loom', 1, 0, 0], ['furnace', 4, 0, 0], ['storage', 0, 2, 1]] }; expect(await c.remodel(id, p)).toBe(false); await s.change(h => { Object.assign(h.items, HOUSES.loom.recipe.need); return []; }); expect(await c.remodel(id, p)).toBe(true);
    expect(c.children(id).map(h => h.kind).sort()).toEqual(['furnace', 'loom', 'storage']); expect(c.houses.find(h => h.kind === 'furnace')!.id).toBe(kiln); expect(s.bag.stone).toBe(1); expect(s.bag.branch ?? 0).toBe(0); await c.tearDown(c.houses.find(h => h.kind === 'loom')!.id); expect(c.houses[0].plan!.set.length).toBe(2); expect(c.children(id).length).toBe(2);
  });
});
describe('当たり・道・動力', () => {
  const D = frameOf({ ...SPOT, rot: 30 }), at = (x: number, z: number): Vec3 => unit(comb([D.d, 1], [D.x, x / R], [D.z, z / R]));
  it('壁は通れず、扉からは入れる。人は、外から中の設備まで歩ける', async () => {
    for (const u of types) { const { c, id } = await ready(u); c.R = R; await finish(c, id); const y = new Yard(() => c.houses, R), p = READY[u]; const [mx, mz] = [p.w / 2, p.d / 2]; if (u !== 'stone') expect(y.push(at(mx, 0.2), 0.27), u).not.toEqual(at(mx, 0.2)); const from = at(0, -mz - 4);
      for (const k of c.children(id)) { const to = y.frame(k).d, stop = k.kind === 'mill' ? 1.9 : 1.3, way = [from, ...y.route(from, to, stop), to]; let d = from, ok = false; for (let i = 1; i < way.length; i++) for (let s = 0; s < 400; s++) { const g = Math.hypot(...comb([way[i], 1], [d, -1])) * R; if (g < (i === way.length - 1 ? stop + 0.12 : 0.12)) { ok = i === way.length - 1; break; } d = y.push(unit(comb([d, 1], [comb([way[i], 1], [d, -1]), Math.min(1, 0.08 / g)])), 0.27, false); } expect(ok, `${u} ${k.kind}`).toBe(true); } }
  });
  it('設備は設計の場所に置かれ、屋根の下は家の中になる。中には、空いた所だけ足せる', async () => { const { c, id } = await ready('smith'); await finish(c, id); const y = new Yard(() => c.houses, R), p = READY.smith; for (const f of p.set) { const [x, z] = cellAt(p, f[1], f[2]); expect(Math.hypot(...comb([y.frame(c.children(id).find(h => h.kind === f[0])!).d, 1], [at(x, z), -1])) * R).toBeLessThan(0.05); } expect(y.home(at(0, 0))?.id).toBe(id); expect(y.home(at(0, 4))).toBeNull(); expect(covered(p, 0, 0)).toBe(true); expect(y.blocked(at(1, 1))).toBe(true); expect(tooClose('storage', at(0, 0.8), c.houses, [], y, R)).toBe(false); expect(tooClose('storage', at(-2, -2), c.houses, [], y, R)).toBe(true); expect(tooClose('shelter', at(0, 0), c.houses, [], y, R)).toBe(true); expect(y.rect(at(0, 7), 30, 4, 4)).toBe(false); expect(y.rect(at(0, 4), 30, 4, 4)).toBe(true); });
  it('製材所の機械の台は、外の水車とつながる', async () => { const { c, id } = await ready('saw'); await finish(c, id); const mill = c.children(id).find(h => h.kind === 'mill')!, [x, z] = cellAt(READY.saw, 0, 0, 2), w = unit(comb([D.d, 1], [D.x, (x - 5) / R], [D.z, z / R])); const g = { lat: Math.asin(w[1]) * 180 / Math.PI, lon: Math.atan2(w[0], w[2]) * 180 / Math.PI }; await c.op(() => true, (_, __, h) => { h.push({ id: 99, kind: 'waterwheel', ...g, rot: 0, watts: 1500, rpm: 10 }); }); expect(network(c.houses, R).from.get(mill.id)).toBe(99); });
  it('形は、どの段でも作れて、描く回数が少ない', () => { for (const u of types) for (let s = 0; s <= stepsOf(READY[u]); s++) expect(hallMesh({ kind: 'hall', plan: READY[u], stage: s, items: { board: 9, branch: 20 } } as never).children.length).toBeLessThanOrEqual(3); for (const k of STATIONS) expect(stationMesh(k).getObjectByName('move')).toBeTruthy(); expect(wallSegs(READY.saw).length).toBeLessThan(9); });
});
describe('設備で作る物', () => {
  it('物の番号が重ならず、材料があれば作れて、水の入れ物はもどる', async () => { const ids = new Map<string, string>(); for (const [k, i] of Object.entries(ITEMS)) if (i.atlasId) { expect(ids.get(i.atlasId), `${k} ${i.atlasId}`).toBeUndefined(); ids.set(i.atlasId, k); } const s = new WorldStore(); await s.open(); const c = new Camp(s); await s.change(h => { Object.assign(h.items, { clay: 1, water_bark: 1 }); return []; }); expect((await craftAtBench(c, s, goodsAt('potter')[0] as never, [], 5)).n).toBe(1); expect(s.bag).toMatchObject({ raw_ware: 2, bark_container: 1 }); for (const g of GOODS) for (const i of [...Object.keys(g.need), ...(g.tools ?? [])]) expect(ITEMS[i] ?? i === 'flour', i).toBeTruthy(); expect(smelt({ raw_ware: 2, raw_jar: 1 }, { fuel: 'charcoal', n: 2, air: 0, vent: 'open', pot: false, brick: false })).toMatchObject({ key: 'ware', out: { ware: 2, jar: 1 } }); });
});
