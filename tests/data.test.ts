import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { parseEarth } from '@et/earth/data';
import { ENTRIES } from '@et/atlas/entries';
import { ITEMS } from '@et/game/data';
import { parseGeo } from '../src/earth/geo-data';
import { canonical, issuedName } from '../src/world/ids';
import { DEPOSIT_IDS, ROCK_IDS, findsAt } from '../src/world/minerals';
import { allItems, cellsOf } from '../src/atlas/items';
import { WorldStore } from '../src/world/store';
import { makeBackup, parseBackup } from '../src/world/backup';
import ids from '../data/ids.json';
import registry from '../data/atlas/registry.json';

const gz = readFileSync('vendor/earth-terrarium/public/earth/earth-data.bin'), cut = (b: Buffer) => b.buffer.slice(b.byteOffset, b.byteOffset + b.length) as ArrayBuffer;
const e = parseEarth(cut(gunzipSync(gz))), g = parseGeo(cut(gunzipSync(readFileSync('data/earth/earth-geo.bin'))), e);

describe('地球データ v2', () => {
  it('公開中の地球データと同じ地球から作られている', () => { expect(g.head.base.sha256).toBe(createHash('sha256').update(gz).digest('hex')); });
  it('川は必ず隣へ流れ、輪にならず、海か出口のない盆地に着く', () => {
    const end = new Int32Array(e.cells); // 1 = 着くと分かっている
    for (let c = 0; c < e.cells; c++) {
      if (e.f.depth[c] > 0) { expect(g.receiver[c]).toBe(-1); continue; }
      const path: number[] = []; let p = c;
      while (p >= 0 && e.f.depth[p] <= 0 && !end[p]) { path.push(p); expect(path.length).toBeLessThan(e.cells); const r = g.receiver[p]; if (r >= 0) expect([0, 1, 2, 3].some(k => e.grid.neighbors[p * 4 + k] === r)).toBe(true); else expect(r).toBe(-2); p = r; }
      path.forEach(x => end[x] = 1);
    }
  });
  it('岩石・鉱床の番号が、図鑑の番号につながる', () => {
    expect(g.head.rocks.length).toBe(ROCK_IDS.length); expect(g.head.depositTypes.length).toBe(DEPOSIT_IDS.length);
    for (const id of [...ROCK_IDS, ...DEPOSIT_IDS]) expect(issuedName(id)).toBeTruthy();
    expect(g.head.depositTypes.map(d => d.name)).toEqual(['斑岩銅鉱床', '海底熱水鉱床', '漂砂鉱床（砂金・砂スズ）', '蒸発岩（岩塩・石こう）', 'ボーキサイト']);
    expect(DEPOSIT_IDS.map(issuedName)).toEqual(['銅鉱石（斑岩銅鉱床）', '海底の熱水鉱石', '砂金・砂スズ（漂砂鉱床）', '岩塩・石こう（蒸発岩）', 'ボーキサイト']);
    for (let c = 0; c < e.cells; c++) expect(g.rock[c]).toBeLessThan(5);
  });
  it('鉱床があると言うのは、科学計算で鉱床ができた所だけ', () => { for (let c = 0; c < e.cells; c++) for (const f of findsAt(g, c)) { const has = g.deposits(c).some(d => DEPOSIT_IDS[d.type] === f.id); expect(has).toBe(f.how !== 'maybe'); } });
  it('計算していない物は、理由つきで空になっている', () => { expect(g.head.missing).toMatchObject({ season: 'not_computed', coal: 'not_computed' }); });
});

