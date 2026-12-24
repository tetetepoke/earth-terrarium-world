import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { beforeEach, describe, expect, it } from 'vitest';
import { parseEarth } from '@et/earth/data';
import { ITEMS } from '@et/game/data';
import { parseGeo } from '../src/earth/geo-data';
import { DAY_MS, Nature } from '../src/adventure/nature';
import { BUSH, SMALL_LEVEL, STONE, STRIDE, buildGrove, hash } from '../src/terrain/node';
import { WorldTerrain } from '../src/terrain/terrain';
import { dirToFace } from '@et/sim/cubesphere';
import { toDir } from '../src/world/geo';
import { WORLD_ID, WorldStore, type Bag } from '../src/world/store';
import { makeBackup, parseBackup } from '../src/world/backup';
import SITES from '../data/sites.json';
const load = (p: string) => { const b = gunzipSync(readFileSync(p)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length) as ArrayBuffer; };
const e = parseEarth(load('vendor/earth-terrarium/public/earth/earth-data.bin')), g = parseGeo(load('data/earth/earth-geo.bin'), e);
const T = new WorldTerrain({ N: e.head.N, seed: e.head.seed, planetRadius: e.head.planetRadius, seaLevel: e.head.seaLevel, height: e.f.height, slope: e.f.slope, rock: g.rock, receiver: g.receiver, discharge: e.f.discharge }), cl = { tempC: e.f.tempC, precipMm: e.f.precipMm };
const at = toDir(SITES.sites[2]), f = dirToFace(...at), M = 2 ** SMALL_LEVEL, X = Math.floor((f.s + 1) / 2 * M), Y = Math.floor((f.t + 1) / 2 * M), ID = 'n1:0/17/1/1:3';
const open = async () => { const s = new WorldStore(); await s.open(); return s; };
beforeEach(() => { (globalThis as { indexedDB: IDBFactory }).indexedDB = new IDBFactory(); });

describe('採集', () => {
  it('乱数は、どの端末でも同じ決まった値になる', () => { expect([hash(1, 2, 3), hash(60000, 41000, 7), hash(0, 0, 0)].map(x => Math.round(x * 1e6))).toMatchInlineSnapshot(`
    [
      266135,
      200176,
      915753,
    ]
  `); let s = 0; for (let i = 0; i < 4000; i++) s += hash(30000 + i % 60, 12000 + Math.floor(i / 60), i % 9); expect(s / 4000).toBeGreaterThan(0.47); expect(s / 4000).toBeLessThan(0.53); });
  it('山の森に、石・草・木の実の低木がある', async () => {
    const n = new Nature(T, e, await open()), seen = new Set<string>();
    for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) { const v = buildGrove(T, cl, f.f, SMALL_LEVEL, X + i, Y + j); for (let k = 0; k < v.list.length; k += STRIDE) { const x = n.kindOf(`${i},${j},${k}`, `${i},${j}`, v.center, v.list[k + 4], v.list[k + 7]); x?.parts.forEach(p => seen.add(p.item)); } }
    for (const i of ['stone', 'flint', 'dry_grass']) expect([...seen]).toContain(i); for (const i of seen) expect(ITEMS[i]).toBeTruthy(); expect([...seen].some(i => ITEMS[i].category === 'food')).toBe(true);
  });
  it('石は2回で無くなり、時間がたっても戻らない。開き直しても同じ', async () => {
    let now = 1e12; const s = await open(), n = new Nature(T, e, s, () => now), k = n.kindOf(ID, 'g', at, STONE, 0.5)!;
    expect((await n.gather(ID, k, at)).items).toEqual([['stone', 1]]); await n.gather(ID, k, at); expect(n.ready(ID, k)).toBe(false); expect((await n.gather(ID, k, at)).items).toEqual([]);
    now += DAY_MS * 100; const s2 = await open(); expect(s2.bag).toEqual({ stone: 2 }); expect(new Nature(T, e, s2, () => now).ready(ID, k)).toBe(false); expect(s2.found.has('M00001')).toBe(true);
  });
  it('木の実は採ると減り、日がたつとまた実る。最初の量より増えない', async () => {
    let now = 1e12; const s = await open(), n = new Nature(T, e, s, () => now); let k = null; for (let r = 0.02; r < 1 && !k?.plant?.colors.fruit; r += 0.05) k = n.kindOf(`x${r}`, 'g', at, BUSH, r); const b = k!, food = b.parts[0];
    expect(n.fruiting(ID, b)).toBe(true); await n.gather(ID, b, at); await n.gather(ID, b, at); expect(n.stock(ID, b)[food.item]).toBeLessThan(1); expect(n.fruiting(ID, b)).toBe(false); expect(s.bag[food.item]).toBe(food.stock);
    now += DAY_MS; expect(n.stock(ID, b)[food.item]).toBeCloseTo(Math.min(food.stock, food.regrow)); now += DAY_MS * 50; expect(n.stock(ID, b)[food.item]).toBe(food.stock); now = 0; expect(n.stock(ID, b)[food.item]).toBeLessThan(1);
  });
  it('続けて採っても、数がずれない', async () => { const s = await open(); await Promise.all(Array.from({ length: 20 }, (_, i) => s.gather(`n1:0/17/1/1:${i}`, { stone: 1 }, [['stone', 1]]))); expect(s.bag.stone).toBe(20); expect((await open()).bag.stone).toBe(20); });
  it('前の版の記録を開いても、印と発見は消えない', async () => {
    const db = await new Promise<IDBDatabase>(ok => { const r = indexedDB.open('etWorld', 2); r.onupgradeneeded = () => { for (const s of ['places', 'discoveries']) r.result.createObjectStore(s, { keyPath: 'id' }); }; r.onsuccess = () => ok(r.result); });
    await new Promise<void>(ok => { const t = db.transaction(['places', 'discoveries'], 'readwrite'), b = { rev: 1, updatedAt: 1, ownerId: 'local', world: WORLD_ID }; t.objectStore('places').put({ ...b, id: 'p', pos: { lat: 1, lon: 2 }, name: '家', kind: 'home' }); t.objectStore('discoveries').put({ ...b, id: 'A00003', how: 'seen', firstAt: 1, pos: null }); t.oncomplete = () => ok(); }); db.close();
    const s = await open(); expect(s.saved).toBe(true); expect(s.home?.name).toBe('家'); expect(s.found.has('A00003')).toBe(true); expect(s.bag).toEqual({});
  });
  it('控えの持ち物は、今が空のときだけ戻す。前の控えも読める', async () => {
    const a = await open(); await a.gather(ID, { stone: 1 }, [['stone', 1]]); const t = JSON.stringify(makeBackup([], [], null, new Date(0), a.bagRecord, [...a.taken.values()])), b = parseBackup(t);
    expect(await a.mergeBag(b.bag, b.taken)).toBe(false); expect(a.bag.stone).toBe(1);
    (globalThis as { indexedDB: IDBFactory }).indexedDB = new IDBFactory(); const c = await open(); expect(await c.mergeBag(b.bag, b.taken)).toBe(true); expect(c.bag.stone).toBe(1); expect(c.taken.size).toBe(1);
    const old = JSON.parse(t); delete old.bag; delete old.taken; expect(parseBackup(JSON.stringify(old)).bag).toBeNull();
    expect(() => parseBackup(JSON.stringify({ ...b, bag: { ...b.bag as Bag, items: { stone: -1 } } }))).toThrow();
  });
});
