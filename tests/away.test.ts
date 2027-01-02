import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Vec3 } from '@et/sim/cubesphere';
import { parseEarth } from '@et/earth/data';
import { ALL_SPECIES, plantById } from '@et/game/catalog';
import { foodKcal, peopleForCell } from '@et/game/people';
import { parseGeo } from '../src/earth/geo-data';
import { AwayLife, MAX_DAYS, digest } from '../src/adventure/away';
import { validAway, type Report } from '../src/adventure/away-save';
import { Camp, hourAt, type House } from '../src/adventure/camp';
import { Digging } from '../src/adventure/dig';
import { litres } from '../src/adventure/dig-tools';
import type { Fellow } from '../src/adventure/folk-save';
import { DAY_MS, Nature, type Kind } from '../src/adventure/nature';
import { Foreman, type Host } from '../src/adventure/orders';
import { People, type Folk, type Help } from '../src/adventure/people';
import { seek } from '../src/adventure/seek';
import { VillageWork } from '../src/adventure/village';
import { Wild, type Plant } from '../src/adventure/wild';
import { Edits } from '../src/terrain/edit';
import { gentle, groundRadius } from '../src/terrain/node';
import { WorldTerrain } from '../src/terrain/terrain';
import { terrainSource } from '../src/terrain/world';
import { comb, unit } from '../src/terrain/vec';
import { makeBackup, parseBackup } from '../src/world/backup';
import { WorldClock, clock } from '../src/world/clock';
import { toGeo } from '../src/world/geo';
import { goodCells } from '../src/world/places';
import { runAll } from '../src/adventure/machines';
import { WorldStore, landKey, type Hands } from '../src/world/store';
import { frameOf } from '../src/adventure/yard';
import { leadsFor, legOf, seen, veinAt } from '../src/adventure/far';
import { validLead } from '../src/adventure/scout-save';
import { gains, likes, stockOf, valueAt } from '../src/adventure/trade';
import { validPartner } from '../src/adventure/trade-save';
import { worth } from '../src/adventure/guests';
import { Peoples } from '../src/world/peoples';
import { parseOres } from '../src/world/ores';
import { TimeFlow } from '../src/adventure/time-flow';
const load = (p: string) => { const b = gunzipSync(readFileSync(p)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length) as ArrayBuffer; };
const e = parseEarth(load('vendor/earth-terrarium/public/earth/earth-data.bin')), g = parseGeo(load('data/earth/earth-geo.bin'), e), T = new WorldTerrain(terrainSource(e, g)), cl = { tempC: e.f.tempC, precipMm: e.f.precipMm };
const ME = goodCells(e.cells, c => e.env(c)).map(c => [0, 1, 2].map(i => T.grid.center[c * 3 + i]) as Vec3).filter((d, i) => i % 23 === 5 && gentle(T, d) > 0.9 && T.sample(d).bank > 80)[0], W = frameOf({ ...toGeo(ME), rot: 0 });
const dirAt = (p: { lat: number; lon: number }) => frameOf({ ...p, rot: 0 }).d as Vec3;
const spot = (x: number, z: number) => unit(comb([ME, 1], [W.x, x / T.R], [W.z, z / T.R])), at = (x: number, z: number) => ({ ...toGeo(spot(x, z)), rot: 0 }), tick = () => new Promise(r => setImmediate(r)), HOUR = 3600_000;
const LEAF = plantById('broadleaf')!, KIND: Kind = { plant: LEAF, label: '', icon: '', parts: LEAF.parts, atlasId: null }, BUSH: Kind = { ...KIND, parts: [{ item: 'berries', stock: 5, regrow: 2, take: 3 }] }, STONE: Kind = { ...KIND, parts: [{ item: 'stone', stock: 2, regrow: 0, take: 1 }] };
const SOMEONE = (() => { for (let k = 0; ; k++) { const p = peopleForCell(7, k, 5, 100, () => true)[0]; if (p) return p; } })();
const DEER = ALL_SPECIES.find(s => s.huntable && s.temperament === 'shy' && s.yields.raw_meat)!;
let date = 0; const pass = (ms: number) => { date += ms; vi.setSystemTime(date); };
beforeEach(() => { (globalThis as { indexedDB: IDBFactory }).indexedDB = new IDBFactory(); vi.useFakeTimers({ toFake: ['Date'] }); date = Math.max(date, 1.8e12) + 400 * 86400_000; vi.setSystemTime(date); clock.start(); });
afterEach(() => vi.useRealTimers());

