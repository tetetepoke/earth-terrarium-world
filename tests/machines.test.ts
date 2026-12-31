import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { beforeEach, describe, expect, it } from 'vitest';
import type { Vec3 } from '@et/sim/cubesphere';
import { parseEarth } from '@et/earth/data';
import { ITEMS } from '@et/game/data';
import { parseGeo } from '../src/earth/geo-data';
import { Camp, type House } from '../src/adventure/camp';
import { measure, siteFor } from '../src/adventure/mill-site';
import { Sites } from '../src/adventure/scout';
import { millMesh, postMesh, turn, wheelMesh } from '../src/adventure/mill-view';
import { broken, GRIST, LINK, MACHINES, blownBy, gristFor, network, powerOf, pumpedAt, ready, runAll, runOf, type Mach } from '../src/adventure/machines';
import { fire } from '../src/adventure/smelt';
import { terrainOf } from '../src/terrain/world';
import { comb, unit, cross } from '../src/terrain/vec';
import { goodCells } from '../src/world/places';
import { toGeo } from '../src/world/geo';
import { WorldStore, validBag } from '../src/world/store';
const load = (p: string) => { const b = gunzipSync(readFileSync(p)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length) as ArrayBuffer; };
const R = 6371000, D: Vec3 = [1, 0, 0], at = (x: number) => toGeo(unit(comb([D, 1], [[0, 0, 1], x / R])) as Vec3), H = (id: number, kind: House['kind'], x: number, o: Partial<House> = {}): House => ({ id, kind, ...at(x), rot: 0, ...o });
const wheel = (x = 0, watts = 1500, rpm = 10): House => H(1, 'waterwheel', x, { watts, rpm }), HOUR = 3600_000 / 60; // 遊びの1時間＝実時間の1分
beforeEach(() => { (globalThis as { indexedDB: IDBFactory }).indexedDB = new IDBFactory(); });

