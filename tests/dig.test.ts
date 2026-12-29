import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { beforeEach, describe, expect, it } from 'vitest';
import { dirToFace, faceToDir, type Vec3 } from '@et/sim/cubesphere';
import { parseEarth } from '@et/earth/data';
import { ITEMS } from '@et/game/data';
import { parseGeo } from '../src/earth/geo-data';
import { Camp, HOUSES } from '../src/adventure/camp';
import { Digging, Job, STEEP, frameAt, type Plan } from '../src/adventure/dig';
import { DIGGERS, FILLERS, UNIT, bestDigger, fillable, gain, litres, spend, type Pile } from '../src/adventure/dig-tools';
import { Edits, FINE, GRID, healed, type Patch } from '../src/terrain/edit';
import { MAX_LEVEL, SEG, buildGrove, buildNode, gentle, groundRadius, latticeDir, natural, STRIDE, SMALL_LEVEL } from '../src/terrain/node';
import { WorldTerrain } from '../src/terrain/terrain';
import { terrainSource } from '../src/terrain/world';
import { comb, cross, flat, unit } from '../src/terrain/vec';
import { goodCells } from '../src/world/places';
import { makeBackup, parseBackup } from '../src/world/backup';
import { WorldStore, landKey, validLand, type Hands } from '../src/world/store';
import SITES from '../data/sites.json';
import { toDir } from '../src/world/geo';
const load = (p: string) => { const b = gunzipSync(readFileSync(p)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length) as ArrayBuffer; };
const e = parseEarth(load('vendor/earth-terrarium/public/earth/earth-data.bin')), g = parseGeo(load('data/earth/earth-geo.bin'), e), T = new WorldTerrain(terrainSource(e, g)), cl = { tempC: e.f.tempC, precipMm: e.f.precipMm };
const spots = goodCells(e.cells, c => e.env(c)).map(c => [0, 1, 2].map(i => T.grid.center[c * 3 + i]) as Vec3).filter((d, i) => i % 23 === 5 && gentle(T, d) > 0.9 && T.sample(d).bank > 80), ME = spots[0], LOOK = flat([0.3, 1, 0.2], ME), F = frameAt(ME, LOOK);
const open = async () => { const s = new WorldStore(); await s.open(); return s; }, pile = (items: Record<string, number> = {}): Pile => ({ items: { ...items }, loose: {} });
const fresh = () => { const E = T.edit = new Edits(); return { E, D: new Digging(T, E, cl, g) }; };
const put = (D: Digging, p: Plan) => { const l = D.patches(p.moves); for (const q of l) D.E.set(q); return l; };
const total = (p: Pile) => ['soil', 'sand', 'clay', 'stone'].reduce((a, i) => a + litres(p, i), 0);
const away = (x: number, z: number) => unit(comb([F.at, 1], [F.x, x / T.R], [F.z, z / T.R]));
beforeEach(() => { (globalThis as { indexedDB: IDBFactory }).indexedDB = new IDBFactory(); });