describe('共通番号', () => {
  const issued = ids.issued.map(x => x.id), known = new Set([...registry.entries.map(x => x.id), ...issued]);
  it('重複がなく、別名の行き先がすべてある', () => { expect(known.size).toBe(registry.entries.length + issued.length); for (const a of Object.values(ids.aliases)) expect(known.has(a.to)).toBe(true); });
  it('ゲームと図鑑が使う番号は、正式・別名・未決のどれかに必ず入っている（未知の番号が0件）', () => {
    const pend = new Set(ids.pending.map(x => x.id)), all = ids.aliases as Record<string, unknown>;
    const used = [...ENTRIES.map(x => x.id), ...Object.values(ITEMS).map(x => x.atlasId)]; expect(used.filter(i => i && !known.has(i) && !all[i] && !pend.has(i))).toEqual([]);
  });
  it('学名が違う物・名前が同じだけの物は、同じ物にしない', () => { expect(canonical('CL-A028')).toBe('A00180'); expect(canonical('CL-A016')).toBe('CL-A016'); expect(canonical('CL-F0004')).toBe('F00036'); expect(canonical('CL-F0001')).toBe('CL-F0001'); expect(canonical('G1-M001')).toBe('M00001'); });
  it('素材13件が、確認リストの順に R00001〜R00013 になる', () => { expect(ids.issued.filter(x => x.id[0] === 'R').slice(0, 13).map(x => x.name)).toEqual(['石の刃（剥片）', '生木の枝', '枯れ枝', '植物の繊維', 'ひも', '樹皮', '枯れ草', '落ち葉', '毛皮', '骨', '丸太', '短い丸太', '土']); });
  it('2つの番号が、同じ正式番号に重ならない', () => { const t = Object.values(ids.aliases).filter(a => a.match === 'same').map(a => a.to); expect(new Set(t).size).toBe(t.length); });
  it('非公開の図鑑の説明やハッシュが混ざっていない', () => { for (const x of registry.entries) expect(Object.keys(x).sort()).toEqual(['en', 'id', 'ja', 'kind', 'status']); });
});

describe('図鑑の項目', () => {
  it('番号が重ならず、5つの分類すべてに項目がある', () => { const l = allItems(); expect(new Set(l.map(x => x.id)).size).toBe(l.length); for (const c of ['animal', 'food', 'plant', 'mineral', 'craft']) expect(l.some(x => x.cat === c)).toBe(true); });
  it('岩石は陸のすべてのセルをちょうど1回ずつ覆う', () => { const sea = (c: number) => e.f.depth[c] > 0; let n = 0, land = 0; for (const id of ROCK_IDS) n += cellsOf(id, g, sea).cells.length; for (let c = 0; c < e.cells; c++) if (!sea(c)) land++; expect(n).toBe(land); });
});

describe('発見の記録', () => {
  it('最初の1回だけ記録し、正式番号で残り、控えから戻せる', async () => {
    (globalThis as { indexedDB: IDBFactory }).indexedDB = new IDBFactory(); const a = new WorldStore(); await a.open();
    expect(await a.discover('CL-A028', 'seen', { lat: 1, lon: 2 })).toBe(true); expect(await a.discover('A00180', 'seen', null)).toBe(false);
    const b = new WorldStore(); await b.open(); expect([...b.found.keys()]).toEqual(['A00180']);
    const text = JSON.stringify(makeBackup([], [...b.found.values()], null)); (globalThis as { indexedDB: IDBFactory }).indexedDB = new IDBFactory();
    const c = new WorldStore(); await c.open(); expect(await c.mergeFound(parseBackup(text).discoveries)).toBe(1); expect(c.found.get('A00180')?.pos).toEqual({ lat: 1, lon: 2 });
  });
  it('Phase 1 の記録が、版を上げても残る', async () => {
    const f = new IDBFactory(); (globalThis as { indexedDB: IDBFactory }).indexedDB = f;
    await new Promise<void>(ok => { const r = f.open('etWorld', 1); r.onupgradeneeded = () => { r.result.createObjectStore('places', { keyPath: 'id' }).put({ id: 'p', rev: 1, updatedAt: 1, ownerId: 'local', world: 'TERRARIUM-1@1', pos: { lat: 1, lon: 1 }, name: '家', kind: 'home' }); }; r.onsuccess = () => { r.result.close(); ok(); }; });
    const s = new WorldStore(); await s.open(); expect(s.saved).toBe(true); expect(s.home?.name).toBe('家');
  });
  it('発見の記録ができる前の控えも読める', () => { const { discoveries: _, ...old } = makeBackup([], [], null); expect(parseBackup(JSON.stringify(old)).discoveries).toEqual([]); });
});
