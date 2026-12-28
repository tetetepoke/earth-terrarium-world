import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { beforeEach, describe, expect, it } from 'vitest';
import { dirToFace, type Vec3 } from '@et/sim/cubesphere';
import { parseEarth } from '@et/earth/data';
import { parseGeo } from '../src/earth/geo-data';
import { Camp } from '../src/adventure/camp';
import { MAX_LEVEL, SEG, buildNode, groundRadius } from '../src/terrain/node';
import { halfOf } from '../src/terrain/streams';
import { WorldTerrain } from '../src/terrain/terrain';
import { terrainSource } from '../src/terrain/world';
import { comb, cross, unit } from '../src/terrain/vec';
import { makeBackup, parseBackup } from '../src/world/backup';
import { toDir } from '../src/world/geo';
import { goodCells } from '../src/world/places';
import { WorldStore } from '../src/world/store';
import SITES from '../data/sites.json';
const load = (p: string) => { const b = gunzipSync(readFileSync(p)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length) as ArrayBuffer; };
const e = parseEarth(load('vendor/earth-terrarium/public/earth/earth-data.bin')), g = parseGeo(load('data/earth/earth-geo.bin'), e), src = { ...terrainSource(e, g), rain: e.f.precipMm, temp: e.f.tempC }, T = new WorldTerrain(src), OLD = new WorldTerrain(terrainSource(e, g)), S = T.streams!, cl = { tempC: e.f.tempC, precipMm: e.f.precipMm };
const G = (a: Vec3, b: Vec3) => Math.hypot(...comb([a, 1], [b, -1])) * T.R, ctr = (c: number) => unit([0, 1, 2].map(i => T.grid.center[c * 3 + i]) as Vec3), SITE = toDir(SITES.sites.find(s => s.id === 'stream')!) as Vec3, AREAS = [SITE, ...goodCells(e.cells, c => e.env(c)).filter((_, i) => i % 90 === 7).map(ctr)];
beforeEach(() => { (globalThis as { indexedDB: IDBFactory }).indexedDB = new IDBFactory(); });

