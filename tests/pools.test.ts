import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import type { Vec3 } from '@et/sim/cubesphere';
import { parseEarth } from '@et/earth/data';
import { parseGeo } from '../src/earth/geo-data';
import { Digging, frameAt, type Frame3, type Plan } from '../src/adventure/dig';
import { Edits } from '../src/terrain/edit';
import { groundRadius } from '../src/terrain/node';
import { Pools } from '../src/terrain/pools';
import { WorldTerrain } from '../src/terrain/terrain';
import { terrainSource } from '../src/terrain/world';
import { comb, flat, unit } from '../src/terrain/vec';
import { toDir } from '../src/world/geo';
import SITES from '../data/sites.json';
const load = (p: string) => { const b = gunzipSync(readFileSync(p)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length) as ArrayBuffer; };
const e = parseEarth(load('vendor/earth-terrarium/public/earth/earth-data.bin')), g = parseGeo(load('data/earth/earth-geo.bin'), e), T = new WorldTerrain({ ...terrainSource(e, g), rain: e.f.precipMm, temp: e.f.tempC }), cl = { tempC: e.f.tempC, precipMm: e.f.precipMm };
const ME = toDir(SITES.sites.find(s => s.id === 'stream')!) as Vec3, S = T.streams!;
const world = () => { const E = T.edit = new Edits(), D = new Digging(T, E, cl, g), P = T.pools = new Pools(T, E, (f, i, j) => D.base(f, i, j)); const put = (p: Plan | string) => { if (typeof p === 'string') throw new Error(p); for (const q of D.patches(p.moves)) E.set(q); P.touch(p.moves.map(m => [m.v.f, m.v.i, m.v.j])); return p; }; return { E, D, P, put }; };
const go = (P: Pools, sec: number) => { for (let k = 0; k < sec / 0.07; k++) P.step(0.07); };
/** 沢の区間の、岸の向こうへ伸びる水路 */
export const site = (want = 0.9) => { const l = S.within(ME, 260).pieces.filter(p => !p.fall && p.depth > 0.6).map(p => { const m = unit(comb([p.a, 1], [p.b, 1])), ab = comb([p.b, 1], [p.a, -1]), n = flat(ab, m), side: Vec3 = [n[1] * m[2] - n[2] * m[1], n[2] * m[0] - n[0] * m[2], n[0] * m[1] - n[1] * m[0]]; return [1, -1].map(s => { const z = comb([side, s]) as Vec3, at = unit(comb([m, 1], [z, (p.ha + 11 - 0.6) / T.R])); return { p, level: (p.za + p.zb) / 2, F: frameAt(at, z), rise: groundRadius(T, unit(comb([m, 1], [z, (p.ha + 22) / T.R]))).r - T.R - (p.za + p.zb) / 2 }; }); }).flat(); return l.sort((a, b) => Math.abs(a.rise - want) - Math.abs(b.rise - want))[0]; };
const along = (F: Frame3, z: number, x = 0) => unit(comb([F.at, 1], [F.z, z / T.R], [F.x, x / T.R]));

