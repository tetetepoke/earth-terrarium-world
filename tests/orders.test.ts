import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { beforeEach, describe, expect, it } from 'vitest';
import type { Vec3 } from '@et/sim/cubesphere';
import { parseEarth } from '@et/earth/data';
import { plantById } from '@et/game/catalog';
import { ITEMS } from '@et/game/data';
import { peopleForCell } from '@et/game/people';
import { parseGeo } from '../src/earth/geo-data';
import { Camp } from '../src/adventure/camp';
import { Digging } from '../src/adventure/dig';
import { litres } from '../src/adventure/dig-tools';
import { validFolk } from '../src/adventure/folk-save';
import { Nature, type Kind } from '../src/adventure/nature';
import { validOrder } from '../src/adventure/order-save';
import { ROOMS, roomFor, fishDef, land } from '../src/adventure/fish';
import { CARRY, Foreman, type Bank, apt, loadOf, type Host, type Tree } from '../src/adventure/orders';
import { People, type Folk, type Help, type Scene } from '../src/adventure/people';
import { Edits } from '../src/terrain/edit';
import { gentle, groundRadius } from '../src/terrain/node';
import { WorldTerrain } from '../src/terrain/terrain';
import { terrainSource } from '../src/terrain/world';
import { comb, flat, unit } from '../src/terrain/vec';
import { goodCells } from '../src/world/places';
import { toGeo } from '../src/world/geo';
import { makeBackup, parseBackup } from '../src/world/backup';
import { WorldStore, landKey, type Hands } from '../src/world/store';
import { poured } from '../src/adventure/soil';
import { frameOf } from '../src/adventure/yard';
import { gemKind } from '../src/adventure/ore-view';
import { veinFor } from '../src/adventure/mining';
import { parseOres } from '../src/world/ores';
import { dueOf, runAll } from '../src/adventure/machines';
import { READY, done } from '../src/adventure/hall';
import { Sites } from '../src/adventure/scout';
import { Steward } from '../src/adventure/steward';
import { VillageWork } from '../src/adventure/village';
const load = (p: string) => { const b = gunzipSync(readFileSync(p)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length) as ArrayBuffer; };
const e = parseEarth(load('vendor/earth-terrarium/public/earth/earth-data.bin')), g = parseGeo(load('data/earth/earth-geo.bin'), e), T = new WorldTerrain(terrainSource(e, g)), cl = { tempC: e.f.tempC, precipMm: e.f.precipMm };
const ME = goodCells(e.cells, c => e.env(c)).map(c => [0, 1, 2].map(i => T.grid.center[c * 3 + i]) as Vec3).filter((d, i) => i % 23 === 5 && gentle(T, d) > 0.9 && T.sample(d).bank > 80)[0], LOOK = flat([0.3, 1, 0.2], ME), W = frameOf({ ...toGeo(ME), rot: 0 });
const away = (x: number, z: number) => unit(comb([ME, 1], [W.x, x / T.R], [W.z, z / T.R])), at = (x: number, z: number) => ({ ...toGeo(away(x, z)), rot: 0 }), tick = () => new Promise(r => setImmediate(r));
const KIND: Kind = { plant: plantById('broadleaf')!, label: '', icon: '', parts: plantById('broadleaf')!.parts, atlasId: null }, BUSH: Kind = { ...KIND, parts: [{ item: 'berries', stock: 5, regrow: 2, take: 3 }] };
const SOMEONE = (() => { for (let k = 0; ; k++) { const p = peopleForCell(7, k, 5, 100, () => true)[0]; if (p) return p; } })();
beforeEach(() => { (globalThis as { indexedDB: IDBFactory }).indexedDB = new IDBFactory(); });

/** 仲間 n 人と物置のある、小さな世界。画面が無いこと以外は、ゲームと同じ部品を使う */
async function world(n: number, box: Record<string, number> = {}, o: { trees?: number; fruit?: boolean; water?: boolean; banks?: (s: WorldStore, min: number) => Bank[]; mill?: boolean; again?: WorldStore } = {}) {
  const s = o.again ?? new WorldStore(); if (!o.again) await s.open(); const E = T.edit = new Edits([...s.land.values()].map(l => ({ key: landKey(l), cells: l.cells }))), D = new Digging(T, E, cl, g), camp = new Camp(s, () => 0.5), nature = new Nature(T, e, s, () => camp.now());
  if (!o.again) await camp.op(() => true, (_, __, h) => { h.push({ id: 1, kind: 'storage', ...at(14, 0), items: { ...box } }); });
  const P = new People(T, s, () => 0.5); if (!o.again) for (let k = 0; k < n; k++) { const p = SOMEONE; const f = (P as any).make(`t#${k}`, { ...structuredClone(p), id: 100 + k, name: `人${k}`, met: true, role: 'wait', trust: 80, kcal: 2200, energy: 90, bag: [], traits: { kind: 0.5, brave: 0.5, curious: 0.5, diligent: 0.5, social: 0.5 } }, away(9 + k, 3), away(12, 3)) as Folk; P.all.push(f); }
  const trees: Tree[] = Array.from({ length: o.trees ?? 0 }, (_, k) => ({ id: `n1:0/16/1/1:${k}`, k: KIND, shape: 0, size: 1, at: away((k % 4) * 2.5 - 4, Math.floor(k / 4) * 2.5 - 3) })), w = { t: 100, said: [] as string[], found: [] as string[], fail: false, commits: 0, max: 0 }; let line: Promise<unknown> = Promise.resolve();
  const host: Host = { D, R: T.R, houses: () => camp.houses, nature, clock: () => w.t, now: () => camp.now() + (o.banks || o.mill ? w.t * 1000 : 0), trees: inside => trees.filter(t => inside(t.at) && !nature.felled(t.id)), fruit: () => o.fruit ? { id: 'n1:0/17/1/1:3', k: BUSH, at: away(4, 9) } : null, water: () => o.water === false ? null : away(-20, 5), banks: () => o.banks ? o.banks(s, camp.now() / 1000 + w.t) : [], worms: () => true, hall: { owed: h => camp.owed(h), upTo: h => camp.upTo(h), rise: (l, id) => camp.rise(l, id) }, flow: () => ({ watts: 2400, rpm: 10, head: 1.8, flow: 0.8 }), snap: () => P.snap(), folk: () => P.all, orders: () => s.orders, say: t => { w.said.push(t); }, discover: async (id, p) => { const n = await s.discover(id, 'got', p); if (n) w.found.push(id); return n; }, toppled: () => {}, picked: () => {}, freed: f => { f.task = null; }, oops: x => { w.said.push(String(x)); },
    commit: (moves, work, live) => { const run = async () => { if (w.fail) throw new Error('保存できない'); let land: ReturnType<Digging['patches']> = []; const ok = await camp.op(q => { const h = q as unknown as Hands, r = work(h); if (!r) return false; const m = moves(); if (m.length) { for (const x of m) expect(E.now(x.v.f, x.v.i, x.v.j)).toBe(x.v.now); land = D.patches(m); h.land = land; } return r as never; }, (live ?? (() => {})) as never); if (ok) { w.commits++; for (const p of land) E.set(p); } return ok; }, p = line.then(run); line = p.catch(() => {}); return p; } };
  const F = new Foreman(host), scene = (): Scene => ({ me: away(0, -12), day: 1, hour: 10, asleep: false, foe: null }), help: Help = { find: () => null, duty: f => !!F.of(f), needs: f => F.needs(f), work: f => F.of(f) ? F.next(f) : null };
  const run = async (sec: number, until: () => boolean = () => false) => { const end = w.t + sec; while (w.t < end && !until()) { w.t += 0.1; if (o.mill) runAll(camp.houses, camp.now() + w.t * 1000, T.R); const old = P.all.map(f => f.d); P.step(0.1, 0.1, w.t, scene(), help, p => p); P.all.forEach((f, i) => { w.max = Math.max(w.max, Math.hypot(...comb([f.d, 1], [old[i], -1])) * T.R); }); await tick(); } for (let k = 0; k < 6; k++) await tick(); };
  const dirt = () => { let v = 0; for (const p of E.all()) { const [f, x, y] = p.key.split('/').map(Number); for (let k = 0; k < p.cells.length; k += 3) v -= p.cells[k + 1] * D.area({ f, i: x * 64 + p.cells[k] % 64, j: y * 64 + (p.cells[k] >> 6) } as never); } return v; };
  /** 物置・現場の山・仲間の荷物にある、その物の合計 [L] */ const held = () => ['soil', 'sand', 'clay', 'stone'].reduce((a, i) => a + camp.houses.reduce((s, h) => s + (h.items?.[i] ?? 0) * 250, 0) + F.list.reduce((s, x) => s + (x.pile[i] ?? 0) * 250, 0) + P.all.reduce((s, f) => s + litres({ items: Object.fromEntries(f.p.bag), loose: f.p.loose ?? {} }, i), 0), 0);
  return { s, E, D, camp, P, F, w, run, dirt, held, nature, items: () => camp.houses[0].items! };
}
const spread = (x: number, z: number, w: number) => { const h: number[] = []; for (let a = -4; a <= 4; a++) for (let b = -4; b <= 4; b++) h.push(groundRadius(T, away(x + a / 4 * w, z + b / 4 * w)).r); return Math.max(...h) - Math.min(...h); };