const PEOPLES = new Peoples({ at: d => { const q = T.plain(d, 900, false); return { land: q.kind !== 'sea' && q.kind !== 'lake' && q.height > 0, height: q.height, bank: q.bank }; }, env: d => e.env(T.grid.cellAt(d[0], d[1], d[2])), found: () => [] }, T.R);
interface O { box?: Record<string, number>; jobs?: (Fellow['job'] | 'wait')[]; more?: Partial<House>[]; trees?: number; stones?: number; bushes?: number; water?: boolean; village?: boolean; again?: WorldStore; p?: Partial<Fellow>; me?: Vec3; fire?: boolean; ores?: boolean; trade?: boolean }
const ORES = parseOres(load('data/earth/earth-ores.bin'), e, g), G2 = Object.assign(Object.create(Object.getPrototypeOf(g)), g, { ores: ORES });
async function world(o: O = {}) {
  const s = o.again ?? new WorldStore(); if (!o.again) await s.open(); const E = T.edit = new Edits([...s.land.values()].map(l => ({ key: landKey(l), cells: l.cells }))), D = new Digging(T, E, cl, o.ores ? G2 as never : g), camp = new Camp(s, () => 0.5), nature = new Nature(T, e, s, () => camp.now()); camp.begin(toGeo(ME).lon);
  if (!o.again) { await camp.op(() => true, (_, f, h) => { h.push({ id: 1, kind: 'storage', ...at(14, 0), items: { ...o.box } }, ...(o.more ?? []).map((m, i) => ({ id: i + 2, kind: 'farm', ...at(18 + i * 4, 8), ...m }) as House)); if (o.fire) f.push({ id: 1, ...at(12, 6), lit: false, fuel: 0 }); }); if (o.village !== false) await camp.found('はじまりの村', at(14, 0)); }
  const P = new People(T, s, () => 0.5); if (!o.again) (o.jobs ?? []).forEach((j, k) => P.all.push((P as any).make(`t#${k}`, { ...structuredClone(SOMEONE), id: 100 + k, name: `人${k}`, met: true, role: j === 'wait' ? 'wait' : 'resident', job: j === 'wait' ? null : j, trust: 80, kcal: 2200, energy: 90, bag: [], traits: { kind: 0.5, brave: 0.5, curious: 0.5, diligent: 0.5, social: 0.5 }, ...o.p }, spot(9 + k, 3), spot(12 + k, 3)) as Folk));
  const wild = (n: number, k: Kind, shape: number, base: number): Plant[] => Array.from({ length: n }, (_, i) => ({ id: `n1:0/${shape < 4 ? 15 : 17}/${base}/1:${i}`, k, shape, size: 1, at: spot(-8 + (i % 8) * 2.5 - 4, Math.floor(i / 8) * 2.5 - 3) })), plants = [...wild(o.trees ?? 0, KIND, 0, 1), ...wild(o.stones ?? 0, STONE, 7, 2), ...wild(o.bushes ?? 0, BUSH, 9, 3)];
  const w = { t: 100, me: o.me ?? spot(0, 3000), told: [] as string[], said: [] as string[] }, gap = (a: Vec3, b: Vec3) => Math.hypot(...comb([a, 1], [b, -1])) * T.R; let line: Promise<unknown> = Promise.resolve(); let A: AwayLife;
  const host: Host = { ...(o.trade && { group: (id: string) => PEOPLES.byId(id) }), ...(o.ores && { leg: (c: Vec3, l: number, r: number) => legOf(T, c, l, r), seen: (c: Vec3, way: Vec3[], who: string) => seen(ORES, T.R, c, way, camp.now(), who), vein: (i: string, d: Vec3, not: never[]) => veinAt(D, ORES, s.leads, i, d, not, () => false) }), D, R: T.R, houses: () => camp.houses, nature, clock: () => A?.clock ?? w.t, now: () => camp.now(), trees: inside => plants.filter(t => t.shape === 0 && inside(t.at) && !nature.felled(t.id)).map(t => ({ ...t, k: t.k! })), fruit: () => { const b = plants.find(p => p.shape === 9 && nature.stock(p.id, p.k!).berries >= 1); return b ? { ...b, k: b.k! } : null; }, banks: () => [], worms: () => false, water: () => o.water === false ? null : spot(-20, 5), snap: () => P.snap(), folk: () => P.all, orders: () => s.orders, say: t => { if (A.busy) A.note(t); else w.said.push(t); }, discover: (id, p) => s.discover(id, 'got', p), toppled: () => {}, picked: () => {}, freed: f => { f.task = null; }, oops: x => { throw x; },
    commit: (moves, work, live) => { const run = async () => { let land: ReturnType<Digging['patches']> = []; const ok = await camp.op(q => { const h = q as unknown as Hands, r = work(h); if (!r) return false; const m = moves(); if (m.length) { for (const x of m) expect(E.now(x.v.f, x.v.i, x.v.j)).toBe(x.v.now); land = D.patches(m); h.land = land; } return r as never; }, (live ?? (() => {})) as never); if (ok) for (const p of land) E.set(p); return ok; }, p = line.then(run); line = p.catch(() => {}); return p; } };
  const F = new Foreman(host), H = new VillageWork(camp, nature, T.R, () => 0.3); let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, oops: unknown[] = [];
  A = new AwayLife({ R: T.R, store: s, camp, people: P, foreman: F, hamlet: H, nature, me: () => w.me, clock: () => w.t, around: () => plants, settled: async () => { for (let l; l !== line;) { l = line; await l; } await s.settled(); }, suit: () => 1, wet: () => o.water !== false, site: () => ({ at: at(20, -6), rot: 0 }), game: () => [DEER, DEER, DEER], rain: () => false, tend: () => { runAll(camp.houses, camp.now(), T.R); camp.grow(() => ({ tempC: 20, suit: 1 })); camp.keepAll(() => [], true); }, ready: () => true, shown: () => {}, told: x => { w.told.push(x.id); }, oops: x => { oops.push(x); } }, rnd);
  const help: Help = { find: () => null, duty: f => !!F.of(f), needs: f => F.needs(f), work: f => F.of(f) ? F.next(f) : null };
  /** 目の前か遠くかを、ゲームと同じ順で進める */
  const run = async (sec: number, until: () => boolean = () => false, dt = 0.1) => { for (let i = 0; i < sec / dt && !until(); i++) { w.t += dt; camp.clock.min += dt; pass(dt * 1000); A.tick(20); P.step(dt, dt, w.t, { me: w.me, day: 1, hour: 10, asleep: false, foe: null }, help, p => p); await tick(); } for (let k = 0; k < 6; k++) await tick(); await A.idle(); expect(oops).toEqual([]); };
  /** 閉じていた間の分を、終わりまで進める */
  const settle = async () => { let n = 0; do { A.tick(1000); await A.idle(); if (++n > 4000) throw new Error('終わらない'); } while (A.catching); await s.flush(); expect(oops).toEqual([]); };
  const items = () => camp.houses[0].items ?? {}, all = (i: string) => camp.houses.reduce((a, h) => a + (h.items?.[i] ?? 0), 0) + F.list.reduce((a, x) => a + (x.pile[i] ?? 0), 0) + P.all.reduce((a, f) => a + (f.p.bag.find(b => b[0] === i)?.[1] ?? 0), 0);
  const dirt = () => { let v = 0; for (const p of E.all()) { const [f, x, y] = p.key.split('/').map(Number); for (let k = 0; k < p.cells.length; k += 3) v -= p.cells[k + 1] * D.area({ f, i: x * 64 + p.cells[k] % 64, j: y * 64 + (p.cells[k] >> 6) } as never); } return v; }, held = () => ['soil', 'sand', 'clay', 'stone'].reduce((a, i) => a + camp.houses.reduce((q, h) => q + (h.items?.[i] ?? 0) * 250, 0) + F.list.reduce((q, x) => q + (x.pile[i] ?? 0) * 250, 0) + P.all.reduce((q, f) => q + litres({ items: Object.fromEntries(f.p.bag), loose: f.p.loose ?? {} }, i), 0), 0);
  return { s, E, D, camp, P, F, H, A, w, run, settle, items, all, dirt, held, nature, gap, plants, report: (id = 'v') => A.data.sites.find(x => x.id === id)?.report };
}
/** 閉じて、時間がたってから、保存した物だけで開き直す */
const reopen = async (a: Awaited<ReturnType<typeof world>>, ms: number, o: O = {}) => { await a.P.save(true); await a.camp.save(); a.A.stop(); pass(ms); clock.start(); const s = new WorldStore(); await s.open(); return world({ ...o, again: s }); };
const pit = (P: People) => ({ kind: 'dig' as const, ...at(0, 0), w: 2, h: 2, level: groundRadius(T, ME).r - T.R - 1, who: P.all.map(f => f.key), box: 1 });

