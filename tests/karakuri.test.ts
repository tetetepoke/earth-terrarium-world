import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it } from 'vitest';
import type { Vec3 } from '@et/sim/cubesphere';
import { ITEMS } from '@et/game/data';
import { Camp, type House } from '../src/adventure/camp';
import { DEFS, H, KINDS, SAMPLES, W, angles, bill, clash, meshes, solve, spotFor, validKara, without, type Kara, type Kind, type Part } from '../src/adventure/karakuri';
import { MACHINES, ableTo, network, runAll } from '../src/adventure/machines';
import { MORE_PARTS, PART_RECIPES, readBuild } from '../src/adventure/parts';
import { karaMesh, millMesh, turn } from '../src/adventure/mill-view';
import { nextFor } from '../src/adventure/planner';
import { comb, unit } from '../src/terrain/vec';
import { toGeo } from '../src/world/geo';
import { WorldStore } from '../src/world/store';
beforeEach(() => { (globalThis as { indexedDB: IDBFactory }).indexedDB = new IDBFactory(); });
const K = (parts: Part[], links: Kara['links'] = [], use?: Kara['use']): Kara => ({ parts, links, ...(use && { use }) }), SRC: Part[] = [['source', 3, 6, 1], ['axle', 3, 6, 0]], at = (k: Kara, w = 1500, rpm = 10) => solve(k, w, rpm);
describe('回転の伝わり方', () => {
  it('かみ合う歯車は逆に回り、速さは歯の数の逆、ねじる力は歯の数に比例する', () => {
    const r = at(K([...SRC, ['gear3', 3, 6, 0], ['gear1', 7, 6, 0], ['axle', 7, 6, 0], ['stone', 7, 6, 1]])); expect(r.moves[2].rpm).toBe(10); expect(r.moves[3].rpm).toBe(-30); expect(r.moves[5].rpm).toBe(-30); expect(r.moves[3].twist / r.moves[2].twist).toBeCloseTo(0.94 / 3, 1); expect(r.moves[3].watts).toBeLessThan(r.moves[2].watts); expect(r.mach).toBe('grind'); expect(r.ok).toBe(true);
    const two = at(K([...SRC, ['gear1', 3, 6, 0], ['gear1', 5, 6, 0], ['gear1', 7, 6, 0]])); expect(two.moves.slice(2).map(m => m.rpm)).toEqual([10, -10, 10]);
  });
  it('歯の間隔が合わない・軸が無い・面がちがうと、伝わらない。わけが出る', () => {
    expect(at(K([...SRC, ['gear3', 3, 6, 0], ['gear1', 8, 6, 0]])).moves[3]).toMatchObject({ rpm: 0, state: 'loose' }); const no = at(K([['source', 3, 6, 1], ['gear3', 3, 6, 0]])); expect(no.moves[1].rpm).toBe(0); expect(no.why).toContain('回転軸'); expect(at(K([...SRC, ['gear3', 3, 6, 0], ['gear1', 7, 6, 1]])).moves[3].rpm).toBe(0); expect(at(K([['gear1', 5, 5, 0]])).why).toContain('水車の軸'); expect(solve(K(SRC), 0, 0).why).toContain('来ていません');
  });
  it('歯車3つを輪にすると、かんで止まる。4つの輪なら回る', () => {
    const three = K([...SRC, ['gear2', 3, 6, 0], ['gear3', 8, 6, 0], ['gear1', 3, 9, 0]]); expect(meshes(three.parts[2], three.parts[3])).toBe(true); const jam = at(K([...SRC, ['gear3', 3, 6, 0], ['gear3', 9, 6, 0], ['gear2', 6, 10, 0]])); expect(jam.why).toContain('かんで'); expect(jam.ok).toBe(false); expect(jam.moves.every(m => m.rpm === 0)).toBe(true); expect(jam.moves[2].state).toBe('jam');
    const four = at(K([['source', 3, 3, 1], ['axle', 3, 3, 0], ['gear2', 3, 3, 0], ['gear2', 7, 3, 0], ['gear2', 7, 7, 0], ['gear2', 3, 7, 0]])); expect(four.moves.slice(2).map(m => m.rpm)).toEqual([10, -10, 10, -10]); expect(four.moves.every(m => m.state === 'turn')).toBe(true);
  });
  it('ベルトは同じ向き、たすきがけは逆。大きさの比で速さが変わる。速さの合わない2つの道をつなぐと止まる', () => {
    const p: Part[] = [...SRC, ['pulley3', 3, 6, 0], ['pulley1', 9, 6, 0]]; expect(at(K(p, [['belt', 2, 3, 0]]), 300).moves[3].rpm).toBe(30); expect(at(K(p, [['belt', 2, 3, 1]]), 300).moves[3].rpm).toBe(-30); expect(at(K([...SRC, ['pulley3', 3, 6, 0], ['pulley1', 9, 6, 0], ['pulley2', 14, 6, 0]], [['belt', 2, 3, 0], ['belt', 3, 4, 0], ['rope', 2, 4, 1]])).why).toContain('止まりました'); expect(at(K([...SRC, ['pulley3', 3, 6, 0], ['gear1', 9, 6, 0]], [['belt', 2, 3, 0]])).links[0]).toBe('bad');
  });
  it('重い仕事では、ロープがすべる。ベルトの方が強い。手前で速く回すと、すべりにくい', () => {
    const p: Part[] = [...SRC, ['pulley1', 3, 6, 0], ['pulley1', 9, 6, 0], ['axle', 9, 6, 0], ['crank', 9, 6, 1], ['piston', 13, 6, 1]], rope = at(K(p, [['rope', 2, 3, 0]])), belt = at(K(p, [['belt', 2, 3, 0]])); expect(rope.links[0]).toBe('slip'); expect(rope.why).toContain('すべって'); expect(rope.ok).toBe(false); expect(belt.links[0]).toBe('ok'); expect(belt.ok).toBe(true);
  });
  it('クランクは、まっすぐならんだ部品だけを動かす。速すぎると仕事にならず、力が弱いと回らない', () => {
    const saw = (y: number, extra: Part[] = []) => at(K([...SRC, ['gear3', 3, 6, 0], ['gear1', 7, 6, 0], ['axle', 7, 6, 0], ['crank', 7, 6, 1], ['saw', 11, y, 1], ...extra])); expect(saw(6).rods.length).toBe(1); expect(saw(6).run!.rpm).toBe(30); expect(saw(6).ok).toBe(true); expect(saw(8).rods.length).toBe(0); expect(saw(8).why).toContain('クランク');
    const fast: Kara = K([...SRC, ['gear3', 3, 6, 0], ['gear1', 7, 6, 0], ['axle', 7, 6, 0], ['gear3', 7, 6, 1], ['gear1', 11, 6, 1], ['axle', 11, 6, 0], ['crank', 11, 6, 0], ['hammer', 11, 10, 0]]); expect(at(fast, 9000).run!.rpm).toBe(90); expect(at(fast, 9000).why).toContain('速すぎ'); expect(at(fast).why).toContain('重くて'); expect(at(fast, 9000).ok).toBe(false); const weak = at(SAMPLES[0].k, 60); expect(weak.why).toContain('重くて'); expect(weak.moves.every(m => m.rpm === 0)).toBe(true);
  });
  it('荷物は、ロープで下につるすと上がる。上がる力は、入れた力より大きくならない', () => { const r = at(SAMPLES[2].k); expect(r.lift).toBeGreaterThan(0); expect(120 * 9.81 * r.lift).toBeLessThan(r.used * 1.15); expect(r.used).toBeLessThanOrEqual(1500); expect(at(K([...SRC, ['pulley1', 3, 6, 0], ['load', 3, 2, 0]], [['rope', 2, 3, 0]])).links[0]).toBe('bad'); });
  it('どう組んでも、出る力は入れた力をこえず、計算は終わる。置き場所はぶつからない', () => {
    let seed = 11; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647; let moved = 0; for (let g = 0; g < 400; g++) { let k: Kara = K([['source', 3, 6, 1]]); for (let i = 0; i < 9; i++) { const kind = KINDS[Math.floor(rnd() * KINDS.length)], p = spotFor(k, kind, Math.floor(rnd() * k.parts.length)); if (p) { expect(clash(k, p)).toBeNull(); k = { ...k, parts: [...k.parts, p] }; } } for (let i = 0; i < 3; i++) { const a = Math.floor(rnd() * k.parts.length), b = Math.floor(rnd() * k.parts.length); if (a !== b) k = { ...k, links: [...k.links, [rnd() < 0.5 ? 'belt' : 'rope', a, b, rnd() < 0.3 ? 1 : 0]] }; } expect(validKara(k)).toBe(true); const w = 100 + rnd() * 2000, r = solve(k, w, 5 + rnd() * 10); expect(r.used).toBeLessThanOrEqual(w + 1); expect(r.why).toBeTruthy(); if (r.run) expect(r.run.watts).toBeLessThanOrEqual(w + 1); for (const m of r.moves) { expect(Number.isFinite(m.rpm + m.twist + m.watts)).toBe(true); expect(m.watts).toBeLessThanOrEqual(w + 1); } expect(angles(k, r, 1).every(Number.isFinite)).toBe(true); if (r.moves.filter(m => m.rpm).length > 2) moved++; const c = without(k, 1); expect(validKara(c)).toBe(true); } expect(moved).toBeGreaterThan(40);
  });
  it('部品を順に足すだけで、つながる所に付く', () => { let k: Kara = K([['source', 3, 6, 1]]); for (const kind of ['axle', 'gear3', 'gear1', 'axle', 'stone'] as Kind[]) k = { ...k, parts: [...k.parts, spotFor(k, kind, k.parts.length - 1)!] }; const r = at(k); expect(k.parts.slice(1).map(p => p[0])).toEqual(['axle', 'gear3', 'gear1', 'axle', 'stone']); expect(r.ok, r.why + JSON.stringify(k.parts)).toBe(true); });
  it('お手本は、ふつうの川で動く。歯車の歯は、重ならずにかみ合う', () => { for (const s of SAMPLES) { const r = at(s.k, 1200, 10); expect(r.ok, s.name + r.why).toBe(true); s.k.parts.forEach((p, i) => expect(clash(s.k, p, i), s.name + p[0]).toBeNull()); for (const t of [0, 0.3, 2]) { const a = angles(s.k, r, t); s.k.parts.forEach((p, i) => s.k.parts.forEach((q, j) => { if (j <= i || !meshes(p, q)) return; const d = Math.atan2(q[2] - p[2], q[1] - p[1]), u = (d - a[i]) * DEFS[p[0]].teeth! / (2 * Math.PI), v = (d + Math.PI - a[j]) * DEFS[q[0]].teeth! / (2 * Math.PI), f = (((u + v - 0.5) % 1) + 1) % 1; expect(Math.min(f, 1 - f)).toBeLessThan(0.001); })); } } });
});
describe('部品と小屋', () => {
  it('新しい部品は、元の材料から作れて、組み立てた物の番号は変わらない', () => { for (const i of MORE_PARTS) { expect(ITEMS[i].atlasId).toMatch(/^T0002[456]$/); expect(PART_RECIPES.some(r => r.out === i)).toBe(true); expect(nextFor(i, 1, {}, { furnace: true, brick: false, wind: false }).do).not.toBe('lack'); } expect(readBuild('mk_3210000006')).toMatchObject({ board: 3, wheel: 2, axle: 1, nail: 6 }); for (const k of KINDS) for (const i of Object.keys(DEFS[k].cost)) expect(ITEMS[i], i).toBeTruthy(); });
  const R = 6371000, D: Vec3 = [1, 0, 0], geo = (x: number) => toGeo(unit(comb([D, 1], [[0, 0, 1], x / R])) as Vec3);
  it('組みこむと部品を使い、替えると差だけ動き、片づけるともどる。閉じても残る', async () => {
    const s = new WorldStore(); await s.open(); const c = new Camp(s), give = bill(SAMPLES[0].k); await s.change(h => { Object.assign(h.items, give, { gear: (give.gear ?? 0) + 1 }); return []; }); await c.op(() => true, (_, __, h) => { h.push({ id: 1, kind: 'waterwheel', ...geo(0), rot: 0, watts: 1500, rpm: 10 } as House, { id: 2, kind: 'mill', ...geo(5), rot: 0, items: {}, tick: c.now() } as House); });
    expect(await c.setKara(2, SAMPLES[0].k)).toBe(true); expect(s.bag.gear).toBe(1); expect(s.bag.stone ?? 0).toBe(0); const o = c.houses[1]; expect(o.mach).toBe('grind'); expect(ableTo(c.houses, o, R)).toBeGreaterThan(0.9); expect(await c.setKara(2, SAMPLES[1].k)).toBe(false); expect(c.houses[1].kara!.parts.length).toBe(SAMPLES[0].k.parts.length);
    o.items = { acorn: 30 }; expect(network(c.houses, R).run.get(2)!.pace).toBeGreaterThan(0.9); expect(runAll(c.houses, c.now() + 3600_000 / 60 * 4, R)).toBe(true); expect(o.items.flour).toBeGreaterThan(3); await c.save(); const t = new WorldStore(); await t.open(); expect(t.camp.houses[1].kara).toEqual(SAMPLES[0].k); const small = without(SAMPLES[0].k, 6); expect(await c.setKara(2, small)).toBe(true); expect(s.bag.gear).toBe(2); expect(ableTo(c.houses, c.houses[1], R)).toBe(0); expect(await c.setMachine(2, 'saw')).toBe(false); await c.tearDown(2); expect(s.bag.gear).toBe((give.gear ?? 0) + 1); expect(s.bag.stone).toBe(give.stone); expect(s.bag.axle).toBeGreaterThanOrEqual(give.axle);
  });
  it('こわれた記録は読まない', () => { for (const b of [null, {}, { parts: [['x', 1, 1, 0]], links: [] }, { parts: [['gear1', 1, 99, 0]], links: [] }, { parts: [['gear1', 1, 1, 0]], links: [['belt', 0, 5, 0]] }, { parts: [['gear1', 1.5, 1, 0]], links: [] }, { parts: [['constructor', 1, 1, 0]], links: [] }]) expect(validKara(b)).toBe(false); expect(validKara(SAMPLES[1].k)).toBe(true); expect(W * H).toBe(192); });
  it('世界の中でも、計算どおりに回る', () => { for (const s of SAMPLES) { const g = karaMesh(s.k); expect(g.children.length).toBeLessThan(40); } const h = { id: 2, kind: 'mill', mach: 'grind', kara: SAMPLES[0].k, items: { acorn: 60 }, ...geo(5), rot: 0 } as House, w = { id: 1, kind: 'waterwheel', ...geo(0), rot: 0, watts: 1500, rpm: 10 } as House, o = millMesh(h), n = network([w, h], R); turn(o, h, n, 1); const a = o.getObjectByName('k2')!.rotation.z, b = o.getObjectByName('k3')!.rotation.z; turn(o, h, n, 1.5); expect((o.getObjectByName('k3')!.rotation.z - b) / (o.getObjectByName('k2')!.rotation.z - a)).toBeCloseTo(-3, 5); expect(MACHINES.grind.rpm).toBe(90); });
});