describe('仲間への指示', () => {
  it('姿を描いていない（画面の外の）仲間は、まとめて動かしても、同じ仕事を終える', async () => {
    const { F, P, w, run, dirt, held } = await world(3, { stone_shovel: 3 }); for (const f of P.all) f.drawn = false; await F.add({ kind: 'level', ...at(0, 0), w: 5, h: 5, who: P.all.map(f => f.key), box: 1 }); await run(1800, () => !F.list.some(x => x.state === 'on')); expect(F.list.length).toBe(0); expect(spread(0, 0, 5)).toBeLessThan(0.006); expect(Math.abs(dirt() - held())).toBeLessThan(1); expect(w.max).toBeLessThan(1.2);
  }, 60000);
  it('3人で整地する。歩いて行き、終わると平らになり、余った土は物置に入る。土の量は合う', async () => {
    const { F, P, w, run, dirt, held, items } = await world(3, { stone_shovel: 3 }), o = (await F.add({ kind: 'level', ...at(0, 0), w: 5, h: 5, who: P.all.map(f => f.key), box: 1 }))!; expect(o.total).toBeGreaterThan(2); const busy = new Set<string>(); let worst = 0;
    await run(1800, () => { for (const f of P.all) if (/掘って|盛って/.test(F.doing.get(f.key) ?? '')) busy.add(f.key); worst = Math.max(worst, ...P.all.map(f => loadOf(f.p))); return !F.list.some(x => x.state === 'on'); });
    expect(F.list.length).toBe(0); expect(w.said.some(t => t.includes('整地が終わりました'))).toBe(true); expect(spread(0, 0, 5)).toBeLessThan(0.006); expect(busy.size).toBe(3); expect(Math.abs(dirt() - held())).toBeLessThan(1); expect(worst).toBeLessThanOrEqual(CARRY + 1); expect(w.max).toBeLessThan(0.5); // 0.1秒で0.5 m より動かない＝瞬間移動しない
    expect(P.all.every(f => loadOf(f.p) < 1)).toBe(true); expect(Object.values(items()).every(n => Number.isInteger(n) && n > 0)).toBe(true); for (const f of P.all) expect(apt(f.p, 'dig')).toBeGreaterThan(0.25);
  }, 60000);
  it('人数が多いほど早く終わる。同じ所を2回掘らない', async () => {
    const time = async (n: number) => { (globalThis as { indexedDB: IDBFactory }).indexedDB = new IDBFactory(); const { F, P, w, run, dirt, held } = await world(n, { stone_shovel: 6 }); await F.add({ kind: 'dig', ...at(0, 0), w: 2, h: 2, level: groundRadius(T, ME).r - T.R - 1, who: P.all.map(f => f.key), box: 1 }); await run(4000, () => !F.list.some(x => x.state === 'on')); expect(F.list.length).toBe(0); expect(Math.abs(dirt() - held())).toBeLessThan(1); expect(groundRadius(T, ME).r - T.R).toBeLessThan(groundRadius(T, away(9, 9)).r - T.R + 5); return w.t; }; const one = await time(1), four = await time(4); expect(four - 100).toBeLessThan((one - 100) * 0.5);
  }, 90000);
  it('途中で閉じても、続きから再開する。荷物も道具も残る', async () => {
    const a = await world(2, { stone_shovel: 2 }), o = (await a.F.add({ kind: 'dig', ...at(0, 0), w: 2, h: 2, level: groundRadius(T, ME).r - T.R - 1, who: a.P.all.map(f => f.key), box: 1 }))!; await a.run(200, () => a.F.progress(o) > 0.35); await a.P.save(true); const p1 = a.F.progress(o), h1 = a.held(); expect(p1).toBeGreaterThan(0.3); expect(p1).toBeLessThan(0.9);
    const s = new WorldStore(); await s.open(); const b = await world(2, {}, { again: s }), q = b.F.list[0]; expect(q.who.length).toBe(2); expect(b.F.progress(q)).toBeCloseTo(p1, 1); expect(Math.abs(b.held() - h1)).toBeLessThan(260); expect(b.P.all.some(f => f.p.bag.some(x => x[0] === 'stone_shovel'))).toBe(true);
    await b.run(3000, () => !b.F.list.some(x => x.state === 'on')); expect(b.F.list.length).toBe(0); expect(Math.abs(b.dirt() - b.held())).toBeLessThan(1);
    const back = parseBackup(JSON.stringify(makeBackup([], [], null, new Date(0), a.s.bagRecord, [], [...a.s.land.values()]))); expect(back.bag!.orders!.length).toBe(1); const old = JSON.parse(JSON.stringify(back)); delete old.bag.orders; expect(parseBackup(JSON.stringify(old)).bag!.orders).toBeUndefined(); old.bag.orders = [{ ...o, w: 99 }]; expect(() => parseBackup(JSON.stringify(old))).toThrow();
  }, 90000);
  it('掘った穴を、物置の土で埋め戻す。土が無ければ待って知らせる', async () => {
    const { F, P, run, E, camp, D, dirt, held, items } = await world(2, { stone_shovel: 2 }); await F.add({ kind: 'dig', ...at(0, 0), w: 1.5, h: 1.5, level: groundRadius(T, ME).r - T.R - 0.8, who: P.all.map(f => f.key), box: 1 }); await run(2000, () => !F.list.some(x => x.state === 'on')); expect(E.at(ME)!.h).toBeLessThan(-0.5); const full = { ...items() };
    await camp.op(() => true, (_, __, h) => { h[0].items = { stone_shovel: 1 }; }); const o = (await F.add({ kind: 'fill', ...at(0, 0), w: 6, h: 6, who: P.all.map(f => f.key), box: 1 }))!; await run(60); expect(F.why.get(o.id)).toContain('土があと'); expect(F.progress(o)).toBeLessThan(0.1);
    await camp.op(() => true, (_, __, h) => { h[0].items = { ...full, soil: (full.soil ?? 0) + 12 }; }); await run(2000, () => !F.list.some(x => x.state === 'on')); expect(F.list.length).toBe(0); expect(Math.abs(E.at(ME)!.h)).toBeLessThan(0.002); expect(D.restore(F.frame(o), 6, 6)).toBe('none'); void dirt; void held;
  }, 90000);
  it('道具が無ければ物置へ取りに行く。岩は、つるはしが無いと掘れず、わけを知らせる', async () => {
    const { F, P, run, camp } = await world(1, { stone_shovel: 1 }), f = P.all[0], o = (await F.add({ kind: 'dig', ...at(0, 0), w: 1.5, h: 1.5, level: groundRadius(T, ME).r - T.R - 3.2, who: [f.key], box: 1 }))!; await run(20, () => f.p.bag.some(b => b[0] === 'stone_shovel')); expect(f.p.bag.some(b => b[0] === 'stone_shovel')).toBe(true); expect(camp.houses[0].items!.stone_shovel).toBeUndefined();
    await run(3000, () => (F.why.get(o.id) ?? '').includes('つるはし')); expect(F.why.get(o.id)).toContain('つるはし'); await camp.op(() => true, (_, __, h) => { h[0].items = { ...h[0].items, stone_pick: 1 }; }); await run(4000, () => !F.list.some(x => x.state === 'on')); expect(F.list.length).toBe(0); expect(camp.houses[0].items!.stone).toBeGreaterThan(0);
  }, 90000);
  it('木を切って運ぶ。1本の木から2人分は取れず、切った分だけ増える', async () => {
    const { F, P, run, items, nature, w } = await world(3, { stone_axe: 2, }, { trees: 6 }), o = (await F.add({ kind: 'wood', ...at(0, 0), w: 6, h: 6, who: P.all.map(f => f.key), box: 1 }))!; expect(o.total).toBe(6); await run(2500, () => !F.list.some(x => x.state === 'on')); expect(F.list.length).toBe(0); const one = nature.logs(0, 1); expect(items().log).toBe(one * 6); expect(items().branch).toBe(4 * 6); expect(items().bark).toBe(12); for (let k = 0; k < 6; k++) expect(nature.felled(`n1:0/16/1/1:${k}`)).toBe(true); expect(w.found.filter((x, i) => w.found.indexOf(x) !== i)).toEqual([]);
  }, 90000);
  it('物置に荷車があると、仲間が使い、少ない往復で運ぶ。物は増えも減りもしない', async () => {
    const trips = async (cart: boolean) => { (globalThis as { indexedDB: IDBFactory }).indexedDB = new IDBFactory(); const id = 'mk_3210000006', { F, P, run, camp, w } = await world(1, { log: 12, ...(cart && { [id]: 1 }) }); await camp.op(() => true, (_, __, h) => { h.push({ id: 2, kind: 'storage', ...at(-10, 4), items: {} }); }); await F.add({ kind: 'haul', ...at(14, 0), w: 1, h: 1, who: P.all.map(f => f.key), box: 2, from: 1, group: 'wood' }); const t = w.t; await run(4000, () => !F.list.some(x => x.state === 'on')); expect(camp.houses[1].items).toEqual({ log: 12 }); if (cart) { expect(P.all[0].p.bag.map(b => b[0])).toEqual([id]); expect(P.all[0].p.wear![id]).toBeGreaterThan(0); } return w.t - t; };
    const by = await trips(false), on = await trips(true); expect(on).toBeLessThan(by * 0.75);
  });
  it('材料を別の物置へ運ぶ。数は変わらない。物置が無いときは現場に積む', async () => {
    const { F, P, run, camp } = await world(2, { log: 7, stone: 20, cooked_meat: 3 }); await camp.op(() => true, (_, __, h) => { h.push({ id: 2, kind: 'storage', ...at(-10, 4), items: {} }); }); const o = (await F.add({ kind: 'haul', ...at(14, 0), w: 1, h: 1, who: P.all.map(f => f.key), box: 2, from: 1, group: 'all' }))!; expect(o.total).toBe(30); await run(2500, () => !F.list.some(x => x.state === 'on')); expect(camp.houses[1].items).toEqual({ log: 7, stone: 20, cooked_meat: 3 }); expect(camp.houses[0].items).toEqual({});
    await F.add({ kind: 'dig', ...at(0, 0), w: 1, h: 1, level: groundRadius(T, ME).r - T.R - 0.7, who: P.all.map(f => f.key), box: null }); await run(2500, () => !F.list.some(x => x.state === 'on')); expect(F.list.length).toBe(1); expect(F.list[0].state).toBe('done'); const n = Object.values(F.list[0].pile).reduce((a, x) => a + x, 0); expect(n).toBeGreaterThan(2); const got = await F.collect(F.list[0].id); expect(Object.values(got!).reduce((a, x) => a + x, 0)).toBe(n); expect(F.list.length).toBe(0);
  }, 90000);
  it('のどが渇くと水辺へ、おなかがすくと物置へ歩いて行き、戻って作業を続ける。食べた分は減る', async () => {
    const { F, P, run, items, w } = await world(1, { stone_shovel: 1, cooked_meat: 2 }), f = P.all[0]; const o = (await F.add({ kind: 'dig', ...at(0, 0), w: 2, h: 2, level: groundRadius(T, ME).r - T.R - 1, who: [f.key], box: 1 }))!; f.p.water = 0.5; f.p.kcal = 700; const seen: string[] = []; await run(200, () => { const d = F.doing.get(f.key) ?? ''; if (seen.at(-1) !== d) seen.push(d); return F.progress(o) > 0.1; }); expect(seen.some(x => x.includes('水を飲み'))).toBe(true); expect(seen.some(x => x.includes('食べに'))).toBe(true); expect(f.p.water!).toBeGreaterThan(2.5); expect(f.p.kcal).toBeGreaterThan(850); expect(items().cooked_meat ?? 0).toBeLessThan(2); expect(F.progress(o)).toBeGreaterThan(0.1); expect(w.max).toBeLessThan(0.5);
    f.p.energy = 5; await run(10); expect(f.p.doing).toBe('sleep'); const p0 = F.progress(o); f.p.energy = 90; f.p.doing = 'idle'; await run(120, () => F.progress(o) > p0 + 0.05); expect(F.progress(o)).toBeGreaterThan(p0 + 0.05);
  }, 90000);
  it('食べ物も水も無ければ、湧いてはこない。弱るが倒れず、働きが遅くなる。木の実があれば採って食べる', async () => {
    const { P, run } = await world(1, {}, { water: false }), f = P.all[0]; f.p.role = 'resident'; f.p.kcal = 100; f.p.water = 0; await run(120); expect(f.p.bag).toEqual([]); expect(f.p.kcal).toBeLessThan(100); expect(f.p.hp!).toBeLessThan(100); expect(f.p.hp!).toBeGreaterThanOrEqual(20);
    (globalThis as { indexedDB: IDBFactory }).indexedDB = new IDBFactory(); const b = await world(1, {}, { fruit: true }), q = b.P.all[0]; q.p.role = 'resident'; q.p.kcal = 100; await b.run(90, () => q.p.kcal > 100); expect(q.p.kcal).toBeGreaterThan(100); expect(b.nature.stock('n1:0/17/1/1:3', BUSH).berries).toBeLessThan(5);
  }, 60000);
  it('保存できなければ、荷物も地面も変わらない。次にまたやり直す', async () => {
    const { F, P, run, w, E, items } = await world(1, { stone_shovel: 1 }), f = P.all[0]; const o = (await F.add({ kind: 'dig', ...at(0, 0), w: 1.5, h: 1.5, level: groundRadius(T, ME).r - T.R - 0.6, who: [f.key], box: 1 }))!; w.fail = true; await run(40); expect(f.p.bag).toEqual([]); expect(E.size).toBe(0); expect(items().stone_shovel).toBe(1); w.fail = false; await run(60, () => F.progress(o) > 0); expect(F.progress(o)).toBeGreaterThan(0);
  }, 60000);
  it('休む・再開・人を替える・やめる。1人は1つの指示だけ', async () => {
    const { F, P, run } = await world(2, { stone_shovel: 2 }), a = (await F.add({ kind: 'dig', ...at(0, 0), w: 2, h: 2, level: groundRadius(T, ME).r - T.R - 1, who: P.all.map(f => f.key), box: 1 }))!; await run(30); await F.pause(a.id, false); const p = F.progress(F.list[0]); await run(30); expect(F.progress(F.list[0])).toBe(p); expect(F.eta(F.list[0])).toBeNull(); await F.pause(a.id, true); await run(30); expect(F.progress(F.list[0])).toBeGreaterThan(p); expect(F.eta(F.list[0])).toBeGreaterThan(0);
    const b = (await F.add({ kind: 'dig', ...at(-9, -9), w: 1, h: 1, level: groundRadius(T, away(-9, -9)).r - T.R - 1, who: [P.all[0].key], box: 1 }))!; expect(F.list.find(o => o.id === a.id)!.who).toEqual([P.all[1].key]); await F.close(b.id); expect(F.held(P.all[0])).toBeNull(); expect(F.list.length).toBe(1);
  }, 60000);
  it('作業時間の見積もりが、実際と大きくずれない', async () => {
    for (const [n, w, h, deep] of [[1, 2, 2, 1], [3, 5, 5, 0], [4, 3, 3, 1.5]] as const) { (globalThis as { indexedDB: IDBFactory }).indexedDB = new IDBFactory(); const a = await world(n, { stone_shovel: 4 }), o = (await a.F.add({ kind: deep ? 'dig' : 'level', ...at(0, 0), w, h, ...(deep && { level: groundRadius(T, ME).r - T.R - deep }), who: a.P.all.map(f => f.key), box: 1 }))!, g = a.F.guess(o, a.P.all.map(f => f.p)); await a.run(4000, () => !a.F.list.some(x => x.state === 'on')); const real = a.w.t - 100; expect(real / g).toBeGreaterThan(0.45); expect(real / g).toBeLessThan(2.2); }
  }, 90000);
  it('仲間の荷物と道具を、受け取ったりわたしたりできる。数は合う', async () => { const { F, P, s } = await world(1), f = P.all[0]; await s.change(h => { h.items.stone_shovel = 1; h.wear.stone_shovel = 7; return []; }); expect(await F.lend(f, 'stone_shovel')).toBe(true); expect(s.bag.stone_shovel).toBeUndefined(); expect(f.p.wear!.stone_shovel).toBe(7); expect(await F.lend(f, 'stone_shovel')).toBe(false); expect(await F.take(f, 'stone_shovel')).toBe(true); expect(s.bag.stone_shovel).toBe(1); expect(s.wear.stone_shovel).toBe(7); expect(f.p.bag).toEqual([]); });
  it('記録の形：こわれた指示は読まない。前の人の記録は、そのまま読める', async () => { const { P } = await world(1); const f = P.snap()[0]; expect(validFolk(f)).toBe(true); expect(validFolk({ ...f, p: { ...f.p, water: 9 } })).toBe(false); const o = { id: 1, kind: 'level', ...at(0, 0), w: 5, h: 5, who: ['a'], box: null, total: 3, done: 0, state: 'on', made: 1, pile: {}, loose: {} }; expect(validOrder(o)).toBe(true); for (const x of [{ kind: 'war' }, { w: 0 }, { w: 40 }, { who: [3] }, { pile: { soil: -1 } }, { state: 'x' }, { box: 1.5 }]) expect(validOrder({ ...o, ...x })).toBe(false); expect(ITEMS.log).toBeTruthy(); void LOOK; });
  it('水くみ：物置の空の入れ物に水をくみ、数だけもどす', async () => {
    const { F, P, w, run, items } = await world(2, { bark_container: 6 }), o = (await F.add({ kind: 'draw', ...at(0, 0), w: 1, h: 1, who: P.all.map(f => f.key), box: 1 }))!; expect(o.total).toBe(6); await run(400, () => !F.list.some(x => x.state === 'on')); expect(F.list.length).toBe(0); expect(items().water_bark).toBe(6); expect(items().bark_container ?? 0).toBe(0); expect(w.said.some(t => t.includes('水くみが終わりました（6杯）'))).toBe(true); expect(w.max).toBeLessThan(0.5);
    const none = await world(1, {}); expect(await none.F.add({ kind: 'draw', ...at(0, 0), w: 1, h: 1, who: ['t#0'], box: 1 })).toBeNull();
  }, 60000);
  it('水やり：乾いた畑だけに水をやり、しめっている間は待つ。水路の近くの畑には、やらない', async () => {
    const { F, P, run, camp, items } = await world(1, { bark_container: 2 }); await camp.op(() => true, (_, __, h) => { const c = { kind: 'berry', growth: 0.1, moist: 0.05, at: camp.now() }; h.push({ id: 2, kind: 'farm', ...at(3, 0), crop: { ...c } }, { id: 3, kind: 'farm', ...at(-3, 0), crop: { ...c }, wet: 0.7 }); }); const o = (await F.add({ kind: 'water', ...at(0, 0), w: 10, h: 10, who: ['t#0'], box: null }))!; expect(o.total).toBe(2); expect(F.progress(o)).toBe(0.5);
    await run(300, () => F.progress(F.list[0]) === 1); const [, a, b] = camp.houses; expect(a.crop!.moist).toBeCloseTo(poured('berry', 0.05)); expect(b.crop!.moist).toBe(0.05); await run(30); expect(F.list[0].state).toBe('on'); expect(F.list[0].done).toBe(1); expect(F.doing.get('t#0')).toContain('しめっている'); expect((items().bark_container ?? 0) + P.all[0].p.bag.reduce((s, [i, n]) => s + (/bark/.test(i) ? n : 0), 0)).toBe(2); expect(validOrder(F.list[0])).toBe(true);
  }, 60000);
  it('水路：仲間が、水から遠い奥から掘る。できた形は、計画どおりに下る', async () => {
    const { F, P, run, D, dirt, held } = await world(2, { stone_shovel: 2 }), lv = groundRadius(T, ME).r - T.R - 0.5, o = (await F.add({ kind: 'canal', ...at(0, 0), w: 0.6, h: 13, level: lv, who: P.all.map(f => f.key), box: 1 }))!; expect(validOrder(o)).toBe(true); const Fr = F.frame(o), bed = (z: number) => groundRadius(T, unit(comb([Fr.at, 1], [Fr.z, z / T.R]))).r - T.R; const near0 = bed(-12), far0 = bed(12); let far = 0; await run(4000, () => { if (!far && far0 - bed(12) > 0.3) far = near0 - bed(-12) < 0.05 ? 1 : 2; return !F.list.some(x => x.state === 'on'); }); expect(F.list.length).toBe(0); expect(far).toBe(1); for (let z = -11; z < 12; z += 1.5) expect(bed(z + 1.5)).toBeLessThan(bed(z) + 0.12); expect(D.canal(Fr, 0.6, 13, lv)).toBe('none'); expect(Math.abs(dirt() - held())).toBeLessThan(1);
  }, 120000);
  it('釣り：竿を物置から取り、えさを探し、釣った魚を物置へ運ぶ。魚が減ったら少し残して待つ。釣りつくさない', async () => {
    const zones = ['1/1/1', '2/2/2'], banks = (s: WorldStore, min: number): Bank[] => zones.map((zone, k) => ({ stand: away(-18, 4 + k * 6), at: away(-22, 4 + k * 6), zone, water: 'river', fish: [fishDef('CL-A030')!, fishDef('A00123')!], left: roomFor(s.fish, zone, 'river', min) }));
    const { F, P, s, w, run, items, camp } = await world(2, { rod_wood: 2 }, { banks }), o = (await F.add({ kind: 'fish', ...at(-18, 4), w: 1, h: 1, level: 40, who: P.all.map(f => f.key), box: 1 }))!; expect(o.total).toBe(40); await run(2400, () => /増える/.test(F.why.get(o.id) ?? '')); expect(F.why.get(o.id)).toContain('増えるのを待っています'); for (const b of banks(s, camp.now() / 1000 + w.t)) expect(b.left).toBeGreaterThanOrEqual(2); await run(300, () => P.all.every(f => !f.p.bag.some(([i]) => i === 'raw_fish'))); const n = items().raw_fish ?? 0; expect(n).toBeGreaterThan(0); /* おなかがすくと食べるので、物置の数は釣れた数より少ないことがある */ expect(F.list[0].done).toBeGreaterThan(3); expect(F.list[0].done).toBeGreaterThanOrEqual(n - 1); expect(Object.values(s.fish!.log).reduce((a, c) => a + c.n, 0)).toBeGreaterThan(3); expect(w.found.length).toBeGreaterThan(0); expect(w.max).toBeLessThan(0.5); expect(P.all.some(f => apt(f.p, 'fish') > 0.26)).toBe(true); expect(validOrder(F.list[0])).toBe(true);
    const none = await world(1, {}, { banks }), q = (await none.F.add({ kind: 'fish', ...at(-18, 4), w: 1, h: 1, level: 5, who: ['t#0'], box: 1 }))!; await none.run(20); expect(none.F.why.get(q.id)).toContain('釣り竿がありません');
  }, 120000);
  it('魚の数は切り捨てで数える。3匹と出る所で1匹釣っても、2匹は残る', () => {
    for (let k = 0; k < 400; k++) { const min = 100 + k * 1.37, l = { log: {}, taken: { z: [ROOMS.river - 2 - k / 400, 90] as [number, number] } }; if (roomFor(l, 'z', 'river', min) <= 2) continue; const h = { items: {}, fish: l }; land(h, fishDef('CL-A030')!, 1, 'river', 'z', min, 0); expect(roomFor(h.fish, 'z', 'river', min)).toBeGreaterThanOrEqual(2); }
  });
});
const ORES = parseOres(load('data/earth/earth-ores.bin'), e, g), G2 = Object.assign(Object.create(Object.getPrototypeOf(g)), g, { ores: ORES });
describe('採鉱・精錬・加工・建築の指示', () => {
  const total = (c: Camp, P: People, F: Foreman, i: string) => c.houses.reduce((a, h) => a + (h.items?.[i] ?? 0), 0) + P.all.reduce((a, f) => a + (f.p.bag.find(b => b[0] === i)?.[1] ?? 0), 0) + F.list.reduce((a, o) => a + (o.pile[i] ?? 0), 0);
  it('精錬：物置から材料を運び、炉で焼き、物置へもどす。炭も自分で作る。材料は決まった分だけ減る', async () => {
    const { F, P, run, camp, w, s } = await world(1, { copper_ore: 8, log: 2, dry_branch: 12, bellows: 1 }); await camp.op(() => true, (_, __, h) => { h.push({ id: 2, kind: 'furnace', ...at(2, 0), stage: 0 }); }); const o = (await F.add({ kind: 'smelt', ...at(14, 0), w: 1, h: 1, who: [P.all[0].key], box: 1, item: 'copper_bar', level2: 4 }))!; expect(o.total).toBe(4); const did = new Set<string>(); await run(3000, () => { did.add(F.doing.get(P.all[0].key) ?? ''); return !F.list.length; });
    expect(F.list.length).toBe(0); expect(camp.houses[0].items!.copper_bar).toBe(4); expect(total(camp, P, F, 'copper_ore')).toBe(0); expect([...did].some(t => t.includes('炭を焼く'))).toBe(true); expect([...did].some(t => t.includes('銅を焼く'))).toBe(true); expect(camp.houses[0].items!.log ?? 0).toBeLessThan(2); expect(camp.houses[0].items!.bellows).toBe(1); expect(s.craft.known).toContain('copper'); expect(w.max).toBeLessThan(0.5); expect(w.said.some(t => t.includes('銅を4個'))).toBe(true);
  }, 60000);
  it('精錬：炉が無い・材料が無いときは、わけを言って待つ。入れると続ける', async () => {
    const { F, P, run, camp } = await world(1, { iron_bar: 1 }), o = (await F.add({ kind: 'make', ...at(14, 0), w: 1, h: 1, who: [P.all[0].key], box: 1, item: 'nail', level2: 8 }))!; await run(40); expect(F.why.get(o.id)).toMatch(/たりません|炉/); await camp.op(() => true, (_, __, h) => { h[0].items = { ...h[0].items, charcoal: 1, stone_anvil: 1, hammer: 1 }; }); await run(600, () => !F.list.length); expect(camp.houses[0].items).toEqual({ stone_anvil: 1, hammer: 1, nail: 8 });
  }, 60000);
  it('加工：2人で作っても、材料より多くはできない。できた道具も物置に入る', async () => {
    const { F, P, run, camp } = await world(2, { log: 3, stone_axe: 1, hammer: 1 }); await F.add({ kind: 'make', ...at(14, 0), w: 1, h: 1, who: P.all.map(f => f.key), box: 1, item: 'board', level2: 6 }); await run(2000, () => !F.list.length); expect(camp.houses[0].items!.board).toBe(6); expect(total(camp, P, F, 'log')).toBe(0); await camp.op(() => true, (_, __, h) => { h[0].items = { stone: 2, branch: 1, cord: 2, flake: 1 }; }); await F.add({ kind: 'make', ...at(14, 0), w: 1, h: 1, who: [P.all[0].key], box: 1, item: 'stone_pick', level2: 1 }); await run(600, () => !F.list.length); expect(camp.houses[0].items!.stone_pick).toBe(1);
  }, 60000);
  it('建築：材料を運んで建てる。丸太の家は、25回で屋根まで積む。材料はちょうど減る', async () => {
    const { F, P, run, camp } = await world(2, { stone: 8, clay: 4, log: 24, dry_grass: 12, branch: 4 }); await F.add({ kind: 'build', ...at(-6, 0), w: 1, h: 1, who: [P.all[0].key], box: 1, item: 'furnace' }); await run(600, () => !F.list.length); expect(camp.houses[1]).toMatchObject({ kind: 'furnace', stage: 0 }); expect(total(camp, P, F, 'stone')).toBe(0); await F.add({ kind: 'build', ...at(-2, -8), w: 2, h: 2, who: P.all.map(f => f.key), box: 1, item: 'cabin' }); await run(5000, () => !F.list.length); expect(camp.houses.find(h => h.kind === 'cabin')?.stage).toBe(25); expect(camp.houses.filter(h => h.kind === 'cabin').length).toBe(1); for (const i of ['log', 'dry_grass', 'branch']) expect(total(camp, P, F, i), i).toBe(0);
  }, 90000);
  it('採鉱：本物の鉱脈を見つけ、かけらを拾い、鉱石の多い所を掘って運ぶ', async () => {
    const v = veinFor(new Digging(T, new Edits([]), cl, G2 as never), ORES, 'soil', ME, [], () => false); expect(v).not.toBeNull(); expect(v!.w).toBe(2); const near = goodCells(e.cells, c => e.env(c)).map(c => [0, 1, 2].map(i => T.grid.center[c * 3 + i]) as Vec3).flatMap(d => ORES.near(d, 200).filter(x => x.b.top < 0.6 && gentle(T, x.b.d) > 0.5).map(x => x.b)).slice(0, 6); let hit = 0; const D = new Digging(T, new Edits([]), cl, G2 as never); D.limit = { dig: 13, pile: 10 }; for (const b of near) { const i = b.sys.cap[0][0], q = veinFor(D, ORES, i, b.d, [], () => false); if (!q) continue; const o = { ...q, kind: 'mine' }, F = frameOf(o), p = D.carve({ at: F.d, x: F.x, z: F.z }, 2, 2, q.level!); if (typeof p === 'string') continue; const n = p.moves.filter(m => m.to < m.v.now).reduce((a, m) => a + D.cutBy(m.v, m.to, undefined, 4).ores.filter(x => x === i).length, 0); if (n > 0) hit++; } expect(near.length).toBeGreaterThan(2); expect(hit).toBeGreaterThan(near.length / 2);
  }, 60000);
  it('採鉱：掘った分だけ数え、決めた数で終わる。掘る所が無くなると、次へ移る', async () => {
    const { F, P, run, camp, w, dirt, held } = await world(2, { stone_shovel: 2, stone_pick: 1 }), h = (F as unknown as { h: Host }).h; let k = 0; h.vein = () => { const p = at(-8 + k * 9, 6 + (k++ % 2) * 9); return k > 6 ? null : { ...p, w: 1.5, h: 1.5, level: groundRadius(T, away(-8 + (k - 1) * 9, 6 + ((k - 1) % 2) * 9)).r - T.R - 1 }; }; h.gem = () => null;
    const o = await F.add({ kind: 'mine', ...at(0, 0), w: 1, h: 1, who: P.all.map(f => f.key), box: 1, item: 'soil', level2: 160 }); expect(o!.total).toBe(160); await run(4000, () => !F.list.some(x => x.state === 'on')); expect(k).toBeGreaterThan(1); expect(total(camp, P, F, 'soil')).toBeGreaterThanOrEqual(60); expect(Math.abs(dirt() - held())).toBeLessThan(1); expect(w.max).toBeLessThan(0.5); expect(gemKind('copper_ore').parts[0].item).toBe('copper_ore');
  }, 90000);
});
describe('備蓄の目標と自動運営', () => {
  const town = async (n: number, box: Record<string, number>, o = {}) => { const x = await world(n, box, o); await x.camp.op(() => true, (_, __, h) => { h.push({ id: 2, kind: 'furnace', ...at(4, 0), stage: 0 }); }); await x.camp.found('むら', at(8, 0)); for (const f of x.P.all) { f.p.role = 'resident'; f.p.auto = true; f.p.job = null; } const H = new VillageWork(x.camp, x.nature as never, T.R, () => 0.5), S = new Steward({ store: x.s, foreman: x.F, hamlet: H, people: x.P, now: () => x.w.t * 1000, grove: () => ({ ...at(0, 0), w: 8, h: 8 }), suit: () => 1, wet: () => true, oops: e => { throw e; } }), go = async (sec: number, until = () => false) => { for (let t = 0; t < sec && !until(); t += 5) { await S.tick(); await x.run(5, until); } }; return { ...x, H, S, go }; };
  it('足りない物を見て、木を切り、炭を焼き、銅を作る。目標に届くと止まる', async () => {
    const { S, go, camp, F, P } = await town(3, { stone_axe: 2, copper_ore: 8, bellows: 1, dry_branch: 20, cooked_meat: 40 }, { trees: 8 }); await S.set(g => { g.on = true; g.food = 0; g.want = [['copper_bar', 4], ['log', 6]]; }); const kinds = new Set<string>(); await go(4000, () => { for (const o of F.active) kinds.add(o.kind); const b = camp.houses[0].items!; return (b.copper_bar ?? 0) >= 4 && (b.log ?? 0) >= 6 && !F.active.length; });
    const b = camp.houses[0].items!; expect(b.copper_bar).toBeGreaterThanOrEqual(4); expect(b.log).toBeGreaterThanOrEqual(6); expect(kinds.has('wood')).toBe(true); expect(kinds.has('smelt')).toBe(true); await S.tick(true); expect(F.active.length).toBe(0); expect(S.say.get('copper_bar')).toBe('足りています'); expect(P.all.every(f => f.p.job === null || ['gather', 'build'].includes(f.p.job!))).toBe(true); // 寝床がまだ無いので、その材料集めと建築だけは続ける
  }, 120000);
  it('食べ物の係は、人数に合わせてふえる。寝床が足りなければ、材料も集める', async () => {
    const few = await town(3, { stone: 1 }), many = await town(12, { stone: 1 }), n = (x: typeof few, j: string) => x.P.all.filter(f => f.p.job === j).length; for (const x of [few, many]) { await x.S.set(g => { g.on = true; g.food = 3; }); await x.S.tick(true); } expect(n(many, 'gather')).toBeGreaterThan(n(few, 'gather')); expect(n(many, 'gather')).toBeGreaterThanOrEqual(4); expect(many.H.wish?.has('branch')).toBe(true); expect(many.S.say.get('home')).toContain('材料を集めています'); expect(many.S.say.get('farm')).toContain('植える種が'); await many.camp.op(() => true, (_, __, h) => { h[0].items = { ...h[0].items, berries: 30 }; }); await many.S.tick(true); expect(many.S.say.get('farm')).toMatch(/^0 \/ \d+面/); expect(many.H.plots).toBeGreaterThan(6); await many.S.set(g => { g.still = true; }); await many.S.tick(true); expect(many.H.plots).toBe(0); expect(many.H.roofs).toBe(0); expect(many.H.ahead(12).farm).toBe(0);
  }, 30000);
  it('食べ物が足りないと、工房を休んで、持っていた材料をもどし、食べ物の仕事に移る。足りると、また始める', async () => {
    const { S, go, F, P, camp } = await town(3, { dry_grass: 60, cooked_meat: 120, dry_branch: 10, flake: 2 }); await S.set(g => { g.on = true; g.food = 3; g.want = [['cord', 12]]; }); await go(200, () => F.active.some(o => o.auto && o.kind === 'make') && P.all.some(f => f.p.bag.some(b => b[0] === 'dry_grass'))); expect(F.active.some(o => o.auto && o.kind === 'make')).toBe(true);
    await camp.op(() => true, (_, __, h) => { const n = { ...h[0].items }; delete n.cooked_meat; h[0].items = n; }); await S.tick(true); expect(F.active.filter(o => o.auto && o.kind === 'make').length).toBe(0); expect(S.say.get('food')).toContain('工房は休んでいます'); expect(P.all.some(f => f.p.job === 'gather')).toBe(true); await go(60); expect(P.all.every(f => !f.p.bag.some(b => b[0] === 'dry_grass'))).toBe(true);
    await camp.op(() => true, (_, __, h) => { h[0].items = { ...h[0].items, cooked_meat: 120 }; }); await S.tick(true); expect(F.active.some(o => o.auto && o.kind === 'make')).toBe(true);
  }, 60000);
  it('食べ物が少なければ、先に食べ物の仕事をする。集めたい物は、採集する人に伝わる', async () => {
    const { S, P, H, F } = await town(3, { stone: 1 }); await S.set(g => { g.on = true; g.food = 3; g.want = [['cord', 10]]; }); await S.tick(true); expect(P.all.map(f => f.p.job)).toContain('gather'); expect(H.wish?.has('walnut')).toBe(true); expect(S.say.get('food')).toContain('木の実あつめ'); expect(S.say.get('cord')).toBeTruthy(); await S.set(g => { g.on = false; }); await S.tick(true); expect(F.active.filter(o => o.auto).length).toBe(0); expect(H.wish).toBeNull();
  }, 30000);
  it('できない物は、わけを出す。「おまかせ」でない人は動かさない。目標は保存されて、控えにも入る', async () => {
    const { S, P, s, F } = await town(2, { cooked_meat: 60 }); P.all[1].p.auto = undefined; P.all[1].p.job = 'cook'; await S.set(g => { g.on = true; g.food = 1; g.want = [['iron_bar', 5]]; }); await S.tick(true); expect(S.say.get('iron_bar')!.length).toBeGreaterThan(4); expect(P.all[1].p.job).toBe('cook'); expect(F.active.every(o => !o.who.includes(P.all[1].key))).toBe(true);
    const t = new WorldStore(); await t.open(); expect(t.goals).toEqual({ on: true, food: 1, want: [['iron_bar', 5]] }); const x = JSON.stringify(makeBackup([], [], null, new Date(0), s.bagRecord, [])); expect(parseBackup(x).bag!.goals!.want).toEqual([['iron_bar', 5]]); const old = JSON.parse(x); delete old.bag.goals; expect(parseBackup(JSON.stringify(old)).bag!.goals).toBeUndefined();
  }, 30000);
});