describe('遠くの資源', () => {
  it('8つの方角を歩き、道から見えた鉱脈だけを、帰ってから地図にのせる。そこへ通って、鉱石を村へ運ぶ', async () => {
    const x = await world({ ores: true, box: { stone_pick: 4, stone_shovel: 4, cooked_meat: 400 }, jobs: [null, null, null, null] }), c = spot(14, 0), way = [0, 1, 2, 3, 4, 5, 6, 7].map(l => legOf(T, c, l, 3000)); for (const w of way) for (const d of w) expect(T.sample(d, 60).kind).toBe('land'); expect(x.s.leads).toEqual([]);
    const o = (await x.F.add({ kind: 'scout', ...at(14, 0), w: 1, h: 1, level: 3000, who: x.P.all.map(f => f.key), box: 1 }))!; expect(o.total).toBe(8); await x.run(12000, () => !x.F.list.some(q => q.state === 'on'), 2); expect(x.F.list.some(q => q.state === 'on')).toBe(false); const l = x.s.leads; expect(l.length).toBeGreaterThan(0); expect(l.every(validLead)).toBe(true); expect(x.P.all.every(f => f.p.hp === undefined || f.p.hp > 60)).toBe(true);
    for (const a of l) { const d = unit(comb([dirAt(a), 1])); let m = Infinity; for (const w of way) { let p = c; for (const q of [...w, c]) { for (let k = 0; k <= 40; k++) m = Math.min(m, x.gap(unit(comb([p, 1 - k / 40], [q, k / 40])), d)); p = q; } } expect(m).toBeLessThan(260); }
    const near = new Set(ORES.near(c, 350).flatMap(q => [...q.b.sys.cap, ...q.b.sys.deep].map(k => k[0]))), item = l.find(q => !near.has(q.item) && q.item.endsWith('_ore') || q.item === 'bog_iron')?.item ?? l.find(q => !near.has(q.item))?.item; if (!item) throw new Error('遠くだけにある鉱石が無い'); const far = leadsFor(l, item, c, T.R)[0].m; expect(far).toBeGreaterThan(350);
    const before = x.items()[item] ?? 0, b = (await x.F.add({ kind: 'mine', ...at(14, 0), w: 1, h: 1, who: x.P.all.map(f => f.key), box: 1, item, level2: 6 }))!; expect(b).toBeTruthy(); expect(x.gap(dirAt(b), c)).toBeGreaterThan(300); await x.run(20000, () => !x.F.list.some(q => q.state === 'on'), 2); expect((x.items()[item] ?? 0) - before).toBeGreaterThanOrEqual(1); console.log('FAR', item, Math.round(far), JSON.stringify(x.items()), x.camp.now() / DAY_MS);
    const y = await reopen(x, 1000, { ores: true }); expect(y.s.leads).toEqual(x.s.leads);
  }, 240000);
  it('こわれた鉱脈の記録は読まない', () => { const l = { id: '1_2_3', item: 'iron_ore', lat: 1, lon: 2, at: 1, who: 'ミオ' }; expect(validLead(l)).toBe(true); expect(validLead({ ...l, who: '<b>' })).toBe(false); expect(validLead({ ...l, lat: 99 })).toBe(false); expect(validLead({ ...l, item: 'Iron' })).toBe(false); });
});
describe('隊商', () => {
  const near = () => PEOPLES.near(spot(14, 0), 200).find(x => x.km > 20 && PEOPLES.crossing(x.g.d, spot(14, 0)) === 'foot')!;
  it('ねうちの合う数だけ換わる。相手の産物はへり、日がたつと、もとの数までもどる', () => {
    const { g: G } = near(), want = G.goods.find(i => stockOf(G, undefined, 0)[i] > 0)!, s = stockOf(G, undefined, 0), give = { board: 20 }, n = gains(G, give, want, s); expect(n * worth(want)).toBeLessThanOrEqual(valueAt(G, give) + 1e-6); expect(gains(G, {}, want, s)).toBe(0); expect(gains(G, { board: 9999 }, want, s)).toBe(s[want]); expect(likes(G).every(i => !G.goods.includes(i))).toBe(true);
    const p = { id: G.id, at: 0, stock: { ...s, [want]: 0 }, trust: 4, times: 1 }; expect(stockOf(G, p, 0)[want]).toBe(0); expect(stockOf(G, p, 400 * DAY_MS)[want]).toBe(s[want]); expect(validPartner(p)).toBe(true); expect(validPartner({ ...p, trust: 900 })).toBe(false);
  });
  it('仲間が、弁当と荷を持って歩き、換えて帰る。物は消えも増えもしない。とちゅうで閉じても続きから歩く', async () => {
    const { g: G, km } = near(), want = Object.entries(stockOf(G, undefined, 0)).filter(([i, n]) => n >= 2 && worth(i) < 12 && !(foodKcal(i) > 0)).map(x => x[0])[0], x = await world({ trade: true, box: { cooked_meat: 300, board: 60 }, jobs: [null, null] }), who = x.P.all.map(f => f.key), n0 = stockOf(G, undefined, 0)[want];
    const o = (await x.F.add({ kind: 'trade', ...at(14, 0), w: 1, h: 1, who, box: 1, item: want, deal: { id: G.id, name: G.name, lat: G.lat, lon: G.lon, give: { board: 40 } } }))!; expect(o.total).toBe(2); await x.run(km / 32 * 1440 * 0.7, () => false, 4); expect(x.P.all.some(f => x.gap(f.d, spot(14, 0)) > 5000)).toBe(true); expect(x.all('board')).toBe(60);
    const y = await reopen(x, 1000, { trade: true }); await y.run(km / 32 * 1440 * 6, () => !y.F.list.some(q => q.state === 'on'), 4); expect(y.F.list.some(q => q.state === 'on')).toBe(false); const got = y.items()[want] ?? 0, P = y.s.partners[0]; expect(got).toBeGreaterThan(0); expect(P.id).toBe(G.id); expect(y.all('board') + (P.stock.board ?? 0)).toBe(60); expect(n0 - P.stock[want]).toBeGreaterThanOrEqual(got - 1); expect(n0 - P.stock[want]).toBeLessThanOrEqual(got); expect(y.P.all.every(f => (f.p.hp ?? 100) > 50 && y.gap(f.d, spot(14, 0)) < 300)).toBe(true);
  }, 240000);
});
describe('遠くの集落', () => {
  it('500 m より遠くでも掘り進み、終わる。土の量は合い、報告が残る', async () => {
    const x = await world({ box: { stone_shovel: 2, cooked_meat: 9 }, jobs: ['wait', 'wait'], village: false }), o = (await x.F.add(pit(x.P)))!; await x.run(3000, () => !x.F.list.some(q => q.state === 'on'), 1); expect(x.F.list.length).toBe(0); expect(Math.abs(x.dirt() - x.held())).toBeLessThan(1); expect(x.dirt()).toBeGreaterThan(o.total * 900); expect(x.w.said).toEqual([]);
    const r = x.report(`o${o.id}`)!; expect(r.news.some(t => t.includes('終わりました'))).toBe(true); expect(Object.values(r.got).reduce((a, n) => a + n, 0)).toBeGreaterThan(8); expect(r.offline).toBeUndefined(); expect(x.w.told).toEqual([]); x.w.me = spot(0, 60); await x.run(3); expect(x.w.told).toEqual([`o${o.id}`]); expect(x.P.all.every(f => !f.away)).toBe(true);
  }, 60000);
  it('近くと遠くを何度も切り替えても、材料は増えも減りもしない', async () => {
    const x = await world({ box: { stone_shovel: 2, stone_axe: 2 }, jobs: ['wait', 'wait', 'gather'], stones: 20, trees: 6 }); await x.F.add({ ...pit(x.P), who: ['t#0', 't#1'] }); let live = 0, far = 0;
    for (let i = 0; i < 24; i++) { x.w.me = i % 2 ? spot(0, 30) : spot(0, 2500); await x.run(25, () => false, 0.25); if (x.P.all.some(f => f.away)) far++; else live++; expect(Math.abs(x.dirt() - x.held() + (40 - x.plants.filter(p => p.shape === 7).reduce((a, p) => a + x.nature.stock(p.id, p.k!).stone, 0)) * 250)).toBeLessThan(1); expect(x.all('stone_shovel')).toBe(2); }
    expect(live).toBeGreaterThan(8); expect(far).toBeGreaterThan(8); expect(x.dirt()).toBeGreaterThan(300);
  }, 90000);
  it('近づくと、とちゅうの用事をやめて、いるはずの所に立つ。遠くへ飛ばない', async () => {
    const x = await world({ box: {}, jobs: ['gather'], stones: 24 }); await x.run(40, () => false, 0.5); const f = x.P.all[0]; expect(f.away).toBe(true); x.w.me = spot(0, 100); await x.run(0.3); expect(f.away).toBe(false); expect(x.gap(f.d, spot(0, 0))).toBeLessThan(40); let max = 0, d = f.d; for (let i = 0; i < 40; i++) { await x.run(0.1); max = Math.max(max, x.gap(d, f.d)); d = f.d; } expect(max).toBeLessThan(0.6);
  });
  it('道具や材料が足りないと止まり、わけが分かる。無いところから物は出ない', async () => {
    const x = await world({ box: { log: 1 }, jobs: ['cook', 'farm', 'wait'], trees: 8, fire: true, more: [{ kind: 'farm' }] }); await x.F.add({ kind: 'wood', ...at(0, 0), w: 12, h: 12, who: ['t#2'], box: 1 }); await x.run(600, () => false, 2); expect(x.all('log')).toBe(1); x.w.me = spot(0, 50); await x.run(3); const why = x.report()!.why.join(); expect(why).toContain('石斧'); expect(why).toContain('料理'); expect(why).toContain('種');
    expect(Object.keys(x.report()!.got).length).toBe(0);
  });
  it('村の外の作業は、村と別の所として数える。村がいくつあっても使える形', async () => {
    const x = await world({ box: { stone_shovel: 1 }, jobs: ['gather', 'wait'], stones: 20 }); await x.F.add({ kind: 'dig', ...at(900, 0), w: 2, h: 2, level: groundRadius(T, spot(900, 0)).r - T.R - 0.8, who: ['t#1'], box: null }); await x.run(700, () => false, 2); expect(x.A.data.sites.map(q => q.id).sort()).toEqual(['o1', 'v']); expect(x.report('v')!.got.stone).toBeGreaterThan(0); expect(validAway(JSON.parse(JSON.stringify(x.A.data)))).toBe(true); expect(x.A.reports.length).toBe(2);
  });
});

