import 'fake-indexeddb/auto';
import { cropYield, harvestOf, poured } from '../src/adventure/soil';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it } from 'vitest';
import type { Vec3 } from '@et/sim/cubesphere';
import { CROPS } from '@et/game/village';
import { peopleForCell, skillOf, type Person } from '@et/game/people';
import { ready } from '../src/adventure/guests';
import { Camp, type House } from '../src/adventure/camp';
import { type Kind } from '../src/adventure/nature';
import { VillageWork, type Spring } from '../src/adventure/village';
import { chase } from '../src/adventure/away';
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
    c.houses[1].crop!.moist = 0; expect(v.farmJob(good, false)).toBeNull(); j = v.farmJob(good, true)!; expect(j.act).toBe('water'); await v.farm(p, j, 1); expect(c.houses[1].crop!.moist).toBe(poured(c.houses[1].crop!.kind, 0)); expect(items().bark_container).toBe(1);
    c.houses[1].crop!.growth = 1; j = v.farmJob(good, false)!; const sk = harvestOf('berry', { skill: skillOf(p, 'farm') }); expect(sk).toBeGreaterThanOrEqual(cropYield('berry')); expect(await v.farm(p, j, 1)).toEqual([[q.seed, sk]]); expect(await v.farm(p, j, 1)).toBeNull(); expect(items()[q.seed]).toBe(sk); expect(v.farmJob(() => 0, false)).toBeNull();
  });
  it('料理：物置の材料が減って、料理が入る。火口が無ければ作れない', async () => {
    const { c, v, items } = await town({ raw_meat: 2 }), p = someone('cook'); expect(v.dish()).toBeNull(); expect(await v.cook(p, 1)).toBeNull(); await v.bring([['dry_grass', 1], ['dry_branch', 3]], 1); const d = v.dish()!; expect(d).toBeTruthy(); const got = await v.cook(p, 1); expect(got).toEqual([[d.id, 2]]); /* 材料のある分を、まとめて焼く */ expect(items().raw_meat ?? 0).toBe(0); expect(items().dry_grass).toBeUndefined(); expect(c.fires[0].lit).toBe(true); expect(c.fires[0].fuel).toBeGreaterThan(30);
  });
  it('採集は、近くの草木を続けて回る。入れ物と慣れで、回る数がふえる。ほかの人が向かう草木と、遠い草木は選ばない', async () => {
    const { v, items, s } = await town(), p = someone('gather'), q = { ...someone('gather'), skill: { gather: 1 } }, at = (m: number) => toDir({ lat: P.lat + m / 111195, lon: P.lon }) as Vec3, l = [0, 10, 20, 30, 40, 400].map((m, i) => ({ ...spring(i + 1), at: at(m) })); p.skill = { gather: 0.1 };
    expect(v.stops(p)).toBe(3); expect(v.stops(q)).toBe(5); const a = v.round(l[0], p, 'a', l, () => true); expect(a.map(x => x.id)).toEqual([l[0], l[1], l[2]].map(x => x.id)); expect(v.open(l[1], 'b')).toBe(false); expect(v.round(l[3], q, 'b', l, () => true).map(x => x.id)).toEqual([l[3].id, l[4].id]);
    const got = await v.gather(p, a, 1); expect(got).toEqual([['dry_branch', 3], ['berries', 6]]); expect(items()).toEqual({ dry_branch: 3, berries: 6 }); for (const x of a) expect(s.taken.get(x.id)!.stock.berries).toBe(2); expect(v.open(l[1], 'b')).toBe(true); await v.bring([['bark_container', 1]], 1); expect(v.stops(p)).toBe(5);
  });
  it('料理は、慣れるほど1回に多く焼ける。まいておく種は、まとめて焼くときも残す', async () => { const { v } = await town({ acorn: 30, dry_grass: 3 }), p = someone('cook'); p.skill = { cook: 0 }; const d = v.dish()!; expect(d.id).toBe('roast_acorn'); expect(v.batch(p, d)).toBe(3); p.skill = { cook: 1 }; expect(v.batch(p, d)).toBe(6); v.keep = { acorn: 28 }; expect(v.batch(p, d)).toBe(2); });
  it('狩りには、矢があれば物置の弓を借りる。しとめるたびに、矢が1本減る。道具・腕・人数で当たりやすくなる', async () => {
    const { v, items } = await town({ bow: 1, arrow: 1 }); expect(v.bow()).toEqual({ id: 'bow', ammo: 'arrow' }); expect(await v.bring([['raw_meat', 2]], 1)).toEqual([['raw_meat', 2]]); expect(items()).toEqual({ bow: 1, raw_meat: 2 }); expect(v.bow()).toBeNull(); expect(await v.bring([['raw_meat', 1]], 1)).toBeTruthy();
    const base = chase(0.2, 0.5, 0.2, 0); expect(chase(0.42, 0.5, 0.2, 0)).toBeGreaterThan(base); expect(chase(0.2, 0.5, 0.9, 0)).toBeGreaterThan(base); expect(chase(0.2, 0.5, 0.2, 2)).toBeCloseTo(base + 0.1); expect(chase(0.2, 0.5, 0.2, 9)).toBeCloseTo(base + 0.15);
  });
  it('釣った魚も、村の料理になり、住民が食べる', async () => { const { v, items } = await town({ raw_fish: 2, dry_grass: 1, dry_branch: 3 }), p = someone('cook'), d = v.dish()!; expect(d).toBeTruthy(); await v.cook(p, 1); const dish = Object.keys(items()).find(i => /fish/.test(i) && i !== 'raw_fish')!; expect(dish).toBeTruthy(); p.bag = []; p.kcal = 300; expect(await v.eat(p)).toBe(dish); });
  it('おなかがすくと物置から食べる。生肉は食べない', async () => { const { v, items } = await town({ raw_meat: 1, cooked_meat: 1 }), p = someone('gather'); p.bag = []; p.kcal = 300; expect(await v.eat(p)).toBe('cooked_meat'); expect(p.kcal).toBeGreaterThan(300); expect(await v.eat(p)).toBeNull(); expect(items()).toEqual({ raw_meat: 1 }); });
  it('寝る所と、村の段階。遠くの建物は数えない', async () => { const { v } = await town({ cooked_meat: 10 }, [{ kind: 'bed' }, { kind: 'shelter' }, { kind: 'cabin', stage: 10 }, { kind: 'cabin', stage: 25 }, { kind: 'shelter', lat: 12.1 }, { kind: 'fence' }]); expect(v.beds().map(b => b.id)).toEqual([3, 3, 5, 5, 2]); expect(v.stage(0).name).toBe('小さな集落'); expect(v.stage(2).name).toBe('小さな集落'); expect(v.days(0)).toBeGreaterThan(v.days(3)); });
});
describe('村の記録', () => {
  it('名前と住民が残り、控えにも入る。一覧に出る。壊れた記録は受け取らない', async () => {
    const { s, c } = await town({ stone: 1 }), p = someone('gather'); p.skill = { gather: 0.4 }; const f = { key: 'a#0', ...P, homeLat: 12, homeLon: 34, p: { ...p, memories: [] } }; expect(validFolk(f)).toBe(true); expect(validFolk({ ...f, p: { ...f.p, job: 'king' } })).toBe(false); expect(validFolk({ ...f, p: { ...f.p, skill: { gather: 9 } } })).toBe(false); await s.change(h => { h.people = [f]; h.items.stone = 1; return []; });
    expect(await c.found('  ', null)).toBe(false); expect(await c.found('川の村', null)).toBe(true); expect(c.village).toMatchObject({ name: '川の村', lat: 12 }); expect(new Camp(await open()).village!.name).toBe('川の村'); expect(whatsAt(s, P)[0]).toContain('川の村'); expect(whatsAt(s, P)[0]).toContain(p.name);
    const t = JSON.stringify(makeBackup([], [], null, new Date(), s.bagRecord, [])); expect(parseBackup(t).bag!.village!.name).toBe('川の村'); const x = JSON.parse(t); x.bag.village.lat = 999; expect(() => parseBackup(JSON.stringify(x))).toThrow();
  });
  it('葉が無ければ、枯れ草で小屋を建てる。畑の数と、来る人の数は、食べ物と寝床に合わせる', async () => {
    const { c, v, items } = await town({ branch: 8, cord: 2, dry_grass: 6 }), p = someone('build'); expect(v.buildJob(2)).toMatchObject({ act: 'raise', kind: 'shelter' }); v.spare = 2; expect(v.buildJob(0)).toMatchObject({ kind: 'shelter' }); v.spare = 0; expect(v.buildJob(0)).toBeNull(); expect(await v.raise(p, 'shelter', { lat: c.village!.lat, lon: c.village!.lon }, 0, 1)).toBe(true); expect(items()).toEqual({}); expect(v.beds().length).toBe(2); expect(Object.keys(v.needs(4))).toEqual(expect.arrayContaining(['branch', 'dry_grass'])); v.plots = 7; expect(v.ahead(0).farm).toBe(7);
    const T = { pop: 9, food: 3, beds: 3, jobs: {}, shops: 0, safe: 0, tech: 0, tempC: 15, room: true }; expect(ready(T)).toBe(1); expect(ready({ ...T, food: 0 })).toBeCloseTo(0.3); expect(ready({ ...T, beds: 0 })).toBeLessThan(0.5); expect(ready({ ...T, pop: 2, food: 0, beds: 0 })).toBe(1);
  });
  it('畑を分け合う：ほかの人が向かっている畑は選ばず、時間がたつと代わりに行く。畑と小屋は、先に要る物の材料をとっておく', async () => {
    const { c, v } = await town({ berries: 30, branch: 9, stone: 2, cord: 2, dry_grass: 9 }, [{}, {}]); const a = v.farmJob(good, false, 'a')!; v.hold(`plot:${a.farm.id}`, 'a', 30); const b = v.farmJob(good, false, 'b')!; expect(b.farm.id).not.toBe(a.farm.id); v.hold(`plot:${b.farm.id}`, 'b', 30); expect(v.farmJob(good, false, 'c')).toBeNull(); expect(v.farmJob(good, false, 'a')!.farm.id).toBe(a.farm.id); expect(v.farmWork(good, false)).toBe(2); c.at = c.now() + 31 * 60_000; expect(v.farmJob(good, false, 'c')).not.toBeNull(); c.at = null;
    v.plots = 3; v.roofs = 2; v.first = 'farm'; expect(v.buildJob(2)).toMatchObject({ kind: 'farm' }); v.hold('farm:a', 'a'); expect(v.buildJob(2, 'b')).toMatchObject({ kind: 'shelter' }); v.drop('farm:a'); v.first = 'home'; expect(v.buildJob(2)).toMatchObject({ kind: 'shelter' }); v.rest('shelter'); expect(v.buildJob(2)).toMatchObject({ kind: 'bed' }); v.rest('bed'); expect(v.buildJob(2)).toMatchObject({ kind: 'farm' });
  });
  it('まいておく種は食べずにとっておく。来た人には、余っている分から出す', async () => { const { v, items } = await town({ berries: 30 }); v.keep = { berries: 25 }; expect(v.seeds('berries')).toBe(25); expect(await v.meal()).toBe(false); v.keep = {}; expect(await v.meal()).toBe(true); expect(items().berries).toBe(21); });
});
