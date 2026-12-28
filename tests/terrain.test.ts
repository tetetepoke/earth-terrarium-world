import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { parseEarth } from '@et/earth/data';
import { faceToDir, type Vec3 } from '@et/sim/cubesphere';
import { parseGeo } from '../src/earth/geo-data';
import { TERRAIN_VERSION, WorldTerrain } from '../src/terrain/terrain';
import { MAX_LEVEL, SEG, ashore, gentle, buildGrove, buildNode, groundRadius } from '../src/terrain/node';
import { comb, cross, flat, unit } from '../src/terrain/vec';
import { toDir } from '../src/world/geo';
import { goodCells } from '../src/world/places';
import * as THREE from 'three';
import { Animals } from '../src/adventure/animals';
import { DEFAULT_DISPLAY } from '@et/render/terrain-sampler';
import { FieldTexture, makeSurfaceMaterial } from '@et/render/surface-material';
import { GlobeSampler, LAKE_TAG, buildGlobeNode, lakeShader } from '../src/earth/globe';
import SITES from '../data/sites.json';
const load = (p: string) => { const b = gunzipSync(readFileSync(p)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length) as ArrayBuffer; };
const e = parseEarth(load('vendor/earth-terrarium/public/earth/earth-data.bin')), g = parseGeo(load('data/earth/earth-geo.bin'), e);
const T = new WorldTerrain({ N: e.head.N, seed: e.head.seed, planetRadius: e.head.planetRadius, seaLevel: e.head.seaLevel, height: e.f.height, slope: e.f.slope, rock: g.rock, receiver: g.receiver, discharge: e.f.discharge, lake: e.f.lake }), G = T.grid, N = G.N;
const cl = { tempC: e.f.tempC, precipMm: e.f.precipMm }, ctr = (c: number): Vec3 => [G.center[c * 3], G.center[c * 3 + 1], G.center[c * 3 + 2]];

const T1 = new WorldTerrain({ ...T.src, lake: undefined }), lakeCells = [...T.lakeOf.keys()].filter(c => T.lakeOf[c] >= 0);

