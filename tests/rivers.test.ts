import { readFileSync } from 'node:fs'; import { gunzipSync } from 'node:zlib';
import 'fake-indexeddb/auto'; import { describe, expect, it } from 'vitest'; import { parseEarth } from '@et/earth/data'; import { parseGeo } from '../src/earth/geo-data'; import { terrainSource } from '../src/terrain/world'; import { WorldTerrain } from '../src/terrain/terrain'; import { toDir } from '../src/world/geo'; import { comb, unit } from '../src/terrain/vec';
const load = (p: string) => { const b = gunzipSync(readFileSync(p)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length) as ArrayBuffer; };
const e = parseEarth(load('vendor/earth-terrarium/public/earth/earth-data.bin')), g = parseGeo(load('data/earth/earth-geo.bin'), e), T = new WorldTerrain({ ...terrainSource(e, g), rain: e.f.precipMm, temp: e.f.tempC });
import { Edits } from '../src/terrain/edit';
import { groundRadius } from '../src/terrain/node';
import { Pools } from '../src/terrain/pools';
import { Rivers, lifted } from '../src/terrain/rivers';
import { Digging } from '../src/adventure/dig';
import { RiverWorks, flowPower } from '../src/adventure/river-works';
import { isDug, sections, validRiver, type River } from '../src/adventure/river-save';
import { measure } from '../src/adventure/mill-site';
import { toGeo } from '../src/world/geo';
import type { House } from '../src/adventure/camp';
import type { Vec3 } from '@et/sim/cubesphere';
const cell = (d: Vec3) => T.grid.cellAt(d[0], d[1], d[2]), sky = { tempC: (d: Vec3) => e.f.tempC[cell(d)] - 0.0065 * Math.max(0, T.sample(d).height), mm: (d: Vec3) => e.f.precipMm[cell(d)] }, cl = { tempC: e.f.tempC, precipMm: e.f.precipMm }, HOUR = 60_000, DAY = 24 * HOUR;
/** 掘る・保存するところだけを持つ、小さな世界 */
function world(rivers: River[] = [], houses: House[] = []) {
  let now = 1e9, saved = rivers; const E = T.edit = new Edits(), D = new Digging(T, E, cl, null), said: string[] = [], store = { get rivers() { return saved; }, lazy: false }, camp = { houses, fires: [], now: () => now };
  const bag: Record<string, number> = { log: 20, stone: 60, cord: 10 }, W = new RiverWorks({ T, D, store: store as never, camp: camp as never, sky, commit: async (work, live) => { const h = { items: { ...bag } } as never; if (!work(h)) return false; const r = (h as { rivers?: River[] }).rivers; if (r) saved = r; for (const k of Object.keys(bag)) delete bag[k]; Object.assign(bag, (h as { items: Record<string, number> }).items); live?.(houses); return true; }, say: t => said.push(t), oops: x => { throw x; }, changed: () => {}, rest: async () => {} });
  const dig = async (id: number) => { let cut = 0; for (let n = 0; n < 400 && !isDug(W.get(id)!); n++) { const p = W.plan(id); if (typeof p !== 'string') { for (const x of D.patches(p.moves)) E.set(x); cut += p.cut; } await W.next(id); } return cut; };
  return { W, D, E, said, bag, houses, dig, get saved() { return saved; }, pass: (ms: number) => { now += ms; W.tick(now); }, get now() { return now; } };
}
const VILLAGE = toDir({ lat: 55, lon: 140 }) as Vec3, ask = { to: VILLAGE, w: 0.6, depth: 0.8, slope: 0.001, drop: true, pond: false, outlet: true };
describe('人工河川', () => {
  it('遠い沢から、ずっと下る道を見つける。建物をよけ、掘れる深さをこえない', async () => {
    const x = world(), s = await x.W.planner.survey(VILLAGE); expect(s.streams[0].far).toBeGreaterThan(60); const d = await x.W.planner.draft(ask, s); if (typeof d === 'string') throw new Error(d); expect(d.len).toBeGreaterThan(150); expect(d.river.out).toBe('water'); for (let k = 1; k < d.river.pts.length; k++) expect(d.river.pts[k][2]).toBeLessThanOrEqual(d.river.pts[k - 1][2] + 0.011); expect(d.deep).toBeLessThanOrEqual(8); expect(d.q).toBeLessThanOrEqual(d.from.q + 1e-6); expect(d.sites[0].watts).toBeGreaterThan(50);
    const mid = d.d[Math.floor(d.d.length / 3)], g = toGeo(mid), y = world([], [{ id: 1, kind: 'cabin', lat: g.lat, lon: g.lon, rot: 0, stage: 25 }]), e2 = await y.W.planner.draft(ask, s); if (typeof e2 === 'string') throw new Error(e2); expect(Math.min(...e2.d.map(v => Math.hypot(...comb([v, 1], [mid, -1])) * T.R))).toBeGreaterThan(3);
  }, 60000);
  it('掘り終えると、水が少しずつ流れて来て、水面が地面より高くなり、落差で水車が回る。開き直しても同じ', async () => {
    const x = world(), s = await x.W.planner.survey(VILLAGE), d = await x.W.planner.draft(ask, s); if (typeof d === 'string') throw new Error(d); const r = (await x.W.create(d, '用水'))!; expect(validRiver(x.saved[0])).toBe(true); expect(x.W.R.level(d.d[20])).toBeNull(); const cut = await x.dig(r.id); expect(cut / d.cut).toBeGreaterThan(0.6); expect(cut / d.cut).toBeLessThan(1.6); expect(isDug(r)).toBe(true); expect(x.said[0]).toMatch('掘り終えました');
    const q = x.W.reach(r.id)!; x.pass(HOUR / 6); const f1 = x.W.R.front(q); expect(f1).toBeGreaterThan(0); x.pass(3 * DAY); expect(x.W.R.front(q)).toBeGreaterThan(q.s[q.n - 1]); let wet = 0, dry = 0; for (let k = 3; k < q.n - 3; k++) { const g = groundRadius(T, q.d[k]); if (g.water !== null && g.water - g.r > 0.05) wet++; else if (T.sample(q.d[k]).kind === 'land') dry++; } expect(wet).toBeGreaterThan(20); expect(dry).toBeLessThan(wet * 0.08);
    const k = d.sites[0].k, at = unit(comb([q.d[k + 1], 0.8], [q.d[k + 2], 0.2])) as Vec3, m = measure(T, at)!; expect(m.head).toBeGreaterThan(d.sites[0].head * 0.7); expect(m.watts).toBeGreaterThan(d.sites[0].watts * 0.6); expect(m.watts).toBeLessThan(9810 * q.q[k] * m.head);
    const g = toGeo(at); x.houses.push({ id: 5, kind: 'waterwheel', lat: g.lat, lon: g.lon, rot: 0 }); x.pass(HOUR); const one = x.houses[0].watts!; expect(one).toBeGreaterThan(50); x.houses.push({ ...x.houses[0], id: 6 }); x.pass(HOUR); expect(x.houses[0].watts!).toBeLessThan(one * 0.6); // 同じ落差の水は、分け合う
    await x.W.save(); const lv = q.level.slice(); const y = world(structuredClone(x.saved)); y.W.tick(x.now); const q2 = y.W.reach(r.id)!; expect(q2.level.every((v, i) => Math.abs(v - lv[i]) < 0.02)).toBe(true); expect(y.W.R.front(q2)).toBeGreaterThan(q2.s[q2.n - 1]);
  }, 120000);
  it('水はどこかへ消えず、増えもしない：取りこんだ分＝しみこみ・蒸発＋流れ出た分。水門を閉じると止まる', async () => {
    const x = world(), s = await x.W.planner.survey(VILLAGE), d = await x.W.planner.draft(ask, s); if (typeof d === 'string') throw new Error(d); const r = (await x.W.create(d, '用水'))!; await x.dig(r.id); x.pass(DAY); const q = x.W.reach(r.id)!; expect(q.intake).toBeCloseTo(q.lost + q.exit, 6); expect(q.lost).toBeGreaterThan(0); for (let k = 1; k < q.n; k++) expect(q.q[k]).toBeLessThanOrEqual(q.q[k - 1] + 1e-9); await x.W.turn(r.id, r.works.find(w => w.kind === 'gate')!, { size: 0 }); const z = x.W.reach(r.id)!; expect(z.intake).toBe(0); x.pass(3 * DAY); expect(r.fill).toBe(0); expect(groundRadius(T, z.d[30]).water).toBeNull();
  }, 60000);
  it('堰は水面を上げるが、岸をこえない。材料を使う。橋の上は歩ける', async () => {
    const x = world(), s = await x.W.planner.survey(VILLAGE), d = await x.W.planner.draft({ ...ask, drop: false }, s); if (typeof d === 'string') throw new Error(d); const r = (await x.W.create(d, '用水'))!; await x.dig(r.id); x.pass(DAY); let q = x.W.reach(r.id)!, k = Math.floor(q.n / 2); while (x.W.maxWeir(q, q.s[k]) < 0.5) k++; const h = Math.min(0.6, x.W.maxWeir(q, q.s[k])), before = q.level[k]; expect(await x.W.build(r.id, { kind: 'weir', s: q.s[k], size: h })).toBeNull(); expect(x.bag.log).toBe(16); q = x.W.reach(r.id)!; expect(q.level[k]).toBeGreaterThan(before + 0.15); for (let j = 0; j < q.n; j++) expect(q.level[j]).toBeLessThanOrEqual(Math.max(q.bed[j], q.bank[j]) + 1e-6);
    const b = k - 6; expect(await x.W.build(r.id, { kind: 'bridge', s: q.s[b], size: 0 })).toBeNull(); const g = groundRadius(T, q.d[b]); expect(g.water).toBeNull(); expect(g.r - T.R).toBeGreaterThan(q.bed[b] + 0.5); x.bag.log = 0; expect(await x.W.build(r.id, { kind: 'weir', s: q.s[b - 8], size: 0.3 })).toMatch('足りません');
  }, 60000);
  it('貯水池：水の少ない沢でも、ためて流せば、その間だけ強く回る。平均の動力は、入った水をこえない', async () => {
    const at = toDir({ lat: 27, lon: 109 }) as Vec3, x = world(), s = await x.W.planner.survey(at), d = await x.W.planner.draft({ ...ask, to: at, pond: true }, s); if (typeof d === 'string') throw new Error(d); const r = (await x.W.create(d, 'ため池'))!; await x.dig(r.id); const q = x.W.reach(r.id)!, o = q.pools[0], g = toGeo(unit(comb([q.d[o.k + 1], 0.8], [q.d[o.k + 2], 0.2]))); x.houses.push({ id: 5, kind: 'waterwheel', lat: g.lat, lon: g.lon, rot: 0 }); let on = 0, off = 0, joule = 0, inp = 0, max = 0; x.pass(2 * DAY); const h0 = o.w.hold!; for (let n = 0; n < 24 * 20; n++) { x.pass(HOUR); const w = x.houses[0].watts ?? 0; w > 200 ? on++ : off++; joule += w * 3600; inp += q.intake * 3600; max = Math.max(max, o.w.hold!); expect(o.w.hold!).toBeLessThanOrEqual(x.W.R.room(o) + 1e-6); } expect(on).toBeGreaterThan(5); expect(off).toBeGreaterThan(on); expect(max).toBeGreaterThan(200); expect(joule).toBeLessThan((inp + h0) * 1000 * 9.81 * (o.top - q.level[q.n - 1] + 1));
  }, 120000);
  it('行き止まりのお堀には、しみこむ分しか水が入らず、水車は回らない', async () => {
    const x = world(), s = await x.W.planner.survey(VILLAGE), d = await x.W.planner.draft({ ...ask, outlet: false }, s); if (typeof d === 'string') throw new Error(d); expect(d.warn.join()).toMatch('水車は回りません'); expect(d.sites).toEqual([]); const r = (await x.W.create(d, 'お堀'))!; await x.dig(r.id); x.pass(20 * DAY); const q = x.W.reach(r.id)!; expect(q.intake).toBeLessThan(0.004); expect(q.exit).toBeLessThan(0.001); expect(flowPower({ q: q.q[q.n - 8], head: 0, speed: 0.01, depth: 0.5 }).watts).toBeLessThan(5);
  }, 60000);
  it('ポンプは、この川の水車では動かない（同じ水を回して力は増えない）。自然の沢の水車なら動く', async () => {
    expect(lifted(1000, 2.4)).toBeLessThan(1000 / (9810 * 2.4)); // 上げた水を同じ高さから落としても、もとの力より少ない
    const x = world(), s = await x.W.planner.survey(VILLAGE), d = await x.W.planner.draft(ask, s); if (typeof d === 'string') throw new Error(d); d.river.source = { kind: 'pump', q: 0.02, lift: 3 }; const r = (await x.W.create(d, 'くみ上げ'))!; await x.dig(r.id); const a = toGeo(d.d[1]), k = d.sites[0].k, b = toGeo(unit(comb([d.d[k + 1], 0.8], [d.d[k + 2], 0.2]))); x.houses.push({ id: 1, kind: 'mill', lat: a.lat, lon: a.lon, rot: 0, mach: 'pump', cogs: 0 } as House, { id: 2, kind: 'waterwheel', lat: toGeo(d.d[0]).lat, lon: toGeo(d.d[0]).lon + 0.00004, rot: 0, watts: 500, rpm: 12 } as House); x.pass(DAY); expect(x.W.reach(r.id)!.intake).toBe(0); // 川の中の水車は数えない
    x.houses[1] = { ...x.houses[1], lat: a.lat + 0.00004, lon: a.lon + 0.00003 }; expect(x.W.owns(x.houses[1])).toBe(false); x.houses[1].watts = 500; x.houses[1].rpm = 12; x.pass(HOUR); const q = x.W.reach(r.id)!.intake; expect(q).toBeGreaterThan(0.002); expect(q).toBeLessThan(500 / (9810 * 3)); void b;
  }, 60000);
  it('近くの水の計算（Pools）は、人工河川の水を「水のもと」として使い、川そのものは計算しない', async () => {
    const x = world(), s = await x.W.planner.survey(VILLAGE), d = await x.W.planner.draft(ask, s); if (typeof d === 'string') throw new Error(d); const r = (await x.W.create(d, '用水'))!; await x.dig(r.id); x.pass(2 * DAY); const q = x.W.reach(r.id)!, P = new Pools(T, x.E, (f, i, j) => x.D.base(f, i, j)); P.around(q.d[20]); let n = 0; for (let t = 0; t < 400; t++) P.tick(0.1, 50); P.each(() => n++); expect(P.calm).toBe(true); expect(n).toBeLessThan(200);
  }, 60000);
  it('川から水を引いて使うと、その分、下流の水がへる', async () => {
    const x = world(), s = await x.W.planner.survey(VILLAGE), d = await x.W.planner.draft(ask, s); if (typeof d === 'string') throw new Error(d); const r = (await x.W.create(d, '用水'))!; await x.dig(r.id); x.pass(2 * DAY); const q = x.W.reach(r.id)!, was = q.exit; T.pools = { drawn: () => 0.008 } as never; x.W.sip(q.d[15]); T.pools = null as never; x.pass(HOUR); const z = x.W.reach(r.id)!; expect(z.exit).toBeCloseTo(was - 0.008, 4); expect(z.q[5]).toBeCloseTo(z.intake, 3); expect(z.intake).toBeCloseTo(z.lost + z.exit + 0.008, 6);
  }, 60000);
  it('1,000 m の川でも、30日分を一度に進められる。1日ずつでも同じ', async () => {
    const mk = async () => { const x = world(), s = await x.W.planner.survey(VILLAGE), d = await x.W.planner.draft({ ...ask, pond: true }, s); if (typeof d === 'string') throw new Error(d); const r = (await x.W.create(d, '用水'))!; r.done = sections(r); x.W.R.set(x.W.list); return { x, r }; }, a = await mk(), t0 = performance.now(); a.x.pass(30 * DAY); const ms = performance.now() - t0; expect(ms).toBeLessThan(400); const h = a.r.works.find(w => w.kind === 'pond')!.hold!, b = await mk(); for (let n = 0; n < 30; n++) b.x.pass(DAY); expect(Math.abs(b.r.works.find(w => w.kind === 'pond')!.hold! - h)).toBeLessThan(40);
  }, 60000);
  it('こわれた記録は読まない', () => { const r = { id: 1, name: '用水', made: 1, pts: [[1, 1, 5], [1, 1.0001, 5], [1, 1.0002, 4]], w: 0.6, source: { kind: 'stream', q: 0.1 }, out: 'water', done: 0, fill: 0, at: 1, works: [] }; expect(validRiver(r)).toBe(true); expect(validRiver({ ...r, name: '<b>' })).toBe(false); expect(validRiver({ ...r, pts: [] })).toBe(false); expect(validRiver({ ...r, done: 9 })).toBe(false); expect(new Rivers(T.R, sky).any).toBe(false); });
});