describe('掘った所を流れる水', () => {
  it('川とつないだ水路に、水が流れこむ。つながっていない穴には入らない。水の出入りは、いつも合う', () => {
    const c = site(), { D, P, put } = world(), before = T.sample(ME); P.around(c.F.at); put(D.canal(c.F, 0.6, 11, c.level - 0.5)); P.around(c.F.at); expect(P.count).toBeGreaterThan(100); go(P, 90);
    for (const z of [-8, 0, 8]) expect(P.level(along(c.F, z)), `${z}`).not.toBeNull(); expect(P.level(along(c.F, -8))!).toBeGreaterThan(P.level(along(c.F, 9))! - 0.02); expect(P.level(along(c.F, -8))!).toBeLessThan(c.level + 0.05); expect(groundRadius(T, along(c.F, 0)).water).not.toBeNull();
    const { in: i, back, lost, rain } = P.sum; expect(Math.abs(i + rain - back - lost - P.volume())).toBeLessThan(0.02 * i + 0.01); expect(P.intake).toBeLessThanOrEqual(c.p.ha * c.p.depth * c.p.speed); expect(T.sample(ME)).toEqual(before);
    const w = world(), at = along(c.F, 9); w.put(w.D.dig(frameAt(at, c.F.z), 'stone_shovel').plan as Plan); w.P.around(at); go(w.P, 60); expect(w.P.volume()).toBe(0); expect(w.P.level(at)).toBeNull();
  }, 60000);
  it('くぼ地に水がたまって池になる。水のもとが無ければ増えず、だんだん乾く。雨では増える', () => {
    const c = site(), { D, P, put } = world(); put(D.canal(c.F, 0.6, 11, c.level - 0.5)); const end = along(c.F, 9), pond = D.carve(frameAt(end, c.F.z), 2, 2, c.level - 1.6); put(pond); P.around(end); go(P, 200); const v = P.volume(), lv = P.level(end)!; expect(v).toBeGreaterThan(10); expect(lv).toBeGreaterThan(c.level - 1); expect(lv - (groundRadius(T, end).r - T.R)).toBeGreaterThan(0.6);
    // 入口をうめる：もう増えない。まわりと高さがそろうと、流れも止まる
    const mouth = along(c.F, -8.5); let k = 0; for (; k < 12; k++) { const q = D.pile(frameAt(along(c.F, -8.5 + (k % 3) * 0.5), c.F.z), 'stone_shovel').plan; if (typeof q !== 'string') put(q); } expect(groundRadius(T, mouth).r - T.R).toBeGreaterThan(c.level); const i0 = P.sum.in; go(P, 60); const v1 = P.volume(); expect(P.sum.in - i0).toBeLessThan(6); go(P, 60); expect(P.volume()).toBeLessThanOrEqual(v1 + 0.3); expect(P.intake).toBeLessThan(0.05);
    const v2 = P.volume(); P.weather(1440, 20); expect(P.volume()).toBeLessThan(v2); expect(P.volume()).toBeGreaterThan(v2 * 0.7); const v3 = P.volume(); P.weather(60, 20, 40); expect(P.volume()).toBeGreaterThan(v3);
  }, 60000);
  it('下り坂の水路では流れ続け、高い所から低い所へ進む。段差では落ちる', () => {
    const c = site(-3), { D, P, put } = world(); expect(c.rise).toBeLessThan(-1); put(D.canal(c.F, 0.6, 11, c.level - 0.5)); P.around(c.F.at); go(P, 60); const v = P.current(along(c.F, 2))!; expect(v.speed).toBeGreaterThan(0.2); expect(v.dir[0] * c.F.z[0] + v.dir[1] * c.F.z[1] + v.dir[2] * c.F.z[2]).toBeGreaterThan(0.8); expect(P.intake).toBeGreaterThan(0.02); let fast = 0, drop = 0; P.each(o => { fast = Math.max(fast, o.speed); drop = Math.max(drop, o.drop); }); expect(fast).toBeGreaterThan(0.4); expect(drop).toBeGreaterThan(0.05);
  }, 60000);
  it('魚がすめるのは、川とつながった、広くて深い池だけ', () => {
    const c = site(), { D, P, put } = world(), end = along(c.F, 9); put(D.canal(c.F, 0.6, 11, c.level - 0.5)); put(D.carve(frameAt(end, c.F.z), 3, 3, c.level - 1.6)); P.around(end); go(P, 200); expect(P.roomAt(end)).toBeGreaterThan(2); expect(P.roomAt(along(c.F, -7))).toBeLessThan(P.roomAt(end)); P.setBarriers([{ at: along(c.F, -2), along: c.F.x, half: 3, crest: c.level + 2 }]); expect(P.roomAt(along(c.F, 20))).toBe(0); expect(P.mesh(end)!.ix.length).toBeGreaterThan(300); expect(P.mesh(end)!.pos.every(Number.isFinite)).toBe(true); const m = P.nearest(along(c.F, 0, 5), 9)!; expect(m.m).toBeGreaterThan(2); expect(m.m).toBeLessThan(5.5);
  }, 60000);
  it('落ち着くと計算を休む。保存して開き直しても、同じ所に同じだけ水がある', () => {
    const c = site(), { D, E, P, put } = world(); put(D.canal(c.F, 0.6, 11, c.level - 0.5)); P.around(c.F.at); let t = 0; for (; t < 400 && !P.calm; t += 0.1) P.tick(0.1, 1e9); expect(P.calm).toBe(true); expect(t).toBeLessThan(300); const v = P.volume(), rev = P.rev; P.tick(1); expect(P.rev).toBe(rev); const l = P.take(); expect(l.length).toBeGreaterThan(0); expect(P.take().length).toBe(0);
    const Q = new Pools(T, new Edits(E.all()), (f, i, j) => D.base(f, i, j)); Q.load(l); Q.around(c.F.at); expect(Math.abs(Q.volume() - v)).toBeLessThan(v * 0.15 + 0.1); const R = new Pools(T, E, (f, i, j) => D.base(f, i, j)); R.load(l, 1e6); R.around(c.F.at); expect(R.volume()).toBeLessThan(0.01);
  }, 60000);
  it('堰は水をせき止め、水門は開いた分だけ通す（これから作る設備の土台）', () => {
    const c = site(), { D, P, put } = world(); put(D.canal(c.F, 0.6, 11, c.level - 0.5)); P.around(c.F.at); const gate = (open: number) => P.setBarriers([{ at: along(c.F, 0), along: c.F.x, half: 3, crest: c.level + 2, open }]); gate(0); go(P, 90); expect(P.level(along(c.F, -4))).not.toBeNull(); expect(P.level(along(c.F, 6))).toBeNull(); gate(1); go(P, 90); expect(P.level(along(c.F, 6))).not.toBeNull();
  }, 60000);
  it('速さ：広い範囲を変えていても、1歩が短い', () => { const c = site(), { D, P, put } = world(); put(D.canal(c.F, 0.6, 11, c.level - 0.5)); for (const x of [-30, -15, 15, 30]) { const p = D.level(frameAt(along(c.F, 20, x), c.F.z), 7, 7); if (typeof p !== 'string') put(p); } P.around(c.F.at); const t = performance.now(); for (let k = 0; k < 300; k++) P.step(0.07); console.log('step ms', (performance.now() - t) / 300, P.count); expect((performance.now() - t) / 300).toBeLessThan(3); }, 60000);
});
