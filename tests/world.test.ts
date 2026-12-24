import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { beforeEach, describe, expect, it } from 'vitest';
import { CubeSphereGrid } from '@et/sim/cubesphere';
import { parseEarth } from '@et/earth/data';
import { ENTRIES } from '@et/atlas/entries';
import { airBlock, suits } from '@et/atlas/habitat';
import { angle, toDir, toGeo, validGeo, type Dir } from '../src/world/geo';
import { comfort, goodCells } from '../src/world/places';
import { WORLD_ID, WorldStore, cleanName } from '../src/world/store';
import { OLD_KEY, parseOldGame, readRaw, restoreOldGame } from '../src/world/old-game';
import { backupName, makeBackup, parseBackup } from '../src/world/backup';

const oldSave = JSON.stringify({ v: 1, savedAt: 1766500000000, village: { name: 'はじまりの村' }, inv: [['stone', 3]], discovered: ['A00003', 'G1-F002'] });
const box = (init: Record<string, string> = {}) => { const m = new Map(Object.entries(init)); return { m, getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) }; };

describe('場所', () => {
  it('緯度・経度に直して戻しても、1 mm もずれない（極・経度180度・面の境目を含む）', () => {
    const list: Dir[] = [[0, 1, 0], [0, -1, 0], [0, 0, -1], [1, 1, 1], [-1, 1, 1], [1e-9, 0, -1], [0.3, -0.2, 0.9]];
    for (let i = 1; i <= 500; i++) list.push([Math.sin(i * 12.9), Math.sin(i * 78.2), Math.sin(i * 37.7)]);
    for (const d of list) { const g = toGeo(d); expect(validGeo(g)).toBe(true); expect(angle(toDir(g), d) * 6371000).toBeLessThan(0.001); }
  });
  it('東の向きが科学エンジンの格子と同じ', () => {
    const g = new CubeSphereGrid(8);
    for (let c = 0; c < g.cellCount; c += 7) { const [x, y, z] = [g.center[c * 3], g.center[c * 3 + 1], g.center[c * 3 + 2]], p = toGeo([x, y, z]), e = toDir({ lat: p.lat, lon: p.lon + 0.01 }); expect((e[0] - x) * z - (e[2] - z) * x).toBeGreaterThan(0); }
  });
});

describe('地球', () => {
  const b = gunzipSync(readFileSync('vendor/earth-terrarium/public/earth/earth-data.bin')), e = parseEarth(b.buffer.slice(b.byteOffset, b.byteOffset + b.length) as ArrayBuffer);
  it('一つの地球 TERRARIUM-1 を使っている', () => { expect(`${e.head.seed}@${e.head.version}`).toBe(WORLD_ID); });
  it('おすすめの場所は、暮らしやすい気候で水のある陸だけ', () => {
    const l = goodCells(e.cells, c => e.env(c)); expect(l.length).toBeGreaterThan(100);
    for (const c of l) { const v = e.env(c); expect(v.depthM).toBeLessThanOrEqual(0); expect(v.precipMm).toBeGreaterThanOrEqual(400); expect(v.precipMm).toBeLessThanOrEqual(3000); expect(v.tempC).toBeGreaterThanOrEqual(5); expect(v.fresh).toBe(true); }
  });
  it('おすすめの場所には、必ず会える動物がいる', () => { const l = goodCells(e.cells, c => e.env(c)), a = ENTRIES.filter(x => x.animal && x.need); for (const c of l) expect(a.some(x => !airBlock(x.need!.breath, e.air) && suits(x.need!, e.env(c)) > 0)).toBe(true); });
  it('どのセルにも場所の説明がある', () => { for (let c = 0; c < e.cells; c++) expect(comfort(e.env(c)).text.length).toBeGreaterThan(4); });
  it('図鑑の番号は重ならない', () => { expect(new Set(ENTRIES.map(x => x.id)).size).toBe(ENTRIES.length); });
});

