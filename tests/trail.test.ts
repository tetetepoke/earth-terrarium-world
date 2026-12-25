import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it } from 'vitest';
import { WorldStore } from '../src/world/store';
import { MAX_TRAIL, apartKm, pastPlaces, whatsAt } from '../src/world/trail';
import { makeBackup, parseBackup } from '../src/world/backup';
const open = async () => { const s = new WorldStore(); await s.open(); return s; }, A = { lat: 10, lon: 20 }, A2 = { lat: 10.01, lon: 20 }, B = { lat: -30, lon: 100 }, C = { lat: 50, lon: 179.99 };
beforeEach(() => { (globalThis as { indexedDB: IDBFactory }).indexedDB = new IDBFactory(); });
describe('行った所', () => {
  it('降りるたびに残る。近くなら同じ所。同じ名前には番号が付く。開き直しても残る', async () => {
    const s = await open(); expect((await s.visit(A, '落葉樹の森', 1)).first).toBe(true); expect((await s.visit(A2, '草原', 5)).first).toBe(false); const b = await s.visit(B, '落葉樹の森', 3); expect(b.place.name).toBe('落葉樹の森 2'); await s.visit(C, '落葉樹の森', 4);
    expect((await open()).spots.map(p => [p.name, p.updatedAt])).toEqual([['落葉樹の森', 5], ['落葉樹の森 3', 4], ['落葉樹の森 2', 3]]); expect(s.home).toBeNull(); expect(apartKm(C, { lat: 50, lon: -179.99 })).toBeLessThan(2);
  });
  it('帰る場所を先頭に出す。印のそばの記録は1つにまとめる。帰る場所を変えても、自動の記録のまま', async () => {
    const s = await open(); await s.visit(A, '森', 1); await s.visit(B, '草原', 2); await s.add(A2, 'わが家'); expect(s.spots.map(p => p.name)).toEqual(['わが家', '草原']); expect(s.spotAt(A)?.name).toBe('わが家'); const c = (await s.visit(C, '砂漠', 9)).place; await s.setHome(c.id); expect(s.spots.map(p => [p.name, p.kind])).toEqual([['砂漠', 'home'], ['わが家', 'pin'], ['草原', 'trail']]);
  });
  it('多くなりすぎたら、古い自動の記録から消える。印は消えない', async () => { const s = await open(); await s.add({ lat: -80, lon: 0 }, '家'); for (let i = 0; i < MAX_TRAIL + 5; i++) await s.visit({ lat: 0, lon: i * 2 }, `土地${i}`, i + 1); expect(s.places.length).toBe(MAX_TRAIL + 1); expect(s.places.some(p => p.name === '土地4')).toBe(false); expect(s.home?.name).toBe('家'); expect((await open()).places.length).toBe(MAX_TRAIL + 1); });
  it('記録を始める前に行った所を、建てた物・発見から探す', async () => {
    const s = await open(); await s.discover('M001', 'seen', A); await s.discover('M002', 'seen', null); await s.change(h => { h.items.stone = 1; h.houses = [{ id: 1, kind: 'cabin', ...B, rot: 0, stage: 25 }, { id: 2, kind: 'storage', lat: -30.005, lon: 100, rot: 0, items: {} }]; return []; });
    const l = pastPlaces(s, A2, 1e15); expect(l.map(x => [Math.round(x.pos.lat), x.at])).toEqual([[-30, 0], [10, 1e15]]); expect(whatsAt(s, B)).toEqual(['🏠 丸太の家', '📦 物置']); expect(whatsAt(s, A)).toEqual([]);
  });
  it('控えに入り、戻しても自動の記録のまま', async () => { const s = await open(); await s.visit(A, '森'); const t = JSON.stringify(makeBackup(s.places, [], null)); (globalThis as { indexedDB: IDBFactory }).indexedDB = new IDBFactory(); const n = await open(); expect(await n.merge(parseBackup(t).places)).toBe(1); expect(n.spots[0]).toMatchObject({ name: '森', kind: 'trail' }); });
});