describe('仲間による機械の運転', () => {
  const sum = (x: Awaited<ReturnType<typeof world>>, i: string) => x.camp.houses.reduce((a, h) => a + (h.items?.[i] ?? 0), 0) + x.P.all.reduce((a, f) => a + (f.p.bag.find(b => b[0] === i)?.[1] ?? 0), 0);
  const plant = (x: Awaited<ReturnType<typeof world>>, mach: string, cogs = 2) => x.camp.op(() => true, (_, __, h) => { h.push({ id: 3, kind: 'waterwheel', ...at(-12, 0), watts: 2400, rpm: 10 }, { id: 4, kind: 'mill', ...at(-7, 0), mach, cogs, items: {}, part: 0, tick: x.camp.now() + x.w.t * 1000 } as never); });
  it('材料を運び入れ、できた板を物置へ運ぶ。丸太と板の数が、いつも合う', async () => {
    const x = await world(2, { log: 9 }, { mill: true }); await plant(x, 'saw'); const o = (await x.F.add({ kind: 'run', ...at(14, 0), w: 1, h: 1, who: ['t#0', 't#1'], box: 1, item: 'board', level2: 20 }))!; expect(o).toBeTruthy(); let fed = 0, bad = 0;
    for (let k = 0; k < 160 && x.F.active.length; k++) { await x.run(3); if (sum(x, 'log') * 5 + sum(x, 'board') !== 45) bad++; fed = Math.max(fed, x.camp.houses.find(h => h.id === 4)!.items?.log ?? 0); } expect(bad).toBe(0); expect(fed).toBeGreaterThan(0); expect(x.F.active.length).toBe(0); expect(x.items().board).toBe(20); expect(x.items().log).toBe(5); expect(dueOf(x.camp.houses.find(h => h.id === 4)!)).toBe(0); expect(x.w.max).toBeLessThan(0.6);
  }, 90000);
  it('水が止まると、機械を使わない。材料が足りなければ、わけを出して待つ', async () => {
    const x = await world(1, { log: 0 }, { mill: true }); await plant(x, 'saw'); expect(x.F.mills(at(14, 0)).length).toBe(1); await x.F.add({ kind: 'run', ...at(14, 0), w: 1, h: 1, who: ['t#0'], box: 1, item: 'board', level2: 5 }); await x.run(10); expect([...x.F.why.values()].join()).toContain('丸太'); x.camp.houses.find(h => h.id === 3)!.watts = 0; expect(x.F.mills(at(14, 0)).length).toBe(0);
  }, 30000);
  const town = async (n: number, box: Record<string, number>, o = {}) => { const x = await world(n, box, { mill: true, ...o }); await x.camp.found('むら', at(8, 0)); for (const f of x.P.all) { f.p.role = 'resident'; f.p.auto = true; f.p.job = null; } const H = new VillageWork(x.camp, x.nature as never, T.R, () => 0.5), real = new Sites({ T, houses: () => x.camp.houses, center: () => away(8, 0), problem: (k, d) => x.camp.houses.some(h => Math.hypot(...comb([unit(comb([away(0, 0), 0], [frameOf(h).d, 1])), 1], [d, -1])) * T.R < 3) ? 'x' : null, rot: () => 0, now: () => x.w.t * 1000, land: () => 0 }, 1e9), S = new Steward({ store: x.s, foreman: x.F, hamlet: H, people: x.P, now: () => x.w.t * 1000, grove: () => ({ ...at(0, 0), w: 8, h: 8 }), suit: () => 1, wet: () => true, sites: { furnace: () => at(4, 10), wheel: () => ({ ...at(-14, 0), watts: 2400, rpm: 10 }), mill: m => real.mill(m), cogs: (h, m) => real.cogs(h, m) }, oops: e => { throw e; } }), seen = new Set<string>(); const go = async (sec: number, until = () => false) => { for (let t = 0; t < sec && !until(); t += 5) { await S.tick(); for (const q of x.F.active) seen.add(`${q.kind}:${q.item ?? ''}${q.mach ?? ''}`); await x.run(5, until); } }; return { ...x, H, S, go, seen }; };
  it('たくさんの板がいると、水車・機械小屋を建て、製材機を置いて、丸太から板をひく', async () => {
    const x = await town(4, { stone_axe: 2, hammer: 1, saw: 1, log: 6, board: 14, nail: 24, axle: 2, fitting: 4, iron_bar: 2, gear: 6, log_short: 2, cooked_meat: 60 }, { trees: 16 }); await x.S.set(g => { g.on = true; g.food = 0; g.want = [['board', 40]]; }); await x.go(3000, () => (x.items().board ?? 0) >= 40 && !x.F.active.length);
    const m = x.camp.houses.find(h => h.kind === 'mill')!; expect([...x.seen]).toEqual(expect.arrayContaining(['build:waterwheel', 'build:mill', 'build:millsaw', 'run:board'])); expect(m.mach).toBe('saw'); expect(m.cogs).toBeGreaterThan(0); expect(x.camp.houses.find(h => h.kind === 'waterwheel')!.watts).toBe(2400); expect(x.items().board).toBeGreaterThanOrEqual(40); expect(x.w.max).toBeLessThan(0.6);
  }, 240000);
  it('炉が無ければ、材料を集めて炉を建ててから、炭を焼く。「建てない」にすると建てない', async () => {
    const { HOUSES } = await import('../src/adventure/camp'), x = await town(3, { ...HOUSES.furnace.recipe.need, log: 12, dry_branch: 12, cooked_meat: 40 }); await x.S.set(g => { g.on = true; g.food = 0; g.still = true; g.want = [['charcoal', 6]]; }); await x.go(60); expect(x.camp.houses.some(h => h.kind === 'furnace')).toBe(false); expect(x.S.say.get('charcoal')).toContain('炉'); await x.S.set(g => { delete g.still; }); await x.go(900, () => (x.items().charcoal ?? 0) >= 6); expect(x.camp.houses.some(h => h.kind === 'furnace')).toBe(true); expect(x.items().charcoal).toBeGreaterThanOrEqual(6);
  }, 120000);
});