describe('新しい地球の記録', () => {
  beforeEach(() => { (globalThis as { indexedDB: IDBFactory }).indexedDB = new IDBFactory(); });
  const open = async () => { const s = new WorldStore(); await s.open(); return s; };
  it('最初の印が帰る場所になり、開き直しても残る', async () => {
    const a = await open(); expect(a.saved).toBe(true);
    await a.add({ lat: 10, lon: 20 }, '森'); const p = await a.add({ lat: -5, lon: 170 }, '海辺'); await a.setHome(p.id); await a.rename(p.id, '  港<b>  ');
    const b = await open(); expect(b.places.length).toBe(2); expect(b.home?.name).toBe('港<b>'); expect(b.places.filter(x => x.kind === 'home').length).toBe(1);
    await b.remove(p.id); expect((await open()).places.map(x => x.name)).toEqual(['森']);
  });
  it('保存できない端末でも動き、保存できないことが分かる', async () => {
    (globalThis as { indexedDB: unknown }).indexedDB = undefined; const s = await open(); expect(s.saved).toBe(false); await s.add({ lat: 1, lon: 1 }, 'x'); expect(s.places.length).toBe(1);
  });
  it('名前は16文字まで。空なら元の名前', () => { expect([...cleanName('あ'.repeat(30), 'x')].length).toBe(16); expect(cleanName(' \n ', '草原')).toBe('草原'); });
  it('控えから戻しても今の記録は消えず、帰る場所は1つのまま', async () => {
    const a = await open(); await a.add({ lat: 1, lon: 1 }, '古い家'); const text = JSON.stringify(makeBackup(a.places, [], null));
    (globalThis as { indexedDB: IDBFactory }).indexedDB = new IDBFactory(); const b = await open(); await b.add({ lat: 2, lon: 2 }, '今の家');
    expect(await b.merge(parseBackup(text).places)).toBe(1); expect(b.places.length).toBe(2); expect(b.home?.name).toBe('今の家'); expect(await b.merge(parseBackup(text).places)).toBe(0);
  });
});

describe('今までの冒険のセーブ', () => {
  it('読んでも1バイトも変わらない', () => { const s = box({ [OLD_KEY]: oldSave }), o = parseOldGame(readRaw(s))!; expect(o.village).toBe('はじまりの村'); expect(o.discovered.has('A00003')).toBe(true); expect(o.discovered.has('G1-M001')).toBe(true); expect(s.m.get(OLD_KEY)).toBe(oldSave); });
  it('セーブがあるときは、控えから戻しても上書きしない', () => { const s = box({ [OLD_KEY]: 'いまの記録' }); expect(restoreOldGame(oldSave, s)).toBe(false); expect(s.m.get(OLD_KEY)).toBe('いまの記録'); });
  it('セーブが無いときだけ、元のまま戻す', () => { const s = box(); expect(restoreOldGame(oldSave, s)).toBe(true); expect(s.m.get(OLD_KEY)).toBe(oldSave); expect(restoreOldGame('{}', box())).toBe(false); });
  it('こわれた記録でも止まらない', () => { for (const x of [null, '', '{', '{"v":2}', 'null', '{"v":1,"inv":5,"discovered":{}}']) expect(() => parseOldGame(x)).not.toThrow(); });
});

describe('控え', () => {
  it('往復しても同じ', () => { const b = makeBackup([], [], oldSave, new Date(0)); expect(parseBackup(JSON.stringify(b))).toEqual(b); });
  it('違うファイル・別の地球・こわれた中身は断る', () => {
    const b = makeBackup([], [], null);
    for (const x of ['x', '{}', JSON.stringify({ ...b, version: 2 }), JSON.stringify({ ...b, world: 'OTHER@1' }), JSON.stringify({ ...b, places: [{ id: 'a' }] }), JSON.stringify({ ...b, oldGame: '{' })]) expect(() => parseBackup(x)).toThrow();
  });
  it('ファイル名に使えない文字が無い', () => { expect(backupName(new Date(2026, 11, 24, 9, 5))).toBe('earth-terrarium-world-20261224-0905.json'); });
});
