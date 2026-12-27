import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { beforeEach, describe, expect, it } from 'vitest';
import { parseEarth } from '@et/earth/data';
import { ITEMS } from '@et/game/data';
import { parseGeo } from '../src/earth/geo-data';
import { DAY_MS, Nature } from '../src/adventure/nature';
import { BUSH, SMALL_LEVEL, STONE, STRIDE, buildGrove, gentle, hash } from '../src/terrain/node';
import { WorldTerrain } from '../src/terrain/terrain';
import { dirToFace } from '@et/sim/cubesphere';
import { toDir } from '../src/world/geo';
import { WORLD_ID, WorldStore, type Bag } from '../src/world/store';
import { makeBackup, parseBackup } from '../src/world/backup';
import { CORD_WAYS, TOOLS_TO_MAKE, howToGet, recipeName, craft, hold, left, use } from '../src/adventure/craft';
import { goodCells } from '../src/world/places';
import { seek, toSeek } from '../src/adventure/seek';
import SITES from '../data/sites.json';
const load = (p: string) => { const b = gunzipSync(readFileSync(p)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length) as ArrayBuffer; };
const e = parseEarth(load('vendor/earth-terrarium/public/earth/earth-data.bin')), g = parseGeo(load('data/earth/earth-geo.bin'), e);
const T = new WorldTerrain({ N: e.head.N, seed: e.head.seed, planetRadius: e.head.planetRadius, seaLevel: e.head.seaLevel, height: e.f.height, slope: e.f.slope, rock: g.rock, receiver: g.receiver, discharge: e.f.discharge, lake: e.f.lake }), cl = { tempC: e.f.tempC, precipMm: e.f.precipMm };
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
  it('雨の間は、枯れ草だけ取れない。ほかの物は取れて、枯れ草は減らない', async () => {
    const s = await open(), n = new Nature(T, e, s), dry = { name: '枯れ草', parts: [{ item: 'dry_grass', stock: 3, regrow: 1, take: 1 }] } as never, both = { name: '草', parts: [{ item: 'dry_grass', stock: 3, regrow: 1, take: 1 }, { item: 'fiber', stock: 3, regrow: 1, take: 1 }] } as never; n.wet = true;
    expect(n.soggy(ID, dry)).toBe(true); expect(n.soggy(ID, both)).toBe(false); expect((await n.gather(ID, dry, at)).items).toEqual([]); expect((await n.gather(ID, both, at)).items).toEqual([['fiber', 1]]); expect(n.stock(ID, both).dry_grass).toBe(3); expect(n.stock(ID, both).fiber).toBeCloseTo(2, 3); n.wet = false; expect((await n.gather(ID, dry, at)).items).toEqual([['dry_grass', 1]]);
  });
  it('石は2回で無くなり、2日で1つ戻る。開き直しても同じ', async () => {
    let now = 1e12; const s = await open(), n = new Nature(T, e, s, () => now), k = n.kindOf(ID, 'g', at, STONE, 0.5)!;
    expect((await n.gather(ID, k, at)).items).toEqual([['stone', 1]]); await n.gather(ID, k, at); expect(n.ready(ID, k)).toBe(false); expect((await n.gather(ID, k, at)).items).toEqual([]);
    now += DAY_MS * 1.5; const s2 = await open(); expect(s2.bag).toEqual({ stone: 2 }); const n2 = new Nature(T, e, s2, () => now); expect(n2.ready(ID, k)).toBe(false); now += DAY_MS; expect(n2.ready(ID, k)).toBe(true); now += DAY_MS * 90; expect(n2.stock(ID, k).stone).toBe(2); expect(s2.found.has('M00001')).toBe(true);
  });
  it('木の実は採ると減り、日がたつとまた実る。最初の量より増えない', async () => {
    let now = 1e12; const s = await open(), n = new Nature(T, e, s, () => now); let k = null; for (let r = 0.02; r < 1 && !k?.plant?.colors.fruit; r += 0.05) k = n.kindOf(`x${r}`, 'g', at, BUSH, r); const b = k!, food = b.parts[0];
    expect(n.fruiting(ID, b)).toBe(true); await n.gather(ID, b, at); await n.gather(ID, b, at); expect(n.stock(ID, b)[food.item]).toBeLessThan(1); expect(n.fruiting(ID, b)).toBe(false); expect(s.bag[food.item]).toBe(food.stock);
    now += DAY_MS; expect(n.stock(ID, b)[food.item]).toBeCloseTo(Math.min(food.stock, food.regrow)); now += DAY_MS * 50; expect(n.stock(ID, b)[food.item]).toBe(food.stock); now = 0; expect(n.stock(ID, b)[food.item]).toBeLessThan(1);
  });
  it('続けて採っても、数がずれない', async () => { const s = await open(); await Promise.all(Array.from({ length: 20 }, (_, i) => s.change(h => { h.items.stone = (h.items.stone ?? 0) + 1; return [{ id: `n1:0/17/1/1:${i}`, stock: { stone: 1 } }]; }))); expect(s.bag.stone).toBe(20); expect((await open()).bag.stone).toBe(20); });
  it('前の版の記録を開いても、印と発見は消えない', async () => {
    const db = await new Promise<IDBDatabase>(ok => { const r = indexedDB.open('etWorld', 2); r.onupgradeneeded = () => { for (const s of ['places', 'discoveries']) r.result.createObjectStore(s, { keyPath: 'id' }); }; r.onsuccess = () => ok(r.result); });
    await new Promise<void>(ok => { const t = db.transaction(['places', 'discoveries'], 'readwrite'), b = { rev: 1, updatedAt: 1, ownerId: 'local', world: WORLD_ID }; t.objectStore('places').put({ ...b, id: 'p', pos: { lat: 1, lon: 2 }, name: '家', kind: 'home' }); t.objectStore('discoveries').put({ ...b, id: 'A00003', how: 'seen', firstAt: 1, pos: null }); t.oncomplete = () => ok(); }); db.close();
    const s = await open(); expect(s.saved).toBe(true); expect(s.home?.name).toBe('家'); expect(s.found.has('A00003')).toBe(true); expect(s.bag).toEqual({});
  });
  it('控えの持ち物は、今が空のときだけ戻す。前の控えも読める', async () => {
    const a = await open(); await a.change(h => { h.items.stone = 1; return [{ id: ID, stock: { stone: 1 } }]; }); const t = JSON.stringify(makeBackup([], [], null, new Date(0), a.bagRecord, [...a.taken.values()])), b = parseBackup(t);
    expect(await a.mergeBag(b.bag, b.taken)).toBe(false); expect(a.bag.stone).toBe(1);
    (globalThis as { indexedDB: IDBFactory }).indexedDB = new IDBFactory(); const c = await open(); expect(await c.mergeBag(b.bag, b.taken)).toBe(true); expect(c.bag.stone).toBe(1); expect(c.taken.size).toBe(1);
    const old = JSON.parse(t); delete old.bag; delete old.taken; expect(parseBackup(JSON.stringify(old)).bag).toBeNull();
    expect(() => parseBackup(JSON.stringify({ ...b, bag: { ...b.bag as Bag, items: { stone: -1 } } }))).toThrow();
  });
});