describe('閉じている間', () => {
  it('採集・狩り・料理・畑が、材料から食べ物までつながる。すぐ開き直しても増えない', async () => {
    const o: O = { stones: 10, bushes: 64, fire: true }, a = await world({ ...o, box: { dry_grass: 20, dry_branch: 30, amaranth: 12, bark_container: 1 }, jobs: ['gather', 'hunt', 'cook', 'farm'], more: [{ kind: 'farm' }, { kind: 'cabin', stage: 25 }] }); await a.run(1); const b = await reopen(a, 2 * HOUR, o); await b.settle(); const r = b.report()!; expect(r.offline).toBe(true); expect((r.to - r.from) / DAY_MS).toBeGreaterThan(4.9); expect(b.w.told).toEqual(['v']);
    expect(r.news.some(t => t.includes('しとめました'))).toBe(true); expect(Object.keys(r.ate).length).toBeGreaterThan(0); expect(r.used.dry_grass).toBeGreaterThan(0); expect(r.found.length).toBeGreaterThan(0); expect(r.folk.length).toBe(4); for (const f of b.P.all) { expect(f.p.hp).toBeGreaterThan(60); expect(f.p.kcal).toBeGreaterThan(50); expect(f.p.water).toBeGreaterThan(0.3); }
    expect(b.all('stone')).toBeLessThanOrEqual(20); const n = JSON.stringify(b.items()); const c = await reopen(b, 1000, o); await c.settle(); { const was = JSON.parse(n) as Record<string, number>, is = c.items() as Record<string, number>; for (const i of new Set([...Object.keys(was), ...Object.keys(is)])) { const d = (is[i] ?? 0) - (was[i] ?? 0); expect(d, i).toBeLessThanOrEqual(0); /* ちょうど食事どきの人が食べた分だけは、減ってよい */ if (!foodKcal(i)) expect(d, i).toBe(0); else expect(-d, i).toBeLessThanOrEqual(48); } } expect(Math.abs(c.report()!.to - b.report()!.to)).toBeLessThan(60_000);
    await c.A.read(c.A.data.sites[0]); const d = await reopen(c, HOUR, o); expect(d.report()!.read).toBe(true); await d.settle(); expect(d.report()!.read).toBeUndefined(); expect(d.report()!.from).toBeGreaterThan(r.to - 120000);
  }, 60000);
  it('アプリを切り替えて戻ったとき（画面は開いたまま）も、物置の食べ物を食べる。前に「食べ物が無い」と分かった印が、留守の間ずっと残らない', async () => {
    const x = await world({ jobs: ['build', 'build'] }); await x.run(5); for (const f of x.P.all) { f.p.kcal = 300; f.p.bag = []; x.F.needs(f); } await x.camp.op(() => true, (_, __, h) => { h[0].items = { cooked_meat: 60 }; }); pass(DAY_MS); await x.settle(); for (const f of x.P.all) expect(f.p.kcal).toBeGreaterThan(500);
  }, 60000);
  it('閉じている間も、機械に材料を運び、できた板を物置に入れる。丸太と板の数は合う', async () => {
    const x = await world({ jobs: ['wait', 'wait'], box: { log: 10, cooked_meat: 40, water_bark: 30 } }); await x.camp.op(() => true, (_, __, h) => { h.push({ id: 8, kind: 'waterwheel', ...at(-12, 0), watts: 2400, rpm: 10 } as House, { id: 9, kind: 'mill', ...at(-7, 0), mach: 'saw', cogs: 2, items: {}, part: 0, tick: x.camp.now() } as House); });
    await x.F.add({ kind: 'run', ...at(14, 0), w: 1, h: 1, who: ['t#0', 't#1'], box: 1, item: 'board', level2: 30 }); await x.run(1); pass(DAY_MS * 2); await x.settle(); expect(x.all('log') * 5 + x.all('board')).toBe(50); expect(x.items().board).toBeGreaterThanOrEqual(30);
  }, 60000);
  it('1年開かなくても、全滅しない。進むのは上限まで。物は草木の分より増えない', async () => {
    const o: O = { stones: 10, water: false }, a = await world({ ...o, box: {}, jobs: ['gather', 'gather', 'cook', null, 'hunt', 'build', 'farm', 'herd'] }); await a.run(1); const t0 = performance.now(), b = await reopen(a, 365 * 24 * HOUR, o); await b.settle(); expect(performance.now() - t0).toBeLessThan(30000); const r = b.report()!; expect((r.to - r.from) / DAY_MS).toBeLessThanOrEqual(MAX_DAYS); expect(b.P.all.length).toBe(8);
    for (const f of b.P.all) { expect(f.p.hp).toBeGreaterThanOrEqual(20); expect(f.p.role).toBe('resident'); } expect(b.items().stone).toBe(20); expect(r.why.join()).toContain('水がたりません'); const c = await reopen(b, 1000, o); await c.settle(); expect(c.items().stone).toBe(20);
  }, 90000);
  it('作業のとちゅうで閉じても、続きから終わる。土も道具も合う', async () => {
    const a = await world({ box: { stone_shovel: 2, cooked_meat: 20 }, jobs: ['wait', 'wait'], village: false }), o = (await a.F.add(pit(a.P)))!; await a.run(120, () => a.F.progress(o) > 0.2, 1); const p = a.F.progress(o); expect(p).toBeLessThan(0.8); const b = await reopen(a, 3 * HOUR); await b.settle(); expect(b.F.list.length).toBe(0); for (const f of b.P.all) { expect(f.p.hp).toBeGreaterThan(80); expect(f.p.water).toBeGreaterThan(0); expect(f.p.seen).toBeUndefined(); } expect(Math.abs(b.dirt() - b.held())).toBeLessThan(1); expect(b.all('stone_shovel')).toBe(2);
  }, 60000);
  it('計算のとちゅうで落ちたら、その分は無かったことになり、次に同じだけ進む', async () => {
    const o: O = { stones: 200 }, a = await world({ ...o, box: {}, jobs: ['gather', 'gather'] }); await a.run(1); const b = await reopen(a, HOUR, o); for (let i = 0; i < 20 && (b.items().stone ?? 0) < 3; i++) { b.A.tick(0); await b.A.idle(); } expect(b.items().stone).toBeGreaterThan(2); // 保存せずに落ちた
    const s = new WorldStore(); await s.open(); expect(s.camp.houses[0].items?.stone ?? 0).toBeLessThanOrEqual(1); expect([...s.taken.values()].length).toBeLessThanOrEqual(1); const c = await world({ ...o, again: s }); await c.settle(); const left = c.plants.reduce((n, p) => n + c.nature.stock(p.id, p.k!).stone, 0); expect(left + c.all('stone')).toBe(400);
  }, 60000);
  it('「止める」にすると、閉じている間は食べも働きもしない。遠くでの仕事は続く', async () => {
    const o: O = { stones: 40 }, a = await world({ ...o, box: {}, jobs: ['gather'] }); await a.run(1); await a.A.setOff(true); const b = await reopen(a, 5 * HOUR, o), k = b.P.all[0].p.kcal; await b.settle(); expect(b.items().stone ?? 0).toBeLessThanOrEqual(1); expect(b.P.all[0].p.kcal).toBeCloseTo(k, 0); await b.run(200, () => false, 1); expect(b.items().stone).toBeGreaterThan(1); pass(5 * HOUR); const n = b.items().stone; await b.settle(); expect(b.items().stone).toBeLessThanOrEqual(n + 7); /* 向かっていた1回分（1人が回るのは7か所まで）だけ */ await b.A.setOff(false); expect(b.s.away!.off).toBeUndefined();
  });
  it('報告：完成した物・作った物・増えた物・減った物に分ける。食べ物は、食べた分を引いて日数にする。前の形の報告も読める', () => {
    const r: Report = { from: 0, to: 1, news: ['🔨 たろが、簡易住居を建てました', '🌱 はなが、畑を作りました', '🔥 はなが、焚き火を作りました', '🏹 たろが、ノロジカをしとめました', '🏹 はなが、ノロジカをしとめました', '石斧がこわれました'], got: { walnut: 50, log: 3, raw_meat: 9 }, ate: { walnut: 10 }, used: { log: 5 }, found: [], why: [], folk: [], built: { shelter: 2, farm: 1 }, made: { stone_axe: 1 } };
    const g = digest(r, 2); expect(g.plus).toEqual({ walnut: 40, raw_meat: 9 }); expect(g.minus).toEqual({ log: 2 }); expect(g.days).toBeCloseTo(40 * foodKcal('walnut') / 4000); expect(g.news).toEqual(['🔥 はなが、焚き火を作りました', '石斧がこわれました', '🏹 狩りの獲物：ノロジカ']); const { built: _, made: __, ...old } = r; expect(digest(old, 2).news[0]).toContain('簡易住居');
    expect(validAway({ sites: [{ id: 'v', lat: 1, lon: 2, report: r }] })).toBe(true); expect(validAway({ sites: [{ id: 'v', lat: 1, lon: 2, report: old }] })).toBe(true); expect(validAway({ sites: [{ id: 'v', lat: 1, lon: 2, report: { ...r, built: { shelter: -1 } } }] })).toBe(false);
  });
  it('端末の時計を戻したり、もう一度進めたりしても、同じ時間の分は1回だけ', async () => {
    const o: O = { stones: 300 }, a = await world({ ...o, box: {}, jobs: ['gather'] }); await a.run(1); const b = await reopen(a, HOUR, o); await b.settle(); const n = b.items().stone, day = b.camp.now(); expect(n).toBeGreaterThan(5);
    const again = async (from: typeof b, ms: number) => { await from.P.save(true); await from.camp.save(); pass(ms); const s = new WorldStore(); await s.open(); /* アプリを開き直すと、時計も新しく始まる */ (clock as unknown as { val: number }).val = 0; clock.start(s.camp.clock!.at); return world({ ...o, again: s }); };
    const c = await again(b, -HOUR); expect(c.camp.now()).toBeGreaterThanOrEqual(day); expect(clock.behind).toBe(true); await c.settle(); expect(c.items().stone - n).toBeLessThanOrEqual(1); /* とちゅうだった1回分だけ */ const d = await again(c, HOUR - 60000); await d.settle(); expect(d.items().stone - n).toBeLessThanOrEqual(1);
  });
  it('控えに入って戻る。前の版の記録も、そのまま読める', async () => {
    const a = await world({ box: {}, jobs: ['gather'], stones: 30 }); await a.run(200, () => false, 2); await a.P.save(true); const t = JSON.stringify(makeBackup([], [], null, new Date(0), a.s.bagRecord, [])), back = parseBackup(t); expect(back.bag!.away!.sites.length).toBe(1); expect(back.bag!.people![0].p.seen).toBeGreaterThan(0); const old = JSON.parse(t); delete old.bag.away; delete old.bag.people[0].p.seen; delete old.bag.clock.at; expect(parseBackup(JSON.stringify(old)).bag!.away).toBeUndefined(); old.bag.away = { sites: [{ id: 'v', lat: 999, lon: 0 }] }; expect(() => parseBackup(JSON.stringify(old))).toThrow();
  });
});