describe('水車の動力', () => {
  it('流れ・水の量・落差が大きいほど、力が出る。式に合う', () => {
    const p = (speed: number, depth: number, head: number) => powerOf({ speed, depth, head }); expect(p(1, 0.4, 0).watts).toBe(50); /* ½×1000×0.4×1³×0.25 */ expect(p(2, 0.4, 0).watts).toBe(400); /* 速さの3乗 */ expect(p(1, 0.2, 0).watts).toBe(25); const f = p(1, 0.4, 2); expect(f.watts).toBe(Math.round(1000 * 9.81 * 0.4 * 2 * 0.65)); expect([p(1, 0.4, 0).kind, p(1, 0.4, 0.3).kind, p(1, 0.4, 1).kind, f.kind]).toEqual(['stream', 'under', 'breast', 'over']);
    let old = 0; for (let h = 0; h <= 2.4; h += 0.05) { const w = p(0.6, 0.4, h).watts; expect(w).toBeGreaterThanOrEqual(old); old = w; } expect(p(1, 0.4, 9).watts).toBe(p(1, 0.4, 2.4).watts); expect(p(0, 0, 0)).toMatchObject({ watts: 0, rpm: 0 }); expect(f.rpm).toBeGreaterThan(6); expect(f.rpm).toBeLessThan(15);
    for (const x of [f, p(3, 0.5, 0)]) expect(x.watts).toBeLessThan(1000 * 9.81 * x.q * 2.4 + 0.5 * 1000 * x.q * 9); // 水が持つ力をこえない
  });
  it('歯車で速くすると、ねじる力は弱くなる。速さと力の両方が要る', () => {
    const g = MACHINES.grind; expect(runOf(g, 900, 10).pace).toBeLessThan(0.15); expect(runOf(g, 900, 90).pace).toBe(1); expect(runOf(g, 60, 90).pace).toBe(0); expect(runOf(g, 60, 90).why).toContain('回す力'); expect(runOf(g, 900, 5).why).toContain('遅すぎ'); expect(runOf(g, 0, 0).why).toContain('来ていません'); expect(runOf(g, 400, 90).pace).toBe(0.5);
  });
  it('軸は7 m までつながり、中継の軸でのびる。伝えるほど少し弱くなる', () => {
    const m = (id: number, x: number, o = {}) => H(id, 'mill', x, { mach: 'blow', ...o }), a = [wheel(), m(2, 6)], n = network(a, R); expect(n.from.get(2)).toBe(1); expect(network([wheel(), m(2, LINK + 2)], R).from.size).toBe(0); const far = network([wheel(), H(3, 'shaft', 6), m(2, 12)], R); expect(far.from.get(3)).toBe(1); expect(far.from.get(2)).toBe(3); expect(far.run.get(2)!.watts).toBeLessThanOrEqual(n.run.get(2)!.watts);
    const w = (o: object) => network([wheel(0, 400, 10), m(2, 5, o)], R).run.get(2)!; expect(w({ cogs: 1 }).watts).toBe(Math.round(400 * 0.97 * 0.9)); expect(w({ fine: 1 }).watts).toBeGreaterThan(w({ cogs: 1 }).watts); expect(w({ fine: 2 }).rpm).toBe(90); expect(network([m(2, 0)], R).run.size).toBe(0);
  });
  it('1つの水車の力を、動いている機械で分ける。合計は水車の力をこえない。止まっている機械は使わない', () => {
    const l = [wheel(0, 1000, 60), H(2, 'mill', 4, { mach: 'blow' }), H(3, 'mill', -4, { mach: 'saw', items: { log: 3 } }), H(4, 'mill', 5, { mach: 'grind', items: {} })], n = network(l, R); expect(n.run.get(2)!.watts + n.run.get(3)!.watts).toBeLessThanOrEqual(1000); expect(n.run.get(4)!.pace).toBe(0); expect(ready(l[3])).toBe(false); l[2].items = {}; expect(network(l, R).run.get(2)!.watts).toBeGreaterThanOrEqual(n.run.get(2)!.watts);
  });
});
describe('機械の仕事', () => {
  it('材料が減って物ができる。粉のエネルギーは増えない。時間を分けて進めても、まとめても同じ', () => {
    const mk = () => [wheel(0, 2000, 10), H(2, 'mill', 5, { mach: 'grind', cogs: 2, tick: 0, items: { acorn: 60 } })], a = mk(), b = mk(); expect(runAll(a, HOUR, R)).toBe(true); for (let k = 1; k <= 30; k++) runAll(b, HOUR * k / 30, R); expect(a[1].items).toEqual(b[1].items); const f = a[1].items!.flour; expect(f).toBeGreaterThan(5); expect(f).toBeLessThanOrEqual(30); expect(60 - (a[1].items!.acorn ?? 0)).toBe(f * gristFor('acorn'));
    for (const g of GRIST) expect(ITEMS[g].food!.kcal * gristFor(g), g).toBeGreaterThanOrEqual(ITEMS.flour.food!.kcal - 1e-6); expect(ITEMS.flatbread.food!.kcal).toBeGreaterThan(600); runAll(a, HOUR * 600, R); expect(a[1].items!.acorn ?? 0).toBeLessThan(gristFor('acorn')); const done = { ...a[1].items }; runAll(a, HOUR * 700, R); expect(a[1].items).toEqual(done);
  });
  it('製材・ポンプ・鍛造。水が止まれば動かない。時計が戻っても増えない', () => {
    const go = (mach: Mach, items: Record<string, number>, w = wheel(0, 4000, 10), cogs = 1) => { const l = [w, H(2, 'mill', 5, { mach, cogs, tick: 0, items })]; runAll(l, HOUR * 24, R); return l[1].items; }; expect(go('saw', { log: 4 }, undefined, 2)).toEqual({ board: 20 }); expect(go('pump', { bark_container: 5 })).toEqual({ water_bark: 5 }); expect(go('forge', { iron_bloom: 8, charcoal: 1 })).toEqual({ iron_bar: 7 }); expect(go('forge', { iron_bloom: 8 })).toEqual({ iron_bloom: 8 }); expect(go('saw', { log: 4 }, wheel(0, 0, 0))).toEqual({ log: 4 }); const l = [wheel(), H(2, 'mill', 5, { mach: 'saw', cogs: 2, tick: HOUR * 50, items: { log: 4 } })]; runAll(l, HOUR, R); expect(l[1].items).toEqual({ log: 4 }); expect(l[1].tick).toBe(HOUR);
  });
  it('送風機は近くの炉の火を熱くし、ポンプは畑へ水を送る', async () => {
    const l = [wheel(), H(2, 'mill', 5, { mach: 'blow' }), H(3, 'furnace', 9), H(4, 'furnace', 30), H(5, 'mill', -5, { mach: 'pump' })]; expect(blownBy(l, l[2], R)).toBe(true); expect(blownBy(l, l[3], R)).toBe(false); expect(pumpedAt(l, at(-20), R)).toBe(true); expect(pumpedAt(l, at(40), R)).toBe(false); l[0].watts = 0; expect(blownBy(l, l[2], R)).toBe(false); expect(pumpedAt(l, at(-20), R)).toBe(false);
    const s = new WorldStore(); await s.open(); const c = new Camp(s, () => 0.5); await c.op(h => { Object.assign(h.items, { iron_ore: 4, charcoal: 9 }); return true; }, (_, __, h) => { h.push(H(3, 'furnace', 0, { stage: 1 })); }); const set = { fuel: 'charcoal', n: 4, air: 4 as const, vent: 'shut' as const, pot: false }; expect(await fire(c, 3, { iron_ore: 4, charcoal: 4 }, set, [])).toBeNull(); expect((await fire(c, 3, { iron_ore: 4, charcoal: 4 }, set, [], true))!.key).toBe('cast');
  });
  it('機械と歯車の入れ替えで、材料が増えも減りもしない。保存できて、開き直しても残る', async () => {
    const s = new WorldStore(); await s.open(); const c = new Camp(s, () => 0.5), all = { board: 20, nail: 30, axle: 4, fitting: 9, log_short: 4, hammer: 1, stone: 20, iron_bar: 9, gear: 4, metal_gear: 2, log: 9, acorn: 70 }; await s.change(h => { Object.assign(h.items, all); return []; }); expect(await c.raise('waterwheel', at(0), 0, { watts: 900, rpm: 9, head: 1.2, flow: 0.8 })).toBe(true); expect(await c.raise('mill', at(5), 0)).toBe(true); const bag = { ...s.bag }, id = c.houses[1].id;
    expect(await c.setMachine(id, 'grind')).toBe(true); expect(await c.setMachine(id, 'blow')).toBe(false); expect(await c.setCogs(id, 'gear', 1)).toBe(true); expect(await c.setCogs(id, 'metal_gear', 1)).toBe(true); expect(await c.setCogs(id, 'gear', 1)).toBe(true); expect(await c.setCogs(id, 'gear', 1)).toBe(false); expect(await c.hopper(id, 'acorn', 99)).toBe(60); expect(await c.hopper(id, 'stone', 1)).toBe(0); expect(validBag(s.bagRecord)).toBe(true);
    const t = new WorldStore(); await t.open(); expect(t.camp.houses[1]).toMatchObject({ mach: 'grind', cogs: 2, fine: 1, items: { acorn: 60 } }); expect(await c.hopper(id, 'acorn', -99)).toBe(60); expect(await c.setMachine(id, 'saw')).toBe(true); expect(await c.tearDown(id)).toBe(true); expect(s.bag).toEqual({ ...bag, board: bag.board + 3, nail: bag.nail + 4, log_short: bag.log_short + 1 });
  });
});
describe('機械のいたみ', () => {
  it('動いた分だけいたみ、いたみきると止まる。止まっている間は、いたまない', () => {
    const l = [{ ...H(1, 'waterwheel', 0), watts: 3000, rpm: 12 }, { ...H(2, 'mill', 3), mach: 'saw', cogs: 2, items: { log: 9999 }, tick: 0 }] as House[]; runAll(l, 1440 * 1000, R); const w = l[1].worn!; expect(w).toBeGreaterThan(0.01); expect(w).toBeLessThan(0.1); runAll(l, 60 * 1440 * 1000, R); for (let d = 60; d < 200 && !broken(l[1]); d += 20) runAll(l, d * 1440 * 1000, R); expect(broken(l[1])).toBe(true); const n = l[1].items!.board; runAll(l, 400 * 1440 * 1000, R); expect(l[1].items!.board).toBe(n); expect(network(l, R).run.get(2)!.why).toContain('故障'); const idle = [{ ...H(1, 'waterwheel', 0), watts: 3000, rpm: 12 }, { ...H(2, 'mill', 3), mach: 'saw', cogs: 2, items: {}, tick: 0 }] as House[]; runAll(idle, 1440 * 1000, R); expect(idle[1].worn ?? 0).toBe(0);
  });
});
describe('本物の川に建てる', () => {
  it('川や沢の近くなら置ける所が見つかり、滝の方が力が出る。乾いた所には置けない', () => {
    const e = parseEarth(load('vendor/earth-terrarium/public/earth/earth-data.bin')), { T } = terrainOf(e, parseGeo(load('data/earth/earth-geo.bin'), e)); let n = 0, falls = 0, runs = 0; const best: number[] = [], flat: number[] = [];
    for (const c of goodCells(e.cells, c => e.env(c)).filter((_, i) => i % 11 === 3)) { const d = [0, 1, 2].map(i => T.grid.center[c * 3 + i]) as Vec3, l = T.streams!.within(d, 500).pieces; for (const p of l.slice(0, 40)) { const mid = unit(comb([p.a, 0.5], [p.b, 0.5])), m = measure(T, mid); if (!m) continue; n++; expect(m.watts).toBeGreaterThanOrEqual(0); expect(Number.isFinite(m.rpm)).toBe(true); if (p.fall) { falls++; best.push(m.watts); } else { runs++; flat.push(m.watts); } } if (n > 160) break; }
    const med = (l: number[]) => l.sort((a, b) => a - b)[l.length >> 1]; console.log('流れ', runs, med(flat), Math.max(...flat), '滝', falls, med(best), Math.max(...best)); expect(runs).toBeGreaterThan(20); expect(falls).toBeGreaterThan(3); expect(med(best)).toBeGreaterThan(med(flat) * 3);
    const dry = goodCells(e.cells, c => e.env(c)).map(c => [0, 1, 2].map(i => T.grid.center[c * 3 + i]) as Vec3).find(d => T.sample(d).bank > 200 && !T.streams!.within(d, 60).pieces.length)!, q = unit(cross([0.3, 1, 0.2], dry)); expect(siteFor(T, dry, q)).toBeNull(); expect(measure(T, dry)).toBeNull();
  }, 60000);
  it('形がこわれず、回る', () => { const l = [wheel(), ...(Object.keys(MACHINES) as Mach[]).map((mach, k) => H(k + 2, 'mill', 3 + k, { mach, cogs: k % 4, items: { log: 3, acorn: 50, iron_bloom: 8, charcoal: 3 } }))], n = network(l, R); for (const h of l) { const o = h.kind === 'mill' ? millMesh(h) : wheelMesh(); turn(o, h, n, 1); expect(o.children.length).toBeGreaterThan(3); } expect(postMesh().children.length).toBeGreaterThan(2); const w = wheelMesh(); turn(w, l[0], n, 1); expect(w.getObjectByName('spin')!.rotation.x).not.toBe(0); });
  it('仲間が水車を建てる所を探す。いちばん力の出る水辺と、軸のとどく小屋の所が決まる。重い計算は分けて進む', () => {
    const e = parseEarth(load('vendor/earth-terrarium/public/earth/earth-data.bin')), { T } = terrainOf(e, parseGeo(load('data/earth/earth-geo.bin'), e)), cs = goodCells(e.cells, c => e.env(c)).filter((_, i) => i % 11 === 3).map(c => [0, 1, 2].map(i => T.grid.center[c * 3 + i]) as Vec3); let hit = 0; const slow: number[] = [];
    for (const d0 of cs) { const p = T.streams!.within(d0, 500).pieces.find(q => q.fall); if (!p) continue; const c = unit(comb([p.a, 1], [unit(cross(p.a, [0.2, 1, 0.1])), 30 / T.R])), houses: House[] = [], G = T.sample.bind(T), S = new Sites({ T, houses: () => houses, center: () => c, problem: (_, d) => G(d).water !== null ? '水' : null, rot: () => 0, now: () => 0, land: () => 0 }); S.wheel(); let n = 1, w = undefined as ReturnType<Sites['wheel']>; while (w === undefined && n++ < 3000) { const t = performance.now(); w = S.wheel(); slow.push(performance.now() - t); }
      if (!w) continue; hit++; const at = unit([Math.cos(w.lat * Math.PI / 180), 0, 0] as Vec3); void at; expect(w.watts).toBeGreaterThanOrEqual(80); expect(S.wheel()).toBe(w); houses.push({ id: 1, kind: 'waterwheel', lat: w.lat, lon: w.lon, rot: w.rot, watts: w.watts, rpm: w.rpm }); const m = S.mill('grind'); if (m) { expect(m.kind).toBe('mill'); houses.push({ id: 2, kind: 'mill', lat: m.lat, lon: m.lon, rot: 0 }); expect(network(houses, T.R).from.get(2)).toBe(1); expect(S.cogs(houses[1], 'grind')).toBe(m.cogs); } if (hit >= 4) break; }
    slow.sort((a, b) => a - b); console.log('探す1回', slow.length, slow[slow.length >> 1].toFixed(1), slow[Math.floor(slow.length * 0.98)].toFixed(1)); expect(hit).toBeGreaterThan(1);
  }, 120000);
});
