import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it } from 'vitest';
import type { Vec3 } from '@et/sim/cubesphere';
import { CROPS } from '@et/game/village';
import { peopleForCell, type Person } from '@et/game/people';
import { Camp, type House } from '../src/adventure/camp';
import { DAY_MS, type Kind } from '../src/adventure/nature';
import { MAX_TRIPS, VillageWork, type Spring } from '../src/adventure/village';
import { validFolk } from '../src/adventure/folk-save';
import { whatsAt } from '../src/world/trail';
import { makeBackup, parseBackup } from '../src/world/backup';
import { WorldStore } from '../src/world/store';
import { toDir } from '../src/world/geo';
const R = 6371000, P = { lat: 12, lon: 34 }, open = async () => { const s = new WorldStore(); await s.open(); return s; };
const someone = (job: Person['job'], diligent = 0): Person => { let p: Person | undefined; for (let i = 0; !p; i++) p = peopleForCell(5, i, 1, i, () => true)[0]; return { ...structuredClone(p), role: 'resident', job, met: true, kcal: 1500, traits: { ...p.traits, diligent } }; };
const KIND = { name: '木', parts: [{ item: 'dry_branch', stock: 3, regrow: 1, take: 1, axe: 3 }, { item: 'berries', stock: 4, regrow: 1, take: 2 }, { item: 'bark', stock: 2, regrow: 1, take: 1, blade: true }] } as unknown as Kind;
/** 物置1つの村。草木の残りは、保存された記録から */
const town = async (box: Record<string, number> = {}, more: Partial<House>[] = []) => {
  const s = await open(), c = new Camp(s); await c.op(() => true, (_, f, h) => { h.push({ id: 1, kind: 'storage', ...P, rot: 0, items: { ...box } }, ...more.map((m, i) => ({ id: i + 2, kind: 'farm', ...P, rot: 0, ...m }) as House)); f.push({ id: 1, lat: 12.0001, lon: 34, lit: false, fuel: 10 }); }); await c.found('はじまりの村', P);
  const nature = { stock: (id: string, k: Kind) => ({ ...Object.fromEntries(k.parts.map(p => [p.item, p.stock])), ...s.taken.get(id)?.stock }) }; return { s, c, v: new VillageWork(c, nature, R, () => 0.1), items: () => c.houses[0].items! };
};
const spring = (n = 1): Spring => ({ id: `n1:0/1/2/3:${n}`, k: KIND, at: toDir(P) as Vec3 }), good = () => 1;
beforeEach(() => { (globalThis as { indexedDB: IDBFactory }).indexedDB = new IDBFactory(); });