describe('時計・遠くの草木・自動運営のもと', () => {
  it('時計：後戻りしない。戻っている間は、開いている時間だけ進む。サイトの時計で直す', () => {
    let d = 1e12, t = 0; const c = new WorldClock(() => d, () => t); c.start(1e12 + 5e6); expect(c.behind).toBe(true); expect(c.now()).toBe(1e12 + 5e6); d += 1000; t += 1000; expect(c.now()).toBe(1e12 + 5e6 + 1000); d += 1e8; t += 10; expect(c.now()).toBe(d); d -= 1e7; t += 500; const n = c.now(); expect(n).toBeGreaterThan(d); const e2 = new WorldClock(() => d + 9e8, () => t); e2.trust(d); e2.start(0); expect(e2.now()).toBe(d);
  });
  it('遠くの草木は、近くで見える物と同じ番号・同じ場所。掘った所には無い', async () => {
    const x = await world(), N = x.nature, l = new Wild(T, cl, N).around(ME, 400), byId = new Map(l.map(p => [p.id, p])); let n = 0; for (const i of ['stone', 'dry_grass', 'branch']) { const f = seek(T, cl, N, ME, i); if (f) { n++; expect(byId.has(f.id)).toBe(true); expect(x.gap(byId.get(f.id)!.at, unit(f.at))).toBeLessThan(0.01); } } expect(n).toBeGreaterThan(1); expect(new Set(l.filter(p => p.k).map(p => p.id)).size).toBe(l.filter(p => p.k).length);
  });
});