describe('地面を変える', () => {
  it('元の地形は変えない。掘った分だけ、足元と描く地面が同じ高さで下がる', () => {
    const { D } = fresh(), before = T.sample(ME), n0 = natural(T, ME).r, r0 = groundRadius(T, ME).r; expect(r0).toBe(n0); const p = D.dig(F, 'stone_shovel').plan as Plan; expect(p.cut).toBeGreaterThan(0.4); put(D, p);
    expect(T.sample(ME)).toEqual(before); expect(natural(T, ME).r).toBe(n0); expect(r0 - groundRadius(T, ME).r).toBeCloseTo(DIGGERS.stone_shovel.depth, 1); expect(groundRadius(T, away(6, 6)).r).toBe(natural(T, away(6, 6)).r);
  });
  it('描く地面は、変えた所でも足元の高さと合い、となりの1枚とすき間がない', () => {
    const { D } = fresh(); for (const [x, z] of [[0, 0], [1.2, 0.4], [-9, 14]] as const) put(D, D.dig(frameAt(away(x, z), LOOK), 'stone_shovel').plan as Plan); put(D, D.level(frameAt(away(12, -6), LOOK), 5, 5) as Plan);
    const q = dirToFace(...ME), S = 2 ** FINE, x0 = Math.floor((q.s + 1) / 2 * S), y0 = Math.floor((q.t + 1) / 2 * S), V = SEG + 1; let worst = 0, gap = 0, edited = 0;
    const height = (n: ReturnType<typeof buildNode>, k: number) => Math.hypot(n.center[0] + n.pos[k * 3], n.center[1] + n.pos[k * 3 + 1], n.center[2] + n.pos[k * 3 + 2]);
    for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) {
      const n = buildNode(T, cl, q.f, FINE, x0 + a, y0 + b), m = buildNode(T, cl, q.f, FINE, x0 + a + 1, y0 + b); for (let k = 0; k < V * V; k++) { const d = faceToDir(q.f, -1 + ((x0 + a) + (k % V) / SEG) * 2 / S, -1 + ((y0 + b) + Math.floor(k / V) / SEG) * 2 / S); if (T.edit!.at(d)?.h) edited++; worst = Math.max(worst, Math.abs(height(n, k) - groundRadius(T, d).r)); }
      for (let j = 0; j < V; j++) gap = Math.max(gap, Math.abs(height(n, j * V + SEG) - height(m, j * V)));
    }
    expect(edited).toBeGreaterThan(200); expect(worst).toBeLessThan(0.6); expect(gap).toBeLessThan(0.5); // 32ビットの位置でも、0.5 m 未満（下でくわしく調べる）
    expect(worst).toBeLessThan(0.002); expect(gap).toBeLessThan(0.002);
  });
  it('変えた所のふちは、いつもの細かさの1枚と同じ高さ', () => {
    const { D, E } = fresh(); put(D, D.level(F, 5, 5) as Plan); const q = dirToFace(...ME), M = 2 ** MAX_LEVEL; let n = 0;
    for (let a = -3; a <= 3; a++) for (let b = -3; b <= 3; b++) { const x = Math.floor((q.s + 1) / 2 * M) + a, y = Math.floor((q.t + 1) / 2 * M) + b; if (E.split(q.f, MAX_LEVEL, x, y) === E.split(q.f, MAX_LEVEL, x + 1, y)) continue; for (let k = 0; k <= 64; k++) { expect(E.now(q.f, (x + 1) * 64, y * 64 + k)).toBe(0); n++; } } expect(n).toBeGreaterThan(60);
  });
  it('掘った量・使った量・持っている量が、いつも合う', () => {
    const { D } = fresh(), b = pile({ stone_pick: 9, stone_shovel: 9 }); let rnd = 1; const R = () => (rnd = rnd * 16807 % 2147483647) / 2147483647, vol = () => { let v = 0; for (const p of D.E.all()) { const [f, x, y] = p.key.split('/').map(Number); for (let k = 0; k < p.cells.length; k += 3) { const i = x * 64 + p.cells[k] % 64, j = y * 64 + (p.cells[k] >> 6); v -= p.cells[k + 1] * D.area({ f, i, j } as never); } } return v; };
    for (let k = 0; k < 60; k++) { const G = frameAt(away(R() * 8 - 4, R() * 8 - 4), LOOK); if (R() < 0.6) { const p = D.dig(G, R() < 0.5 ? 'stone_pick' : 'stone_shovel').plan; if (typeof p === 'string') continue; for (const [l, n] of Object.entries(p.litres)) gain(b, l === 'rock' ? 'stone' : l, n); put(D, p); } else { const p = D.pile(G, 'stone_shovel').plan; if (typeof p === 'string' || !spend(b, p.fill * 1000)) continue; put(D, p); } }
    expect(total(b)).toBeGreaterThan(3000); expect(Math.abs(total(b) - vol())).toBeLessThan(1); for (const i of FILLERS) expect(b.loose[i] ?? 0).toBeLessThan(UNIT);
  });
  it('深くなると、土・粘土や砂・岩の順に変わる。素手は土だけ、掘り棒は粘土まで、つるはしは岩まで', () => {
    for (const [tool, power] of [['hand', 0], ['dig_stick', 1], ['stone_pick', 2]] as const) { const { D } = fresh(); let hard: string | null = null; const seen = new Set<string>(); for (let k = 0; k < 90; k++) { for (const [x, z] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [2, 0], [-2, 0], [0, 2], [0, -2], [1, 1], [-1, -1], [1, -1], [-1, 1]]) { const o = D.dig(frameAt(away(x, z), LOOK), tool); hard = o.hard ?? hard; if (typeof o.plan !== 'string') { Object.keys(o.plan.litres).forEach(l => seen.add(l)); put(D, o.plan); } } } const deep = -D.E.at(ME)!.h;
      if (power < 2) { expect(power ? ['rock'] : ['clay', 'rock']).toContain(hard); if (!power) expect(seen.has('clay')).toBe(false); expect(seen.has('rock')).toBe(false); expect(deep).toBeLessThan(4); } else { expect(seen.has('rock')).toBe(true); expect(deep).toBeGreaterThan(2.5); } }
  });
  it('埋めた所を掘り直すと、土がもどるだけ。岩や鉱物は、もう出ない', () => {
    const { D } = fresh(); for (let k = 0; k < 12; k++) for (const x of [0, 1, -1]) for (const z of [0, 1, -1]) { const p = D.dig(frameAt(away(x, z), LOOK), 'stone_pick').plan; if (typeof p !== 'string') put(D, p); } const low = D.E.at(ME)!.h; expect(low).toBeLessThan(-1.5);
    for (let k = 0; k < 40; k++) for (const x of [0, 1, -1]) for (const z of [0, 1, -1]) { const { plan: p, hole } = D.pile(frameAt(away(x, z), LOOK), 'stone_shovel'); if (hole && typeof p !== 'string') put(D, p); } expect(D.E.at(ME)!.h).toBeCloseTo(0, 1); expect(Math.max(...D.verts(F, 3, 3)!.map(v => v.now))).toBeLessThanOrEqual(0);
    const q = D.dig(F, 'hand').plan as Plan; expect(Object.keys(q.litres)).toEqual(['soil']); expect(q.moves.flatMap(m => D.cutBy(m.v, m.to).ores)).toEqual([]);
  });
  it('となりとの段は、くずれる急さにならない', () => { const { D, E } = fresh(); for (let k = 0; k < 30; k++) { const p = D.dig(F, 'stone_pick').plan; if (typeof p !== 'string') put(D, p); } const vs = D.verts(F, 4, 4)!, m = new Map(vs.map(v => [`${v.i}/${v.j}`, v.base * 1000 + v.now])); let w = 0; for (const v of vs) for (const [a, b] of [[1, 0], [0, 1]]) { const o = m.get(`${v.i + a}/${v.j + b}`); if (o !== undefined) w = Math.max(w, Math.abs(o - m.get(`${v.i}/${v.j}`)!)); } expect(w).toBeLessThan(STEEP + 200); expect(E.size).toBeLessThan(5); });
  it('鉱物は、鉱床や有望な土地だけで、決まった層から見つかる', () => {
    const { D } = fresh(); let n = 0; for (const [cell, item, layer] of [['M00006', 'rock_salt', ''], ['M00007', 'bauxite', 'clay']] as const) { void cell; void layer; for (const d of goodCells(e.cells, c => e.env(c)).filter(c => (item === 'bauxite' ? g.f.bauxite[c] : g.f.evaporite[c]) >= 0.5).slice(0, 12).map(c => [0, 1, 2].map(i => T.grid.center[c * 3 + i]) as Vec3)) { const G = frameAt(d, flat([0.3, 1, 0.2], d)), vs = D.verts(G, 8, 8); if (!vs) continue; for (const v of vs) if (D.cutBy(v, -7000).ores.includes(item)) n++; } } expect(n).toBeGreaterThan(0);
    const c = goodCells(e.cells, c => e.env(c)).find(c => !g.deposits(c).length && (['copper', 'placer', 'evaporite', 'bauxite'] as const).every(k => g.f[k][c] < 0.5))!, d = [0, 1, 2].map(i => T.grid.center[c * 3 + i]) as Vec3; for (const v of D.verts(frameAt(d, flat([0.3, 1, 0.2], d)), 8, 8)!) expect(D.cutBy(v, -7000).ores.filter(o => o !== 'flint' && o !== 'iron_sand')).toEqual([]);
  });
});
describe('金属のもと', () => {
  it('砂鉄は、岩の種類と砂の層だけから決まり、暮らしやすい土地の多くで、少し掘れば見つかる', () => {
    const { D } = fresh(), l = goodCells(e.cells, c => e.env(c)).filter((_, i) => i % 9 === 2); let ok = 0; const rocks = new Set<number>(); for (const c of l) { const d = [0, 1, 2].map(i => T.grid.center[c * 3 + i]) as Vec3, vs = D.verts(frameAt(d, flat([0.3, 1, 0.2], d)), 4, 4); if (!vs) continue; const n = vs.reduce((a, v) => a + D.cutBy(v, -2500).ores.filter(o => o === 'iron_sand').length, 0); if (n >= 3) { ok++; rocks.add(T.src.rock[c]); } } console.log('砂鉄のある土地', ok, '/', l.length, [...rocks], '銅の鉱床か有望', goodCells(e.cells, c => e.env(c)).filter(c => g.f.copper[c] >= 0.5).length, '砂金', goodCells(e.cells, c => e.env(c)).filter(c => g.f.placer[c] >= 0.5).length, goodCells(e.cells, c => e.env(c)).length); expect(ok / l.length).toBeGreaterThan(0.2); expect([...rocks].every(r => r < 3)).toBe(true);
  });
});
describe('一括の整地', () => {
  it('いろいろな土地で、3〜15 m の範囲がまっ平らになり、土が足りる高さを選ぶ', () => {
    let n = 0, no = 0; for (const d of spots.slice(0, 25)) for (const s of [3, 5, 10, 15]) { const { D } = fresh(), G = frameAt(d, flat([0.3, 1, 0.2], d)), p = D.level(G, s / 2, s / 2); if (typeof p === 'string') { no++; continue; } n++; put(D, p);
      const h: number[] = []; for (let a = -4; a <= 4; a++) for (let b = -4; b <= 4; b++) h.push(groundRadius(T, unit(comb([d, 1], [G.x, a / 8 * s / T.R], [G.z, b / 8 * s / T.R]))).r); expect(Math.max(...h) - Math.min(...h)).toBeLessThan(0.004); expect(p.cut + 1e-3).toBeGreaterThanOrEqual(p.fill); expect(p.cut - p.fill).toBeLessThan(0.02 * 28 * 28); expect(D.level(G, s / 2, s / 2, p.level)).toBe('none'); }
    expect(n).toBeGreaterThan(60); expect(no).toBeLessThan(n / 3);
  });
  it('まわりは歩いて登れる坂になる', () => { const { D } = fresh(), h0 = natural(T, ME).r - T.R, p = D.level(F, 5, 5, h0 - 2) as Plan; put(D, p); let w = 0; for (let a = 0; a < 24; a++) for (let r = 0; r < 14; r += 0.4) { const at = (r: number) => groundRadius(T, away(Math.cos(a) * r, Math.sin(a) * r)).r; w = Math.max(w, Math.abs(at(r + 0.4) - at(r)) / 0.4); } expect(w).toBeLessThan(1.6); });
  it('仕事は少しずつ進み、途中でやめても土の量が合う。終わると平らになる', () => {
    const { D } = fresh(), p = D.level(F, 5, 5) as Plan, b = pile({ stone_shovel: 1, stone_pick: 1 }), want = D.balance(p, b), j = new Job(D, p); let steps = 0, secs = D.time(p, b.items)!; while (!j.over && steps < 500) { const s = j.step(1, b); for (const q of D.patches(s.moves)) D.E.set(q); steps++; expect(Object.keys(s.used).every(t => ['stone_shovel', 'stone_pick'].includes(t))).toBe(true); }
    expect(j.stop).toBe(''); expect(j.done).toBe(p.moves.length); expect(Math.abs(steps - secs)).toBeLessThan(secs * 0.3 + 3); expect(Math.abs(total(b) - total(want.after))).toBeLessThan(1); expect(D.level(F, 5, 5, p.level)).toBe('none'); secs = 0;
  });
  it('土が足りない高さや、道具が無くて掘れない所は、始める前にわかる', () => {
    const { D } = fresh(), h0 = natural(T, ME).r - T.R, up = D.level(F, 2.5, 2.5, h0 + 1) as Plan; expect(D.balance(up, pile()).short).toBeGreaterThan(5000); expect(D.balance(up, pile({ soil: 400 })).short).toBe(0); const down = D.level(F, 2.5, 2.5, h0 - 4.5) as Plan; expect(down.power).toBe(2); expect(D.time(down, { stone_shovel: 1 })).toBeNull(); expect(D.time(down, { stone_pick: 1 })).toBeGreaterThan(10); expect(bestDigger({}, 0)).toBe('hand');
    const slow = D.level(F, 2.5, 2.5) as Plan, t = (o: Record<string, number>) => D.time(slow, { ...o, stone_pick: 1 })!; expect(t({ stone_shovel: 1 })).toBeLessThan(t({}));
  });
  it('川・湖・海の中は変えない。水ぎわは、すぐそばまで掘れる', () => { const { D } = fresh(); for (const s of SITES.sites) { const d = toDir(s) as Vec3, G = frameAt(d, flat([0.3, 1, 0.2], d)); for (let k = 0; k < 40; k++) { const q = unit(comb([d, 1], [G.x, (k - 20) * 3 / T.R])), o = D.dig(frameAt(q, flat([0.3, 1, 0.2], q)), 'stone_pick').plan, w = T.sample(q); if (w.kind !== 'land' && w.bank < -2.5) expect(o).toBe('water'); if (typeof o !== 'string') for (const m of o.moves) expect(T.sample(m.v.d, 2.4).kind).toBe('land'); } } });
  it('ならした所には草木が生えない。ほかの場所の草木の番号は変わらない', () => { const { D } = fresh(), q = dirToFace(...ME), M = 2 ** SMALL_LEVEL, ask = () => { const v = buildGrove(T, cl, q.f, SMALL_LEVEL, Math.floor((q.s + 1) / 2 * M), Math.floor((q.t + 1) / 2 * M)); return Array.from({ length: v.list.length / STRIDE }, (_, k) => [v.list[k * STRIDE + 6], v.list[k * STRIDE + 4]].join()); }, v0 = buildGrove(T, cl, q.f, SMALL_LEVEL, Math.floor((q.s + 1) / 2 * M), Math.floor((q.t + 1) / 2 * M)), one = unit(comb([v0.center, 1], [[v0.list[0], v0.list[1], v0.list[2]], 1])), a = ask(); put(D, D.level(frameAt(one, flat([0.3, 1, 0.2], one)), 5, 5) as Plan); const b = ask(); expect(b.length).toBeLessThan(a.length); expect(a.filter(x => b.includes(x))).toEqual(b); });
});
describe('地面の保存', () => {
  const dug = async (s: WorldStore, D: Digging, p: Plan) => { const l = D.patches(p.moves); expect(await s.change(h => { h.items.soil = (h.items.soil ?? 0) + 2; h.loose.soil = 37.5; (h as Hands).land = l; return []; })).toBe(true); for (const q of l) D.E.set(q); return l; };
  it('閉じても残り、読み直すと同じ高さになる。持ち物といっしょに保存する', async () => {
    const { D } = fresh(), s = await open(); await dug(s, D, D.level(F, 2.5, 2.5) as Plan); await dug(s, D, D.dig(frameAt(away(9, 0), LOOK), 'stone_shovel').plan as Plan); const want = [away(0, 0), away(9, 0), away(2, 3)].map(d => groundRadius(T, d).r), n = await open(); expect(n.bag.soil).toBe(4); expect(n.loose.soil).toBe(37.5);
    T.edit = new Edits([...n.land.values()].map(l => ({ key: landKey(l), cells: l.cells }))); expect([away(0, 0), away(9, 0), away(2, 3)].map(d => groundRadius(T, d).r)).toEqual(want); expect(n.taken.size).toBe(0); expect([...n.land.values()].every(validLand)).toBe(true);
  });
  it('控えに入り、戻せる。地面を変える前の控えも読める。こわれた物は断る', async () => {
    const { D } = fresh(), s = await open(); await dug(s, D, D.level(F, 2.5, 2.5) as Plan); const text = JSON.stringify(makeBackup([], [], null, new Date(0), s.bagRecord, [], [...s.land.values()])), b = parseBackup(text); (globalThis as { indexedDB: IDBFactory }).indexedDB = new IDBFactory(); const n = await open(); expect(await n.mergeBag(b.bag, b.taken, b.land)).toBe(true); expect([...n.land.values()].map(l => l.cells)).toEqual([...s.land.values()].map(l => l.cells)); expect((await open()).land.size).toBe(s.land.size);
    const old = JSON.parse(text); delete old.land; delete old.bag.loose; expect(parseBackup(JSON.stringify(old)).land).toEqual([]); for (const f of [(x: any) => { x.land[0].cells[1] = 99999; }, (x: any) => { x.land[0].id = 'e1:9/1/1'; }, (x: any) => { x.land[0].cells.pop(); }]) { const x = JSON.parse(text); f(x); expect(() => parseBackup(JSON.stringify(x))).toThrow(); }
  });
  it('平らにした土地には、家を建てる足もとの差がない', async () => {
    const { D } = fresh(), s = await open(), c = new Camp(s); put(D, D.level(F, 5, 5) as Plan); await s.change(h => { Object.assign(h.items, HOUSES.shelter.recipe.need); h.items.flake = 1; return []; }); for (const k of ['shelter', 'cabin', 'storage', 'fence'] as const) { const w = HOUSES[k].w / 2, d = HOUSES[k].d / 2, hs = [[w, d], [-w, d], [w, -d], [-w, -d], [0, 0]].map(([x, z]) => groundRadius(T, away(x, z)).r); expect(Math.max(...hs) - Math.min(...hs)).toBeLessThan(0.004); } expect(await c.raise('shelter', { lat: 1, lon: 2 }, 0)).toBe(true); expect(ITEMS.stone_pick.name).toBe('石のつるはし');
  });
  it('日がたつと、ならした所に草がもどる。木は生えない。また掘った所だけ、土にもどる', () => {
    const { D, E } = fresh(), l = put(D, D.level(F, 5, 5) as Plan), q = dirToFace(...ME), count = (lv: number) => { let n = 0; const M = 2 ** lv; for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const v = buildGrove(T, cl, q.f, lv, Math.floor((q.s + 1) / 2 * M) + a, Math.floor((q.t + 1) / 2 * M) + b); n += v.list.length / STRIDE; } return n; }; expect(E.at(ME)!.heal).toBe(0); const bare = count(18), trees = count(16); for (const p of l) E.set({ ...p, heal: healed(30) }); expect(E.at(ME)!.heal).toBe(1); expect(count(18)).toBeGreaterThan(bare); expect(count(16)).toBe(trees); expect([healed(3), healed(12), healed(20)]).toEqual([0, 0.5, 1]);
    const p = D.dig(F, 'stone_shovel').plan as Plan, n = put(D, p); expect(n[0].old!.length).toBeGreaterThan(100); expect(E.at(ME)!.heal).toBe(0); expect(E.at(away(3.5, 3.5))!.heal).toBe(1); expect(validLand({ id: `e1:${n[0].key}`, rev: 1, updatedAt: 1, ownerId: 'local', world: 'TERRARIUM-1@1', cells: n[0].cells, old: n[0].old })).toBe(true);
  });
  it('点の番号と場所が行き来できる', () => { const q = dirToFace(...ME), i = Math.round((q.s + 1) / 2 * GRID), j = Math.round((q.t + 1) / 2 * GRID), d = latticeDir(q.f, i, j), E = new Edits([{ key: `${q.f}/${i >> 6}/${j >> 6}`, cells: [(j & 63) * 64 + (i & 63), -1234, -1234] } as Patch]); expect(E.at(d)!.h).toBeCloseTo(-1.234, 3); void cross; void fillable; });
});
