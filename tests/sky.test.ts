import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it } from 'vitest';
import { Weather, rainShare, FIRE_WET } from '../src/adventure/sky';
import { Camp, freshBody, tickBody } from '../src/adventure/camp';
import { DAY_MS } from '../src/adventure/nature';
import { WorldStore } from '../src/world/store';
const P = { lat: 12, lon: 34 }, open = async () => { const s = new WorldStore(); await s.open(); return s; }, MM = [0, 800, 1600, 9000];
beforeEach(() => { (globalThis as { indexedDB: IDBFactory }).indexedDB = new IDBFactory(); });
describe('天気', () => {
  it('雨の割合は年降水量から決まり、平均3時間続く。乾いた土地は3%、多くても30%', () => {
    const w = new Weather(MM, 's'); expect(MM.map(rainShare)).toEqual([0.03, 0.1, 0.2, 0.3]);
    for (let c = 0; c < 4; c++) { let on = 0, runs = 0, was = false; const N = 48000; for (let h = 0; h < N; h++) { const r = w.wet(c, h * 60); if (r) { on++; if (!was) runs++; } was = r; } expect(Math.abs(on / N - rainShare(MM[c]))).toBeLessThan(0.02); expect(on / runs).toBeGreaterThan(2.5); expect(on / runs).toBeLessThan(3.5); }
  });
  it('同じ場所・同じ時刻なら、いつ調べても同じ。場所が違えば違う。寒いと雪', () => {
    const a = new Weather(MM, 's'), b = new Weather(MM, 's'), t = 1.79e9, l = (w: Weather, c: number) => Array.from({ length: 900 }, (_, i) => w.wet(c, t + i * 60)); const x = l(a, 2); for (let i = 899; i >= 0; i--) expect(b.wet(2, t + i * 60)).toBe(x[i]); expect(l(a, 3)).not.toEqual(x);
    const i = x.indexOf(true); expect(a.at(2, t + i * 60, 10)).toBe('rain'); expect(a.at(2, t + i * 60, -3)).toBe('snow'); expect(a.at(2, t + x.indexOf(false) * 60, -3)).toBe('clear'); const n = a.change(2, t + i * 60); expect(a.wet(2, t + (i + n) * 60)).toBe(false); if (n > 1) expect(a.wet(2, t + (i + n - 1) * 60)).toBe(true);
  });
});
describe('雨の影響', () => {
  it('ぬれると、早く冷える', () => { const f = (wet: boolean) => { const b = freshBody(); for (let i = 0; i < 60; i++) tickBody(b, 1, 'rest', { airC: 5, fireHeat: 0, bed: false, shelter: false, clothing: 0, wet }, true); return b.temp; }; expect(f(true)).toBeLessThan(f(false) - 0.3); });
  it('焚き火は早く減り、ときどき消える。雨の中では火がつきにくい', async () => {
    const env = { airC: 20, fireHeat: 0, bed: false, shelter: false, clothing: 0 }, mk = async (rnd: number) => { const s = await open(), c = new Camp(s, () => rnd); await s.change(h => { h.items.hand_drill = 1; return []; }); await c.op(() => true, (_, f) => { f.push({ id: 1, ...P, lit: false, fuel: 100 }); }); return c; };
    const c = await mk(0.3); expect(await c.ignite(1, true)).toBe('smoke'); expect(await c.ignite(1, false)).toBe('lit'); c.tick(10, 'rest', env, true, () => true); expect(c.fires[0].fuel).toBeCloseTo(100 - 10 * FIRE_WET, 6); c.tick(10, 'rest', env, true); expect(c.fires[0].fuel).toBeCloseTo(90 - 10 * FIRE_WET, 6);
    const d = await mk(0); await d.ignite(1, true); const out = d.tick(1, 'rest', env, true, () => true); expect(out.length).toBe(1); expect(out[0].fuel).toBeGreaterThan(0); expect(d.fires[0].lit).toBe(false);
  });
  it('畑は、閉じている間に降った雨でもうるおい、早く育つ', async () => {
    const grow = async (rain: (min: number) => boolean) => { (globalThis as { indexedDB: IDBFactory }).indexedDB = new IDBFactory(); const c = new Camp(await open()); await c.op(() => true, (_, __, h) => { h.push({ id: 1, kind: 'farm', ...P, rot: 0, crop: { kind: 'berry', growth: 0, moist: 0, at: c.now() } }); }); c.clock.skew += 2 * DAY_MS; c.grow(() => ({ tempC: 20, suit: 1 }), (_, m) => rain(m)); return c.houses[0].crop!; };
    const dry = await grow(() => false), wet = await grow(() => true), t0 = Date.now() / 1000, early = await grow(m => m < t0 + 1440), w = (await grow(m => m > t0 + 2 * 1440 - 60)); expect(wet.growth).toBeGreaterThan(dry.growth * 4); expect(wet.moist).toBe(1); expect(early.growth).toBeGreaterThan(dry.growth); expect(early.moist).toBeGreaterThan(0); expect(early.moist).toBeLessThan(0.5); expect(w.moist).toBeGreaterThan(0.9); expect(w.growth).toBeLessThan(early.growth);
  });
});