describe('沢・小川・滝・池', () => {
  it('テスト地点「滝のある沢」：すぐそばに流れと滝がある。暮らしやすい土地の多くで、歩いて行ける所に水がある', async () => {
    expect(T.sample(SITE).kind).toBe('land'); expect(G(S.shore(SITE, 200)!, SITE)).toBeLessThan(40); expect(S.within(SITE, 80).pieces.some(p => p.fall && p.za - p.zb > 5)).toBe(true); const l = goodCells(e.cells, c => e.env(c)).filter((_, i) => i % 25 === 3).map(ctr); let ok = 0; for (const d of l) { if (S.shore(d, 1500)) ok++; await new Promise(r => setTimeout(r)); } expect(ok / l.length).toBeGreaterThan(0.75);
  }, 120000);
  it('沢が大きな川や湖に入る所でも、水面に穴があかない', () => {
    let wet = 0; for (const [d, l] of [[[0.24420979153013575, -0.5879504311788135, -0.7711522989639952], 14], [[-0.27837029591093815, -0.6009733927658442, 0.7492269079137289], 16], [[0.5416869643162467, -0.5416669035904679, 0.6427847215394623], 14], [[-0.8887258323852616, 0.40711358875068054, -0.21077220097931734], 14], [[0.3213334908365663, 0.1504777951703231, -0.9349338055859702], 15]] as [Vec3, number][]) { const p = dirToFace(...d), M = 2 ** l, N = buildNode(T, cl, p.f, l, Math.floor((p.s + 1) / 2 * M), Math.floor((p.t + 1) / 2 * M)); if (N.water) wet++; expect(N.water!.every(Number.isFinite) && N.pos.every(Number.isFinite)).toBe(true); } expect(wet).toBe(5);
  }, 60000);
  it('水は必ず下り、区間はつながる。水が多いほど川幅が広い', () => {
    let n = 0; for (const d of AREAS) { const m = new Map<string, ReturnType<typeof S.within>['pieces']>(); for (const p of S.within(d, 1500).pieces) (m.get(p.of) ?? m.set(p.of, []).get(p.of)!).push(p); for (const l of m.values()) { l.sort((a, b) => a.s - b.s); for (const [k, p] of l.entries()) { expect(p.zb).toBeLessThanOrEqual(p.za + 1e-9); expect(p.speed).toBeGreaterThan(0); expect(Number.isFinite(p.ha + p.hb + p.depth)).toBe(true); const q = l[k + 1]; if (q && Math.abs(q.s - p.s - p.len) < 1) { expect(q.za).toBeCloseTo(p.zb, 6); expect(G(q.a, p.b)).toBeLessThan(0.01); } n++; } } } expect(n).toBeGreaterThan(1500); expect(halfOf(1)).toBeGreaterThan(halfOf(0.01));
  }, 120000);
  it('岸から水がこぼれない。川底は水面より低く、岸は高い', () => {
    let n = 0, spill = 0; for (const d of AREAS.slice(0, 6)) for (const p of S.within(d, 700).pieces) { if (p.fall) continue; const m = unit(comb([p.a, 1], [p.b, 1])), sd = unit(cross(comb([p.b, 1], [p.a, -1]), m)), z = (p.za + p.zb) / 2, h = (p.ha + p.hb) / 2, c = T.sample(m); if (c.water === null || T.plain(m).kind !== 'land') continue; n++; expect(c.height).toBeLessThan(c.water); expect(c.kind === 'river' || c.kind === 'lake').toBe(true); for (const s of [1, -1]) { const q = T.sample(unit(comb([m, 1], [sd, s * (h + 1.6) / T.R]))); if (q.water === null && q.height < z - 0.05 && q.bank > 0.5) spill++; } } expect(n).toBeGreaterThan(200); expect(spill / n).toBeLessThan(0.02);
  }, 120000);
  it('となりの1枚と、ふちがそろう。足元の高さは、描いた地面と同じ', () => {
    const w = S.within(SITE, 200).pieces.filter(q => !q.fall)[3].a; let max = 0;
    const E = unit(cross([0, 1, 0], w)), N = cross(w, E); let last = groundRadius(T, w).r; for (let k = 1; k < 900; k++) { const d = unit(comb([w, 1], [E, k * 0.08 / T.R], [N, k * 0.05 / T.R])), r = groundRadius(T, d).r; max = Math.max(max, Math.abs(r - last)); last = r; } expect(max).toBeLessThan(1.2); // 0.09 m 進む間の高さの差。がけはあっても、穴は無い
    const q = dirToFace(...w), M = 2 ** MAX_LEVEL, x = Math.floor((q.s + 1) / 2 * M), y = Math.floor((q.t + 1) / 2 * M), A = buildNode(T, cl, q.f, MAX_LEVEL, x, y), B = buildNode(T, cl, q.f, MAX_LEVEL, x + 1, y), V = SEG + 1; for (let j = 0; j < V; j++) { const a = [0, 1, 2].map(i => A.pos[(j * V + SEG) * 3 + i] + A.center[i]), b = [0, 1, 2].map(i => B.pos[j * V * 3 + i] + B.center[i]); expect(Math.hypot(...a.map((v, i) => v - b[i]))).toBeLessThan(0.002); }
  });
  it('科学計算の値・海・大きな川・湖は変わらない。粗い地面（地球の画面）には作らない', () => {
    let same = 0, n = 0; for (let c = 0; c < e.cells; c += 37) { const d = ctr(c), a = T.sample(d), b = OLD.sample(d); expect(a.science).toBe(b.science); if (b.kind !== 'land') expect(a).toEqual(b); n++; if (a.height === b.height) same++; expect(T.sample(d, 300)).toEqual(OLD.sample(d, 300)); } expect(same / n).toBeGreaterThan(0.6);
  }, 60000);
  it('いつ作っても同じ。見る順番が変わっても同じ', () => { const A = new WorldTerrain(src), B = new WorldTerrain(src), l = AREAS.slice(1, 4); for (const d of l) A.streams!.within(d, 900); const f = (x: WorldTerrain, d: Vec3) => x.streams!.within(d, 600).pieces.map(p => [p.of, p.s.toFixed(3), p.za.toFixed(4), p.ha.toFixed(4)].join()).sort(); for (const d of [...l].reverse()) expect(f(B, d)).toEqual(f(A, d)); }, 60000);
  it('流れの向きと速さ。真ん中が速く、岸の外では流れない。流れこむ先は下流', () => { const p = S.within(SITE, 150).pieces.filter(q => !q.fall && q.len > 8)[2], m = unit(comb([p.a, 1], [p.b, 1])), c = S.current(m)!; expect(c.speed).toBeGreaterThan(0.2); expect(G(unit(comb([m, 1], [c.dir, 2 / T.R])), p.b)).toBeLessThan(G(m, p.b)); const sd = unit(cross(comb([p.b, 1], [p.a, -1]), m)); expect(S.current(unit(comb([m, 1], [sd, 60 / T.R])))).toBeNull(); });
});
describe('前からある物を守る', () => {
  it('沢ができる前に建てた家のまわりは、地面も水も変わらない', () => {
    const p = S.within(SITE, 300).pieces.filter(q => !q.fall)[5], home = unit(comb([p.a, 1], [p.b, 1])); expect(T.sample(home).water).not.toBeNull(); const K = new WorldTerrain({ ...src, hold: [home] }); for (let k = 0; k < 40; k++) { const a = k * 0.7, r = k * 0.6, E = unit(cross([0, 1, 0], home)), N = cross(home, E), d = unit(comb([home, 1], [E, Math.cos(a) * r / T.R], [N, Math.sin(a) * r / T.R])); if (r < 25) { expect(K.sample(d).height).toBe(OLD.sample(d).height); expect(K.sample(d).water).toBeNull(); } }
  }, 60000);
  it('守る場所は1度だけ決めて残る。控えにも入る。前の控えも読める', async () => {
    const s = new WorldStore(); await s.open(); expect(s.stay).toBeNull(); await s.change(h => { h.stay = [[10, 20]]; h.items.stone = 1; return []; }); const t = new WorldStore(); await t.open(); expect(t.stay).toEqual([[10, 20]]); const x = JSON.stringify(makeBackup([], [], null, new Date(0), s.bagRecord, [])); expect(parseBackup(x).bag!.stay).toEqual([[10, 20]]); const old = JSON.parse(x); delete old.bag.stay; expect(parseBackup(JSON.stringify(old)).bag!.stay).toBeUndefined(); old.bag.stay = [[999, 0]]; expect(() => parseBackup(JSON.stringify(old))).toThrow();
  });
  it('くんだ水をわかすと、安全な水になる。入れ物は戻る', async () => { const s = new WorldStore(); await s.open(); const c = new Camp(s, () => 0.01); await c.op(h => { h.items.water_bark = 2; return true; }, (_, f) => { f.push({ id: 1, lat: 0, lon: 0, lit: false, fuel: 9 }); }); expect(await c.boil()).toBe(0); c.fires[0].lit = true; expect(await c.boil()).toBe(2); expect(s.bag).toEqual({ boiled_water: 2 }); expect(await c.eat('boiled_water')).toBe('ok'); expect(s.bag).toEqual({ boiled_water: 1, bark_container: 1 }); await c.op(h => { h.items.water_bark = 1; return true; }, () => {}); expect(await c.eat('water_bark')).toBe('sick'); });
});