describe('道具づくり', () => {
  const recipe = (id: string) => TOOLS_TO_MAKE.find(r => r.id === id)!, give = (s: WorldStore, x: Record<string, number>) => s.change(h => { Object.assign(h.items, x); return []; }), TREE = 'n1:0/16/9/9:4';
  it('拾った物から、石の刃 → ひも → 石斧まで作れる。足りなければ何も減らない', async () => {
    const s = await open(); await give(s, { stone: 2, flint: 1, branch: 1, fiber: 6 }); expect((await craft(s, recipe('axe'))).ok).toBe(false); expect(s.bag).toEqual({ stone: 2, flint: 1, branch: 1, fiber: 6 });
    expect(await craft(s, recipe('flake'))).toEqual({ ok: true, found: true }); await craft(s, recipe('cord')); await craft(s, recipe('cord')); expect((await craft(s, recipe('axe'))).ok).toBe(true);
    expect(s.bag).toEqual({ stone: 1, flake: 2, stone_axe: 1 }); const b = await open(); expect(b.held).toBe('stone_axe'); expect(b.found.has('T00001')).toBe(true); expect(b.found.get('T00001')!.how).toBe('made');
  });
  it('ひもは、樹皮からも枯れ草からも作れる。足りない材料は、手に入れ方が分かる', async () => { const s = await open(); await give(s, { bark: 1, flake: 1, dry_grass: 5 }); for (const id of ['cord_bark', 'cord_grass']) expect((await craft(s, recipe(id))).ok).toBe(true); expect(s.bag).toEqual({ flake: 1, dry_grass: 1, cord: 2 }); expect((await craft(s, recipe('cord_grass'))).ok).toBe(false);
    expect(howToGet({}, recipe('cord'))).toContain('イラクサ'); expect(howToGet({ stone: 1, branch: 1, flake: 1 }, recipe('axe'))).toContain('枯れ草'); expect(howToGet({ dry_grass: 4 }, recipe('cord_grass'))).toBe(''); expect(TOOLS_TO_MAKE.filter(r => r.out === 'cord').map(recipeName)).toEqual(['ひも（繊維から）', 'ひも（樹皮から）', 'ひも（枯れ草から）']); });
  it('おすすめの場所なら、降りた所の近くに、ひもの材料がある', () => {
    const N = new Nature(T, e, { taken: new Map(), bag: {}, held: null } as never), cl = { tempC: e.f.tempC, precipMm: e.f.precipMm }; let n = 0; const none: number[] = [];
    for (const c of goodCells(e.cells, c => e.env(c)).filter((_, i) => i % 9 === 0)) { const d = [0, 1, 2].map(i => T.grid.center[c * 3 + i]) as [number, number, number]; if (gentle(T, d) < 0.4) continue; n++; const have: Record<string, number> = {};
      for (const L of [SMALL_LEVEL, 16]) { const p = dirToFace(...d), M = 2 ** L, X = Math.floor((p.s + 1) / 2 * M), Y = Math.floor((p.t + 1) / 2 * M), q = L === SMALL_LEVEL ? 1 : 0; for (let x = X - q; x <= X + q; x++) for (let y = Y - q; y <= Y + q; y++) { const G = buildGrove(T, cl, p.f, L, x, y), l = G.list, key = `n1:${p.f}/${L}/${x}/${y}`; for (let k = 0; k < l.length; k += STRIDE) if (l[k + 6] >= 0) for (const a of N.kindOf(`${key}:${l[k + 6]}`, key, G.center, l[k + 4], l[k + 7])?.parts ?? []) have[a.item] = (have[a.item] ?? 0) + a.stock; } }
      if (!CORD_WAYS.some(r => Object.entries(r.need).every(([i, m]) => (have[i] ?? 0) >= m! * 4))) none.push(c); }
    expect(n).toBeGreaterThan(80); expect(none).toEqual([]); }, 60000);
  it('探す：足りない材料が今採れる、いちばん近い所を教える。採りつくした所は教えない。チャートは、どのおすすめの場所でも近い', async () => {
    const cl = { tempC: e.f.tempC, precipMm: e.f.precipMm }, s = await open(), N = new Nature(T, e, s), me = toDir(SITES.sites[3]), a = seek(T, cl, N, me, 'flint')!; expect(a.m).toBeLessThan(150); await N.gather(a.id, a.kind, a.at); await N.gather(a.id, a.kind, a.at); expect(s.bag.flint).toBe(2); const b = seek(T, cl, N, me, 'flint')!; expect(b.id).not.toBe(a.id); expect(b.m).toBeGreaterThanOrEqual(a.m);
    for (const i of ['stone', 'dry_grass', 'branch', 'bark']) expect(seek(T, cl, N, me, i), i).not.toBeNull(); const far: number[] = []; for (const c of goodCells(e.cells, c => e.env(c)).filter((_, i) => i % 9 === 0)) { const d = [0, 1, 2].map(i => T.grid.center[c * 3 + i]) as [number, number, number]; if (gentle(T, d) >= 0.4) far.push(seek(T, cl, N, d, 'flint')?.m ?? 999); } far.sort((x, y) => x - y); expect(far[far.length >> 1]).toBeLessThan(35); expect(far.at(-1)).toBeLessThan(130); console.log('FAR', far[far.length >> 1], far.at(-1));
    expect(toSeek({}, recipe('flake'))).toBe('flint'); expect(toSeek({ branch: 1, stone: 1 }, recipe('axe'))).toBe('dry_grass'); expect(toSeek({ stone: 1, flint: 1 }, recipe('flake'))).toBeNull(); expect(toSeek({}, recipe('fur_hood'))).toBeNull(); }, 60000);
  it('同時に押しても、材料より多くは作れない', async () => { const s = await open(); await give(s, { fiber: 7 }); const r = await Promise.all([1, 2, 3, 4].map(() => craft(s, recipe('cord')))); expect(r.filter(x => x.ok).length).toBe(2); expect(s.bag).toEqual({ fiber: 1, cord: 2 }); });
  it('使うと傷み、使い切ると壊れて素手に戻る', async () => {
    const s = await open(), max = ITEMS.stone_axe.durability!; await give(s, { stone_axe: 1 }); await hold(s, 'stone_axe'); await s.change(h => { use(h, 'stone_axe', max - 1); return []; }); expect((await open()).wear.stone_axe).toBe(max - 1); expect(left(s.wear, 'stone_axe')).toBeCloseTo(1 / max);
    const n = new Nature(T, e, s), k = n.kindOf(TREE, 'g', at, 1, 0.5)!, g = await n.gather(TREE, k, at); expect(g.broke).toBe('stone_axe'); expect(g.items.find(x => x[0] === 'dry_branch')![1]).toBe(3); expect(s.held).toBeNull(); expect(s.bag.stone_axe).toBeUndefined(); expect(s.wear).toEqual({});
  });
  it('樹皮は、石の刃があるときだけ取れて、刃が傷む', async () => { const s = await open(), n = new Nature(T, e, s), k = n.kindOf(TREE, 'g', at, 1, 0.5)!; expect((await n.gather(TREE, k, at)).items.some(x => x[0] === 'bark')).toBe(false); await give(s, { flake: 1 }); expect((await n.gather(TREE, k, at)).items.some(x => x[0] === 'bark')).toBe(true); expect(s.wear.flake).toBe(1); });
  it('木は石斧でだけ切り倒せる。切り株は40日で木に戻る', async () => {
    let now = 1e12; const s = await open(), n = new Nature(T, e, s, () => now), k = n.kindOf(TREE, 'g', at, 1, 0.5)!; expect((await n.fell(TREE, k, 1, 1, at)).items).toEqual([]); await give(s, { stone_axe: 1 }); await hold(s, 'stone_axe'); expect(n.fellable(TREE, 1)).toBe(true); expect(n.fellable(TREE, 4)).toBe(false);
    const g = await n.fell(TREE, k, 1, 1, at); expect(g.items[0]).toEqual(['log', 3]); expect((await n.fell(TREE, k, 1, 1, at)).items).toEqual([]); expect(s.bag.log).toBe(3); expect(s.wear.stone_axe).toBe(3); expect(n.felled(TREE)).toBe(true); expect(n.ready(TREE, k)).toBe(false);
    now += DAY_MS * 39; expect(new Nature(T, e, await open(), () => now).felled(TREE)).toBe(true); now += DAY_MS * 2; expect(n.felled(TREE)).toBe(false); expect(n.stock(TREE, k).dry_branch).toBe(3);
  });
  it('道具の傷みも控えに入る', async () => { const s = await open(); await give(s, { stone_axe: 1 }); await hold(s, 'stone_axe'); await s.change(h => { use(h, 'stone_axe', 5); return []; }); const b = parseBackup(JSON.stringify(makeBackup([], [], null, new Date(0), s.bagRecord, []))); expect(b.bag!.wear).toEqual({ stone_axe: 5 }); expect(b.bag!.held).toBe('stone_axe'); });
});