describe('村の仕事', () => {
  it('採集：採った分だけ草木が減って、物置に入る。持ち物は増えない。刃物のいる物は取らない', async () => {
    const { s, v, items } = await town(), p = someone('gather'), a = spring(); expect(await v.gather(p, a, 1)).toEqual([['dry_branch', 1], ['berries', 2]]); expect(items()).toEqual({ dry_branch: 1, berries: 2 }); expect(s.bag).toEqual({}); expect(s.taken.get(a.id)!.stock).toMatchObject({ dry_branch: 2, berries: 2, bark: 2 });
    for (let i = 0; i < 6; i++) await v.gather(p, a, 1); expect(items()).toEqual({ dry_branch: 3, berries: 4 }); expect(v.worth(a, p)).toBe(false); expect(p.skill!.gather).toBeGreaterThan(0.1); expect(new Camp(await open()).houses[0].items).toEqual({ dry_branch: 3, berries: 4 });
  });
  it('2人が同時に同じ木から採っても、残りより多くは取れない', async () => { const { v, items } = await town(), a = spring(); await Promise.all(Array.from({ length: 8 }, () => v.gather(someone('gather'), a, 1))); expect(items().berries).toBeLessThanOrEqual(4); expect(items().dry_branch).toBeLessThanOrEqual(3); });
  it('畑：植える・水をやる・収穫する。種と水は物置から。川が近ければ入れ物でくめる', async () => {
    const q = CROPS.berry, { c, v, items } = await town({ berries: q.seedN, bark_container: 1 }, [{}]), p = someone('farm'); let j = v.farmJob(good, false)!; expect(j).toMatchObject({ act: 'sow' }); expect(await v.farm(p, { ...j, seed: 'berry' }, 1)).toBe(true); expect(items().berries).toBeUndefined(); expect(v.farmJob(good, true)).toBeNull();
    c.houses[1].crop!.moist = 0; expect(v.farmJob(good, false)).toBeNull(); j = v.farmJob(good, true)!; expect(j.act).toBe('water'); await v.farm(p, j, 1); expect(c.houses[1].crop!.moist).toBe(1); expect(items().bark_container).toBe(1);
    c.houses[1].crop!.growth = 1; j = v.farmJob(good, false)!; expect(await v.farm(p, j, 1)).toEqual([[q.seed, q.yieldN]]); expect(await v.farm(p, j, 1)).toBeNull(); expect(items()[q.seed]).toBe(q.yieldN); expect(v.farmJob(() => 0, false)).toBeNull();
  });
  it('料理：物置の材料が減って、料理が入る。火口が無ければ作れない', async () => {
    const { c, v, items } = await town({ raw_meat: 2 }), p = someone('cook'); expect(v.dish()).toBeNull(); expect(await v.cook(p, 1)).toBeNull(); await v.bring([['dry_grass', 1], ['dry_branch', 3]], 1); const d = v.dish()!; expect(d).toBeTruthy(); const got = await v.cook(p, 1); expect(got).toEqual([[d.id, 1]]); expect(items().raw_meat ?? 0).toBeLessThan(2); expect(items().dry_grass).toBeUndefined(); expect(c.fires[0].lit).toBe(true); expect(c.fires[0].fuel).toBeGreaterThan(30);
  });
  it('おなかがすくと物置から食べる。生肉は食べない', async () => { const { v, items } = await town({ raw_meat: 1, cooked_meat: 1 }), p = someone('gather'); p.bag = []; p.kcal = 300; expect(await v.eat(p)).toBe('cooked_meat'); expect(p.kcal).toBeGreaterThan(300); expect(await v.eat(p)).toBeNull(); expect(items()).toEqual({ raw_meat: 1 }); });
  it('留守の間：時間に合わせて進み、上限がある。物は草木の残りより増えない。続けて呼んでも増えない', async () => {
    const { c, v, items } = await town(), l = Array.from({ length: 40 }, (_, i) => spring(i)), p = someone('gather'); expect(await v.catchUp([p], () => l, good, false)).toEqual({}); c.clock.skew += 5 * 60000; const a = await v.catchUp([p], () => l, good, false); expect(a.dry_branch).toBe(3); c.clock.skew += 9 * DAY_MS; const b = await v.catchUp([p], () => l, good, false); expect(b.dry_branch).toBe(MAX_TRIPS); expect(items().dry_branch).toBe(3 + MAX_TRIPS); expect(await v.catchUp([p], () => l, good, false)).toEqual({});
    c.clock.skew += 9 * DAY_MS; const one = [spring(99)], d = await v.catchUp([p, someone('hunt')], () => one, good, false); expect(d).toEqual({ dry_branch: 3, berries: 4 }); await c.tearDown(1); c.clock.skew += DAY_MS; expect(await v.catchUp([p], () => l, good, false)).toEqual({});
  });
  it('寝る所と、村の段階。遠くの建物は数えない', async () => { const { v } = await town({ cooked_meat: 10 }, [{ kind: 'bed' }, { kind: 'shelter' }, { kind: 'cabin', stage: 10 }, { kind: 'cabin', stage: 25 }, { kind: 'shelter', lat: 12.1 }, { kind: 'fence' }]); expect(v.beds().map(b => b.id)).toEqual([2, 3, 3, 5, 5]); expect(v.stage(0).name).toBe('小さな集落'); expect(v.stage(2).name).toBe('小さな集落'); expect(v.days(0)).toBeGreaterThan(v.days(3)); });
});
describe('村の記録', () => {
  it('名前と住民が残り、控えにも入る。一覧に出る。壊れた記録は受け取らない', async () => {
    const { s, c } = await town({ stone: 1 }), p = someone('gather'); p.skill = { gather: 0.4 }; const f = { key: 'a#0', ...P, homeLat: 12, homeLon: 34, p: { ...p, memories: [] } }; expect(validFolk(f)).toBe(true); expect(validFolk({ ...f, p: { ...f.p, job: 'king' } })).toBe(false); expect(validFolk({ ...f, p: { ...f.p, skill: { gather: 9 } } })).toBe(false); await s.change(h => { h.people = [f]; h.items.stone = 1; return []; });
    expect(await c.found('  ', null)).toBe(false); expect(await c.found('川の村', null)).toBe(true); expect(c.village).toMatchObject({ name: '川の村', lat: 12 }); expect(new Camp(await open()).village!.name).toBe('川の村'); expect(whatsAt(s, P)[0]).toContain('川の村'); expect(whatsAt(s, P)[0]).toContain(p.name);
    const t = JSON.stringify(makeBackup([], [], null, new Date(), s.bagRecord, [])); expect(parseBackup(t).bag!.village!.name).toBe('川の村'); const x = JSON.parse(t); x.bag.village.lat = 999; expect(() => parseBackup(JSON.stringify(x))).toThrow();
  });
});