describe('設計図で、仲間が建物を建てる', () => {
  it('材料を何度も運びこみ、そろった分から建て、中の設備までできる。材料は増えも減りもしない', async () => {
    const plan = READY.pottery, bill = Camp.bill(plan), x = await world(3, { ...bill, log: 5 }); x.camp.R = T.R; const id = await x.camp.plot(plan, 'pottery', at(-14, 0), 0); expect(id).toBeGreaterThan(0); const kinds = Object.keys(bill), sum = (i: string) => x.camp.houses.reduce((a, h) => a + (h.items?.[i] ?? 0), 0) + x.P.all.reduce((a, f) => a + (f.p.bag.find(b => b[0] === i)?.[1] ?? 0), 0), hall = () => x.camp.houses.find(h => h.id === id)!; const start = kinds.map(sum);
    const o = await x.F.add({ kind: 'build', item: 'hall', from: id, ...at(-14, 0), w: 2.5, h: 2, who: ['t#0', 't#1', 't#2'], box: 1 }); expect(o!.total).toBeGreaterThan(3); expect(await x.F.add({ kind: 'build', item: 'hall', from: id, ...at(-14, 0), w: 2.5, h: 2, who: ['t#2'], box: 1 })).toBeNull(); let bad = 0, early = 0, most = 0;
    for (let k = 0; k < 400 && !done(hall()); k++) { await x.run(3); if (done(hall())) break; if (kinds.some((i, j) => sum(i) !== start[j])) bad++; if ((hall().stage ?? 0) > 0 && x.camp.owed(hall()).length) early++; most = Math.max(most, hall().stage ?? 0); } expect(bad).toBe(0); expect(early).toBeGreaterThan(0); expect(done(hall())).toBe(true); expect(x.camp.children(id).map(h => h.kind).sort()).toEqual(['furnace', 'potter', 'storage']); await x.run(20); expect(x.F.active.length).toBe(0); expect(x.items().log).toBe(5); expect(kinds.reduce((a, i) => a + sum(i), 0)).toBe(0); expect(x.w.max).toBeLessThan(0.6);
  }, 120000);
  it('材料が足りなければ、わけを出して待ち、入れると続ける', async () => { const bill = Camp.bill(READY.weave), x = await world(2, { ...bill, cord: 2 }); x.camp.R = T.R; const id = await x.camp.plot(READY.weave, 'weave', at(-12, 0), 0); await x.F.add({ kind: 'build', item: 'hall', from: id, ...at(-12, 0), w: 2, h: 2, who: ['t#0', 't#1'], box: 1 }); await x.run(400); expect([...x.F.why.values()].join()).toContain('ひも'); expect(x.camp.houses.find(h => h.id === id)!.stage).toBeGreaterThan(0); await x.camp.op(() => true, (_, __, l) => { const b = l.find(h => h.id === 1)!; b.items = { ...b.items, cord: bill.cord }; }); await x.run(300, () => done(x.camp.houses.find(h => h.id === id)!)); expect(done(x.camp.houses.find(h => h.id === id)!)).toBe(true); }, 120000);
});