describe('時間の操作', () => {
  type W = Awaited<ReturnType<typeof world>>; const NOW = async () => {}, other = () => { (globalThis as { indexedDB: IDBFactory }).indexedDB = new IDBFactory(); };
  const flowOf = (x: W, o: { foe?: () => string | null; guests?: () => number[]; water?: boolean; home?: boolean } = {}) => { const seen: string[] = [], f = new TimeFlow({ camp: x.camp, away: x.A, people: x.P, hamlet: x.H, env: () => ({ airC: 20, fireHeat: 0, bed: false, shelter: false, wet: false, clothing: 0 }), rain: () => false, hour: () => hourAt(x.camp.clock.min, toGeo(ME).lon), water: () => o.water !== false, home: () => o.home !== false, foe: o.foe ?? (() => null), guests: o.guests ?? (() => []), tend: () => { runAll(x.camp.houses, x.camp.now(), T.R); x.camp.grow(() => ({ tempC: 20, suit: 1 })); return []; }, hourly: () => {}, clock: m => { x.w.t += m; }, flush: () => x.s.flush(), changed: y => { if (y) seen.push(y); }, oops: q => { throw q; } }); f.slice = 0; return { f, seen }; };
  it('止めている間は、閉じていても進まない。動かすと、止めた所から続く', async () => {
    const x = await world({ jobs: ['gather'], bushes: 20, box: { berries: 200 } }), { f } = flowOf(x); await x.run(5); const t = x.camp.now(), crowd = JSON.stringify(x.items()); f.pause(); await x.s.settled(); pass(8 * HOUR); expect(x.camp.now()).toBe(t);
    const b = new WorldStore(); await b.open(); expect(b.camp.clock!.hold).toBe(t); clock.start(b.camp.clock?.at ?? 0); const y = await world({ again: b, bushes: 20 }), g = flowOf(y); expect(g.f.mode).toBe('pause'); pass(5 * HOUR); await y.settle(); expect(y.camp.now()).toBe(t); expect(JSON.stringify(y.items())).toBe(crowd);
    g.f.play(); expect(y.camp.clock.hold).toBeUndefined(); expect(Math.abs(y.camp.now() - t)).toBeLessThan(50); y.A.tick(20); await y.A.idle(); expect(y.A.catching).toBeNull(); pass(60_000); expect(y.camp.now() - t).toBeGreaterThan(59_000);
  });
  it('描かない早送りは、閉じていた間の計算と同じ結果になる。食べ物は減り、材料の合計は合う', async () => {
    const o: O = { jobs: ['gather', 'hunt'], bushes: 24, trees: 6, box: { berries: 300, stone_axe: 1 } }, a = await world(o); other(); const z = await world(o), { f } = flowOf(a, { home: false }); z.A.tick(1); await z.A.idle(); const r = await f.skip(1, false, () => {}, NOW); pass(DAY_MS); await z.settle();
    expect(r.why).toBe(''); expect(r.days).toBeCloseTo(1, 2); expect(f.mode).toBe('play'); expect(a.A.catching).toBeNull(); const n = (x: W) => foodKcal('berries') * x.all('berries'); expect(a.all('berries')).toBe(z.all('berries')); expect(a.items()).toEqual(z.items()); expect(n(a)).toBeGreaterThan(0); for (const q of a.P.all) expect(q.p.kcal).toBeGreaterThan(500); expect(a.report()!.to - a.report()!.from).toBeGreaterThan(0.9 * DAY_MS); expect(a.report()!.offline).toBeUndefined();
  });
  it('主人公も、村の食べ物を食べる。無ければ、飢える前に止まる', async () => {
    const x = await world({ jobs: ['gather'], box: { berries: 400 } }), { f } = flowOf(x), n = x.all('berries'); await f.skip(3, false, () => {}, NOW); expect(x.camp.body.kcal).toBeGreaterThan(900); expect(x.camp.body.fatigue).toBeLessThan(100); expect(x.camp.body.hp).toBeGreaterThan(80); expect(n - x.all('berries')).toBeGreaterThan(50);
    other(); const y = await world({ village: false }), g = flowOf(y, { home: false }), r = await g.f.skip(10, false, () => {}, NOW); expect(r.why).toBe('あなたの食べ物がありません'); expect(r.days).toBeLessThan(3); expect(y.camp.body.hp).toBeGreaterThan(40);
  });
  it('遠い水場では、くんだ水を飲み、入れ物は残る。水が無ければ止まる', async () => {
    const x = await world({ box: { walnut: 150, water_bark: 1 }, water: false }), { f } = flowOf(x, { water: false }), r = await f.skip(9, false, () => {}, NOW); expect(r.why).toMatch('飲み水'); expect(x.all('water_bark') + x.all('bark_container')).toBe(1);
  });
  it('早送りでは、選んだ倍率で進む。計算が残っている間は先へ進めない。歩くと（play）もとの速さ', async () => {
    const x = await world({ jobs: ['gather'], bushes: 20, box: { berries: 300 }, me: spot(5, 0) }), { f } = flowOf(x), t = x.camp.now(); f.fast(10); for (let i = 0; i < 300; i++) { pass(100); x.w.t += 0.1; x.camp.clock.min += 0.1; x.A.tick(4); f.frame(0.1); x.A.pose(x.w.t); await tick(); await x.A.idle(); } const m = (x.camp.now() - t) / 60_000 * 60; expect(m).toBeGreaterThan(270); expect(m).toBeLessThan(305); expect(x.P.all[0].away).toBe(true);
    f.play(); x.A.tick(4); await x.A.idle(); x.A.tick(4); await x.A.idle(); expect(x.P.all[0].away).toBeFalsy(); expect(x.w.told).toEqual([]); const q = x.camp.now(); pass(10_000); expect(x.camp.now() - q).toBe(10_000);
  });
  it('危ないとき・旅人・初めての物で止まる。同じわけでは、2日は止めない', async () => {
    let foe: string | null = null, here: number[] = []; const x = await world({ jobs: ['gather'], box: { berries: 400 } }), { f, seen } = flowOf(x, { foe: () => foe, guests: () => here }); f.fast(5); foe = 'ヒグマ'; f.frame(0.5); await tick(); await x.A.idle(); for (let i = 0; i < 5; i++) await tick(); expect(seen).toEqual(['ヒグマが近くにいます']); expect(f.mode).toBe('play'); foe = null;
    let n = 0; const r = await f.skip(10, true, () => { if (++n === 3) here = [4]; }, NOW); expect(r.why).toBe('旅人が着きました'); expect(r.days).toBeLessThan(10); const all = await f.skip(1, false, () => { here = [4, 5]; }, NOW); expect(all.why).toBe(''); expect(all.notes).toContain('🎒 旅人が来ました');
    other(); const y = await world({ jobs: [null], box: { berries: 300 }, water: true }), g = flowOf(y), a = await g.f.skip(30, false, () => {}, NOW); expect(a.why).toMatch(/1日分より少なく/);
  });
  it('とちゅうで止められる。進めている間に閉じても、人の時刻が時計より先にならない', async () => {
    const x = await world({ jobs: ['gather'], bushes: 20, box: { berries: 300 } }), { f } = flowOf(x); let n = 0, checked = false; const r = await f.skip(20, false, () => { if (++n === 4) { void x.s.flush(); } if (n === 6) f.play(); }, async () => { await x.s.settled(); if (n === 5) { const b = new WorldStore(); await b.open(); const now = clock.now() + b.camp.clock!.skew; for (const q of b.folk) expect(q.p.seen ?? 0).toBeLessThanOrEqual(now + 1000); checked = true; } }); expect(checked).toBe(true); expect(r.why).toBe('ここで止めました'); expect(r.days).toBeLessThan(20); expect(f.mode).toBe('play');
  });
});
