import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it } from 'vitest';
import { CROPS } from '@et/game/village';
import { growIn, likes, poured, seep, soilText, thirst } from '../src/adventure/soil';
import { Camp } from '../src/adventure/camp';
import { makeBackup, parseBackup } from '../src/world/backup';
import { WorldStore, validLand } from '../src/world/store';
beforeEach(() => { (globalThis as { indexedDB: IDBFactory }).indexedDB = new IDBFactory(); });
const grown = (kind: string, irr: number, days: number, t = 20, rain = false) => { const c = { kind, growth: 0, moist: 0.6 }; for (let m = 0; m < days * 1440; m += 30) growIn(c, 30, t, rain, 1, irr); return c; };
describe('土の水と作物', () => {
  it('作物ごとに、ちょうどよい水の量がちがう。雨の多い土地の植物ほど、多く水がいる', () => { for (const k of Object.keys(CROPS)) { const [a, b] = likes(k); expect(a).toBeGreaterThan(0.15); expect(b).toBeGreaterThan(a + 0.15); expect(thirst(k, (a + b) / 2)).toBe(1.25); expect(thirst(k, 0)).toBeLessThan(0.2); expect(thirst(k, poured(k, 0))).toBe(1.25); expect(soilText(k, poured(k, 0))).toBe('good'); } expect(likes('banana')[0]).toBeGreaterThan(likes('hazel')[0] + 0.2); expect(thirst('hazel', 1)).toBeLessThan(0.7); });
  it('水路のそばの畑は、水やりなしで乾いた畑の数倍育つ。水びたしだと遅くなる', () => { const dry = grown('amaranth', 0, 4), wet = grown('amaranth', 0.6, 1.2), flood = grown('hazel', 1, 1.5), good = grown('hazel', 0.55, 1.5); expect(grown('amaranth', 0.6, 4).growth).toBe(1); expect(dry.growth).toBeLessThan(1); expect(dry.moist).toBeLessThan(0.05); expect(wet.growth / 1.2).toBeGreaterThan(dry.growth / 4 * 1.8); expect(good.growth).toBeGreaterThan(flood.growth * 1.5); });
  it('暑いほど早く乾く。雨でしめる。水は、近く、水面が高いほどしみる', () => { expect(grown('berry', 0, 0.4, 24).moist).toBeLessThan(grown('berry', 0, 0.4, 8).moist); expect(grown('berry', 0, 0.2, 15, true).moist).toBeGreaterThan(0.85); expect(seep(1, 0.3)).toBeGreaterThan(seep(5, 0.3)); expect(seep(5, 0.3)).toBeGreaterThan(seep(5, 2.5)); expect(seep(9.5, 0)).toBe(0); expect(seep(0, 0)).toBeLessThan(1); });
  it('畑の水と、掘った所の水は、保存しても控えにしても残る。前の形の記録もそのまま読める', async () => {
    const s = new WorldStore(); await s.open(); const c = new Camp(s); await c.op(() => true, (_, __, h) => { h.push({ id: 1, kind: 'farm', lat: 0, lon: 0, rot: 0, wet: 0.5, crop: { kind: 'berry', growth: 0, moist: 0.1, at: c.now() } }); }); await s.change(h => { h.land = [{ key: '1/5/5', cells: [3, -600, -600, 4, -500, -500] }]; return []; });
    const day = s.land.get('e1:1/5/5')!.updatedAt; await s.soak([{ key: '1/5/5', wet: [3, 400, 4, 300] }, { key: '1/9/9', wet: [1, 1] }], 123); expect(s.land.size).toBe(1); expect(s.land.get('e1:1/5/5')!.updatedAt).toBe(day); await s.change(h => { h.land = [{ key: '1/5/5', cells: [3, -700, -700, 4, -500, -500] }]; return []; });
    const t = new WorldStore(); await t.open(); const l = t.land.get('e1:1/5/5')!; expect(l.wet).toEqual([3, 400, 4, 300]); expect(l.wetAt).toBe(123); expect(l.cells[1]).toBe(-700); expect(t.camp.houses[0].wet).toBe(0.5); const b = parseBackup(JSON.stringify(makeBackup([], [], null, new Date(0), t.bagRecord, [], [...t.land.values()]))); expect(b.land[0].wet).toEqual([3, 400, 4, 300]); expect(validLand({ ...l, wet: undefined })).toBe(true); expect(validLand({ ...l, wet: [3] })).toBe(false); expect(validLand({ ...l, wet: [3, -4] })).toBe(false); await t.soak([{ key: '1/5/5', wet: [] }], 200); expect(t.land.get('e1:1/5/5')!.wet).toBeUndefined();
  });
});