describe('継ぎ目のない地形', () => {
  it('どのセルも、中心では科学計算と同じ陸・海', () => {
    let bad = 0; for (let c = 0; c < G.cellCount; c++) if ((T.sample(ctr(c)).height < 0) !== (e.f.height[c] - e.head.seaLevel < 0)) bad++; expect(bad).toBe(0);
  });
  it('セルの境目・6つの面の境目・極で、段差が 1 cm もない', () => {
    let worst = 0; const near = (a: Vec3, b: Vec3) => { worst = Math.max(worst, Math.abs(T.sample(a).height - T.sample(b).height)); }, q = 0.0005 / T.R;
    for (let f = 0; f < 6; f++) for (let i = 0; i < N; i += 3) for (let k = 0; k < 4; k++) { const s = -1 + i * 2 / N, t = -1 + (i * 7.31 + k * 13.7) % N * 2 / N; for (const [a, b] of [[s, t], [t, s]]) { const d = faceToDir(f, a, b), u = flat([0.3, 0.5, 0.8], d); near(unit(comb([d, 1], [u, q])), unit(comb([d, 1], [u, -q]))); } }
    for (const y of [1, -1]) for (let a = 0; a < 6.28; a += 0.1) near([Math.cos(a) * q, y, Math.sin(a) * q], [-Math.cos(a) * q, y, -Math.sin(a) * q]);
    expect(worst).toBeLessThan(0.01);
  });
  it('おすすめの場所には、家や焚き火を作れる平らな所がある', () => { const l = goodCells(e.cells, c => e.env(c)).filter(c => T.lakeOf[c] < 0), r = l.map(c => gentle(T, unit(ctr(c)))); expect(r.filter(x => x >= 0.4).length).toBeGreaterThan(l.length * 0.9); expect(r.some(x => x < 0.1)).toBe(true); });
  it('川は逆流せず、区間のつなぎ目で水面の高さがそろう', () => {
    let up = 0, n = 0; for (const l of T.segs) for (const s of l ?? []) { n++; if (s.zb > s.za + 1e-9) up++; } expect(n).toBeGreaterThan(3000); expect(up).toBe(0);
    for (let c = 0; c < G.cellCount; c++) { const r = g.receiver[c]; if (r >= 0 && !Number.isNaN(T.river[c]) && !Number.isNaN(T.river[r]) && T.lakeOf[c] < 0 && T.elev0(c) + 1 > T.river[r]) expect(T.river[r]).toBeLessThan(T.river[c]); }
  });
  it('補った分を引くと、科学計算の標高に戻る', () => { for (let c = 0; c < G.cellCount; c += 97) { const d = unit(comb([ctr(c), 1], [[0.3, 0.2, 0.1], 0.004])), s = T.sample(d); expect(s.science + s.added).toBeCloseTo(s.height, 6); expect(s.science).toBeCloseTo(T.science(d), 9); } });
  it('決めた場所の高さは変わらない（変えるときは版を上げる）', () => { expect(TERRAIN_VERSION).toBe(3); for (const s of SITES.sites.slice(0, 3)) expect(T1.sample(toDir(s)).height).toBe(T.sample(toDir(s)).height); expect(SITES.sites.map(s => Math.round(T.sample(toDir(s)).height * 100) / 100)).toMatchInlineSnapshot(`
    [
      610.45,
      2.5,
      2178.93,
      1018.96,
      1366.57,
    ]
  `); });
});
describe('湖', () => {
  it('科学計算で湖のあるセルは、中心がすべて湖。湖のないセルの中心は、湖にならない', () => { let miss = 0, extra = 0; for (let c = 0; c < G.cellCount; c++) { const k = T.sample(ctr(c)).kind === 'lake'; if (e.f.lake[c] > 0 && !k) miss++; if (!(e.f.lake[c] > 0) && k) extra++; } expect([lakeCells.length, miss, extra]).toEqual([591, 0, 0]); });
  it('水面と深さは、科学計算の値に近い', () => { const up: number[] = [], deep: number[] = []; for (const c of lakeCells) { const s = T.sample(ctr(c)); up.push(Math.abs(s.water! - (e.f.height[c] - e.head.seaLevel + e.f.lake[c] / 1000))); deep.push((s.water! - s.height) / (e.f.lake[c] / 1000)); } expect(Math.max(...up)).toBeLessThan(6); deep.sort((a, b) => a - b); expect(deep[295]).toBeGreaterThan(0.85); expect(deep[295]).toBeLessThan(1.15); });
  it('岸で水がこぼれない：湖のすぐ外の地面は水面より高く、湖の中は水面より低い', () => {
    let shores = 0, spill = 0, flat0 = 0; for (const c of lakeCells) for (let a = 0; a < 6; a++) { const d = ctr(c), u = flat([Math.cos(a + c), Math.sin(a + c), 0.3], d), at = (m: number) => unit(comb([d, 1], [u, m / T.R])); let lo = 0, hi = 0; for (let m = 2000; m < 160000; m += 2000) if (T.sample(at(m)).kind !== 'lake') { hi = m; lo = m - 2000; break; } if (!hi) continue;
      while (hi - lo > 0.5) { const m = (lo + hi) / 2; if (T.sample(at(m)).kind === 'lake') lo = m; else hi = m; } shores++; const w = T.sample(at(lo)), l = T.sample(at(hi)); if (l.height < w.water! - 0.02 && l.kind !== 'river') spill++; if (Math.abs(l.height - w.height) > 1 && l.kind !== 'river') flat0++; }
    expect(shores).toBeGreaterThan(1500); expect([spill, flat0]).toEqual([0, 0]);
  });
  it('湖から遠い所の高さは、版1と同じ。川の位置も同じ', () => { let same = 0, n = 0; for (let c = 0; c < G.cellCount; c += 5) { if (e.f.height[c] < e.head.seaLevel || Number.isFinite(T.river[c]) || T.lakeOf[c] >= 0) continue; const d = ctr(c), f = [0, 1, 2, 3].map(q => G.neighbors[c * 4 + q]); if (f.some(o => T.lakeOf[o] >= 0 || Number.isFinite(T.river[o]))) continue; n++; if (T.sample(d).height === T1.sample(d).height) same++; } expect(n).toBeGreaterThan(200); expect(same).toBe(n); });
  it('湖の中に降りるときは、岸に立つ', () => { for (const c of lakeCells.filter((_, i) => i % 12 === 0)) { const q = ashore(T, ctr(c)), s = T.sample(q); expect(s.kind).toBe('land'); expect(groundRadius(T, q).water).toBeNull(); } }, 60000);
  it('湖の中になる家は、島として残る。まわりの湖は変わらない', () => { const home = ctr(lakeCells[40]), K = new WorldTerrain({ ...T.src, keep: [home] }), g0 = groundRadius(K, home); expect(g0.water).toBeNull(); expect(g0.slope).toBeLessThan(0.01); const u = flat([0.1, 0.9, 0.2], home), at = (m: number) => unit(comb([home, 1], [u, m / T.R])); expect(K.sample(at(70)).height).toBeCloseTo(K.sample(home).height, 6); expect(K.sample(at(400)).kind).toBe('lake'); expect(K.sample(at(2000))).toEqual(T.sample(at(2000))); });
});
describe('地球の画面', () => {
  const src = e.renderSource(), S = new GlobeSampler(src, DEFAULT_DISPLAY, T);
  it('地面の高さは、歩く地形と同じ', () => { for (let c = 0; c < G.cellCount; c += 211) { const d = ctr(c), s = T.sample(d, Math.PI * T.R / 2 / 2 ** 14 / 16); expect(S.displayHeight(0, 0, 0, d, 14) - e.head.seaLevel).toBeCloseTo(s.kind === 'lake' ? s.water! : s.height, 6); } });
  it('湖は、湖の形の三角形だけに印がつく。印をのぞけば、セルの番号のまま', () => { const c = lakeCells[40], f = G.faceOf(c), { i, j } = G.ijOf(c), m = buildGlobeNode(S, { f, level: 5, x: i >> 1, y: j >> 1 }, 'normal'), l = [...m.terrain.cells], tag = l.filter(x => x % 1 > 0); expect(tag.length).toBeGreaterThan(30); expect(tag.length).toBeLessThan(l.length); for (const x of tag) expect(x % 1).toBeCloseTo(LAKE_TAG, 3); for (const x of l) expect(Math.floor(x + 0.5)).toBe(Math.floor(x)); });
  it('色の部品は、湖の印を読むように差し替わる。元が変わったら気づける', () => { const s = makeSurfaceMaterial(new FieldTexture(8), false).fragmentShader; expect(lakeShader(s)).toContain('isLake'); expect(() => lakeShader('')).toThrow(); });
});
describe('地面の1枚', () => {
  const at = (f: number, l: number, x: number, y: number) => buildNode(T, cl, f, l, x, y), P = (n: ReturnType<typeof at>, k: number) => [0, 1, 2].map(i => n.center[i] + n.pos[k * 3 + i]) as Vec3;
  it('となりの1枚と、ふちの点が 1 mm 以内でそろう', () => { const d = toDir(SITES.sites[0]), q = (l: number) => 2 ** l; void d; for (const [f, x, y] of [[0, 100000, 90000], [3, 40000, 200000]]) { const a = at(f, MAX_LEVEL, x, y), b = at(f, MAX_LEVEL, x + 1, y); expect(x).toBeLessThan(q(MAX_LEVEL)); for (let j = 0; j <= SEG; j++) { const A = P(a, j * 17 + 16), B = P(b, j * 17); expect(Math.hypot(A[0] - B[0], A[1] - B[1], A[2] - B[2])).toBeLessThan(0.001); } } });
  it('足元の高さは、描いている地面と 1 mm 以内で同じ', () => { const n = at(2, MAX_LEVEL, 131000, 70000); for (const k of [0, 20, 111, 200]) { const p = P(n, k); expect(Math.abs(groundRadius(T, unit(p)).r - Math.hypot(...p))).toBeLessThan(0.001); } });
  it('GPU に渡す座標は、1枚の中心からの小さな値だけ', () => { const n = at(1, MAX_LEVEL, 50000, 60000); expect(Math.max(...n.pos.map(Math.abs))).toBeLessThan(100); });
  it('川の中に降りるときは、近くの岸に立つ', () => { let n = 0; for (let c = 0; c < G.cellCount; c++) { const d = ctr(c); if (T.sample(d).kind !== 'river') continue; n++; const q = ashore(T, d); expect(T.sample(q).kind).toBe('land'); expect(Math.hypot(q[0] - d[0], q[1] - d[1], q[2] - d[2]) * T.R).toBeLessThan(5000); } expect(n).toBeGreaterThan(30); });
  it('草木は、いつ作っても同じ所にある', () => { expect(buildGrove(T, cl, 0, 16, 30000, 31000).list).toEqual(buildGrove(T, cl, 0, 16, 30000, 31000).list); });
  it('北極をまっすぐ通っても、向きが急に変わらない', () => { let d = unit([0.00002, 1, 0]), look = flat([-1, 0, 0], d); for (let i = 0; i < 400; i++) { const b = look; d = unit(comb([d, 1], [look, 1e-7])); look = flat(look, d); expect(Math.hypot(...cross(b, look))).toBeLessThan(1e-5); } expect(d[0]).toBeLessThan(0); });
});

describe('動物', () => {
  it('近づいても、通りすぎても消えない。遠く離れたら片づける', async () => {
    const box = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1)), a = new Animals(T, { at: () => [{ id: 'A00030', sea: false, fly: false, size: 1 }], first: () => null, model: async () => box });
    const all = (a as unknown as { all: Map<string, { home: Vec3 }> }).all, foot = (d: Vec3) => comb([d, groundRadius(T, d).r]), from = toDir(SITES.sites[2]), look = flat([0, 1, 0], from), run = (d: Vec3) => { for (let i = 0; i < 40; i++) a.update(foot(d), flat(look, d), 0); };
    run(from); expect(all.size).toBeGreaterThan(3); await Promise.resolve();
    const [key, one] = [...all][0];
    for (let k = 0; k <= 14; k++) { run(unit(comb([from, 1 - k / 10], [one.home, k / 10]))); expect(all.get(key)).toBe(one); }
    run(unit(comb([one.home, 1], [flat(look, one.home), 200 / T.R]))); expect(all.has(key)).toBe(false);
  });
});
