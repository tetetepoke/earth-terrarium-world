// 集落を、遊ぶ人が何もしないまま長く進める。ゲームと同じ部品（steward・village・away・guests・weather・wild）をつなぎ、人口・食べ物・家・働き手・資源を1日ごとに書く
import 'fake-indexeddb/auto';
import { readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { expect, it, vi } from 'vitest';
import type { Vec3 } from '@et/sim/cubesphere';
import { parseEarth } from '@et/earth/data';
import { ENTRIES } from '@et/atlas/entries';
import { airBlock, suits } from '@et/atlas/habitat';
import { foodKcal, peopleForCell } from '@et/game/people';
import { ITEMS } from '@et/game/data';
import { parseGeo } from '../src/earth/geo-data';
import { parseOres } from '../src/world/ores';
import { Animals } from '../src/adventure/animals';
import { AwayLife } from '../src/adventure/away';
import { Camp, HOUSES, type House } from '../src/adventure/camp';
import { Digging } from '../src/adventure/dig';
import { Guests, type Town } from '../src/adventure/guests';
import { DAY_MS, Nature } from '../src/adventure/nature';
import { veinFor } from '../src/adventure/mining';
import { Foreman, type Host } from '../src/adventure/orders';
import { People, type Folk } from '../src/adventure/people';
import { cropSuit, fertility } from '../src/adventure/field';
import { Siting } from '../src/adventure/siting';
import { Steward } from '../src/adventure/steward';
import { FREE_ROOM, GATHER_R, MAX_RESIDENTS, VillageWork } from '../src/adventure/village';
import { Waterworks } from '../src/adventure/waterworks';
import { Weather } from '../src/adventure/sky';
import { Wild } from '../src/adventure/wild';
import { Yard } from '../src/adventure/yard';
import { Edits } from '../src/terrain/edit';
import { gentle, groundRadius } from '../src/terrain/node';
import { WorldTerrain } from '../src/terrain/terrain';
import { comb, cross, flat, unit } from '../src/terrain/vec';
import { terrainSource } from '../src/terrain/world';
import { clock } from '../src/world/clock';
import { toDir, toGeo } from '../src/world/geo';
import { Peoples } from '../src/world/peoples';
import { goodCells } from '../src/world/places';
import { WorldStore, landKey, type Hands } from '../src/world/store';

const E1 = process.env, N0 = +(E1.PEOPLE ?? 10), DAYS = +(E1.DAYS ?? 30), OUT = E1.OUT ?? '', PLACE = E1.PLACE ?? 'good', NOGUEST = !!E1.NOGUEST;
const meetable = (x: (typeof ENTRIES)[number]) => !!x.need && !(x.need.kind === 'sea' && x.need.depthM[0] > 0);
const load = (p: string) => { const b = gunzipSync(readFileSync(p)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length) as ArrayBuffer; };
const e = parseEarth(load('vendor/earth-terrarium/public/earth/earth-data.bin')), g = parseGeo(load('data/earth/earth-geo.bin'), e), T = (g.ores = parseOres(load('data/earth/earth-ores.bin'), e, g), new WorldTerrain({ ...terrainSource(e, g), rain: e.f.precipMm, temp: e.f.tempC })), cl = { tempC: e.f.tempC, precipMm: e.f.precipMm };
const cellOf = (d: Vec3) => T.grid.cellAt(...T.riverDir(d)), air = (e as unknown as { air?: { pO2: number; pCO2: number } }).air ?? { pO2: 21000, pCO2: 30 };
const gapR = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) * T.R;
/** r [m] の中に、仲間が掘れる深さの銅の鉱脈があるか */
const copperNear = (d: Vec3, r: number) => g.ores!.near(d, r).some(x => x.b.d && [...x.b.sys.cap, ...x.b.sys.deep].some(y => /^copper/.test(y[0])) && x.b.top < new Digging(T, new Edits([]), cl, g).limit.dig - 1.5);
/** ためす土地：good は、あたたかく雨があり、歩いて行ける水のある平らな所。dry は雨の少ない土地、cold は寒い土地 */
function place(): Vec3 {
  const mid = (c: number) => [0, 1, 2].map(i => T.grid.center[c * 3 + i]) as Vec3, l: number[] = PLACE === 'good' ? goodCells(e.cells, c => e.env(c)).filter(c => e.f.tempC[c] > 12 && e.f.tempC[c] < 24 && e.f.precipMm[c] > 800) : Array.from({ length: e.cells }, (_, c) => c).filter(c => PLACE === 'dry' ? e.f.precipMm[c] > 150 && e.f.precipMm[c] < 380 && e.f.tempC[c] > 12 && e.f.tempC[c] < 28 : e.f.tempC[c] > 0 && e.f.tempC[c] < 6 && e.f.precipMm[c] > 300);
  const lode = +(E1.LODE ?? 0); let n = +(E1.NTH ?? 0); for (let k = 0; k < l.length; k++) { const d = mid(l[(k * 37) % l.length]), s = T.sample(d); if (s.kind !== 'land' || s.height < 5 || gentle(T, d) < 0.9) continue; for (let r = 0; r < 2000; r += 90) { const a = flat([0.3, 1, 0.2], d), q = unit(comb([d, 1], [a, r / T.R])), x = T.sample(q); if (x.kind === 'land' && x.height > 4 && x.bank > 55 && gentle(T, q) > 0.9 && (x.bank < 300 || T.streams?.shore(q, 300)) && groundRadius(T, q).water === null) { if (lode && !copperNear(q, lode)) break; if (n-- > 0) break; return q; } } }
  throw new Error('土地が見つかりません');
}
it(`${N0}人・${DAYS}日・${PLACE}`, async () => {
  vi.useFakeTimers({ toFake: ['Date'] }); let date = 1.84e12; vi.setSystemTime(date); clock.start(); const s = new WorldStore(); await s.open();
  const ME = place(), at = (d: Vec3) => ({ ...toGeo(d), rot: 0 }), n0 = flat([0.3, 1, 0.2], ME), e0 = cross(n0, ME), spot = (x: number, z: number) => unit(comb([ME, 1], [n0, x / T.R], [e0, z / T.R])), E = T.edit = new Edits([...s.land.values()].map(l => ({ key: landKey(l), cells: l.cells }))), D = new Digging(T, E, cl, g);
  let seed = +(E1.SEED ?? 7); const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647; Math.random = rnd; const camp = new Camp(s, rnd), nature = new Nature(T, e, s, () => camp.now()), oops: unknown[] = [], note = (x: unknown) => { oops.push(x); console.error(x); };
  const wild = new Wild(T, cl, nature), yard = new Yard(() => camp.houses, T.R), weather = new Weather(e.f.precipMm, e.head.seed), center = () => camp.village ? toDir(camp.village) as Vec3 : null, siting = new Siting({ T, camp, yard, wild, nature, center }); camp.begin(toGeo(ME).lon); camp.R = T.R; camp.soil = o => fertility(T, cl, toDir(o) as Vec3);
  await camp.op(() => true, (_, f, h) => { const k = N0 + 1; h.push({ id: 1, kind: 'storage', ...at(spot(4, 0)), items: E1.EMPTY ? { berries: 20 } : { stone_axe: 2, flake: 3, bark_container: 4, dig_stick: 1, dry_grass: 10, dry_branch: 6, berries: Math.round(k * 2000 * 2 / 45), walnut: Math.round(k * 2000 / 200), hazelnut: 6, wild_yam: 2 } } as House); if (!E1.EMPTY) f.push({ id: 1, ...at(spot(0, 3)), lit: false, fuel: 0 }); }); await camp.found('はじまりの村', at(ME));
  const P = new People(T, s, rnd); for (let i = 0, k = 0; i < N0; k++) { const p = peopleForCell(7, k, 5, 100, () => true)[0]; if (!p) continue; P.all.push((P as never as { make(...a: unknown[]): Folk }).make(`t#${i}`, { ...structuredClone(p), id: 100 + i, name: `人${i}`, met: true, role: 'resident', job: null, auto: true, trust: 60, kcal: 2000, energy: 90, bag: [], skill: {} }, spot(6 + i % 9, 3 + Math.floor(i / 9)), ME)); i++; }
  const waters = new Waterworks({ T, E, D, store: s, camp, now: () => camp.now(), tempC: () => e.f.tempC[cellOf(ME)], raining: () => false, climate: (d: Vec3) => { const h = Math.max(0, T.sample(d).height); return { tempC: e.f.tempC[cellOf(d)] - 0.0065 * h, height: h }; }, oops: note });
  const fauna = { at: (c: number) => { const v = e.env(c); return ENTRIES.filter(x => x.animal && meetable(x) && !airBlock(x.need!.breath, air as never) && suits(x.need!, v) > 0).map(x => ({ id: x.id, sea: v.depthM > 0, fly: x.animal!.move === 'fly', size: 1 })); }, first: () => null, model: () => new Promise<never>(() => {}) }, animals = new Animals(T, fauna), game = animals.census(ME, 200).map(x => x.sp).filter(q => q.huntable && q.temperament === 'shy' && q.massKg >= 1 && q.massKg <= 300);
  const t0 = date, t = () => 100 + (date - t0) / 1000, me = spot(0, 3000); let line: Promise<unknown> = Promise.resolve(); let A: AwayLife;
  const host: Host = { vein: (i, d, not) => veinFor(D, g.ores, i, d, not, (q, r) => camp.houses.some(h => gapR(toDir(h) as Vec3, q) < r + HOUSES[h.kind].w / 2 + 1)), seeds: i => H.seeds(i), D, R: T.R, houses: () => camp.houses, nature, clock: () => A?.clock ?? t(), now: () => camp.now(), trees: (inside, c) => wild.around(c ?? ME, 160).filter(p => p.k && p.shape < 4 && !nature.felled(p.id) && inside(p.at)).map(p => ({ ...p, k: p.k! })), fruit: d => { const b = wild.around(ME, 140).filter(p => p.k && p.k.parts.some(q => foodKcal(q.item) > 0 && !ITEMS[q.item].food?.rawRisk && nature.stock(p.id, p.k!)[q.item] >= 1)).sort((a, c) => gapR(a.at, d) - gapR(c.at, d))[0]; return b ? { ...b, k: b.k! } : null; }, banks: d => waters.banks(d), worms: () => e.f.precipMm[cellOf(ME)] >= 300, water: d => { const b = T.streams?.shore(d, 400) as Vec3 | null | undefined; return b ?? spot(-60, 5); }, snap: () => P.snap(), folk: () => P.all, orders: () => s.orders, say: () => {}, discover: (id, p) => s.discover(id, 'got', p), toppled: () => {}, picked: () => {}, freed: f => { f.task = null; }, oops: note,
    commit: (moves, work, live) => { const run = async () => { let land: ReturnType<Digging['patches']> = []; const ok = await camp.op(q => { const h = q as unknown as Hands, r = work(h); if (!r) return false; const m = moves(); if (m.some(x => E.now(x.v.f, x.v.i, x.v.j) !== x.v.now)) return false; if (m.length) h.land = land = D.patches(m); return r as never; }, (live ?? (() => {})) as never); if (ok) for (const p of land) E.set(p); return ok; }, p = line.then(run); line = p.catch(() => {}); return p; } };
  const F = new Foreman(host), H = new VillageWork(camp, nature, T.R, rnd);
  const env = (o: House) => nature.env(comb([toDir(o) as Vec3, groundRadius(T, toDir(o) as Vec3).r])), land = (o: House, k: string) => { const x = env(o); return { tempC: x.tempC, suit: cropSuit(k, x, o.wet) }; };
  const grove = (from: Vec3) => { const l = wild.around(from, 160).filter(p => p.k && p.shape < 4 && !nature.felled(p.id) && gapR(p.at, from) > 16 && !camp.houses.some(h => gapR(toDir(h) as Vec3, p.at) < 9)).sort((a, b) => gapR(a.at, from) - gapR(b.at, from)).slice(0, 40); let best: Vec3 | null = null, n = 0; for (const p of l) { const k = l.filter(q => gapR(q.at, p.at) < 7).length - gapR(p.at, from) / 60; if (k > n) { n = k; best = p.at; } } return best && { ...toGeo(best), rot: 0, w: 7, h: 7 }; };
  await s.change(h => { h.goals = { on: true, food: +(E1.FOOD ?? 3), want: E1.WANT !== '1' ? [] : [['log', 10], ['cord', 6], ['stone', 10]] }; return []; }, camp.now());
  let guests: Guests; const freeBeds = () => H.beds().map(b => ({ id: b.id, at: toDir(b.at) as Vec3 })).slice(P.residents.length + guests.trips.reduce((a, x) => a + (x.bed === undefined ? 0 : x.keys.length), 0));
  const town = (): Town => { const l = P.residents, hs = H.houses(), n = (...k: string[]) => hs.filter(h => k.includes(h.kind)).length, f = H.fire(); return { pop: 1 + l.length, food: H.days(l.length), beds: freeBeds().length, jobs: { gather: true, hunt: true, farm: n('farm') > 0, herd: false, cook: !!f, build: n('workbench') > 0 }, shops: n('farm', 'workbench', 'furnace'), safe: (f?.lit ? 0.35 : 0.1) + Math.min(0.4, n('shelter', 'cabin') * 0.14), tech: s.craft.known.length, tempC: e.f.tempC[cellOf(ME)], room: l.length < Math.max(MAX_RESIDENTS, 0), big: l.length >= FREE_ROOM, call: S.calling }; };
  guests = new Guests({ R: T.R, store: s, people: P, peoples: new Peoples({ at: d => { const q = T.plain(d, 900, false); return { land: q.kind !== 'sea' && q.kind !== 'lake' && q.height > 0, height: q.height, bank: q.bank }; }, env: d => { const c = cellOf(d), v = e.env(c); return { ...v, tempC: e.f.tempC[c] - 0.0065 * Math.max(0, T.plain(d, 900, false).height) }; }, found: () => [] } as never, T.R), center, me: () => me, now: () => camp.now(), day: () => Math.floor(camp.clock.min / 1440), town, beds: freeBeds, spot: i => spot(3 + i % 3, 5), stand: () => true, tell: () => {}, meal: () => H.meal(), joined: f => { f.p.auto = true; }, oops: note }, rnd);
  const wet = () => T.sample(ME).bank < 400 || !!T.streams?.shore(ME, 400);
  const shost = { store: s, foreman: F, hamlet: H, people: P, now: () => camp.now(), grove, suit: (o: House, k: string) => land(o, k).suit, wet, oops: note, sites: { furnace: () => { const s = siting.find('furnace', () => true); return s && { ...s.at, rot: s.rot }; }, bench: () => { const s = siting.find('workbench', () => true); return s && { ...s.at, rot: s.rot }; }, cabin: () => { const s = siting.find('cabin', () => true); return s && { ...s.at, rot: s.rot }; }, wheel: () => null, mill: () => null, cogs: () => null }, field: (o: House | null, k: string) => { const h = o ?? { lat: toGeo(ME).lat, lon: toGeo(ME).lon } as House; return { ...land(h, k), soil: camp.soil(h) }; }, wild: () => new Set(wild.around(ME, GATHER_R).flatMap(p => p.k ? p.k.parts.filter(q => !q.blade).map(q => q.item) : [])), shore: () => T.streams?.shore(ME, 400) ?? null }, S = new Steward(shost);
  // 何をしていたかを数える
  const work: Record<string, number> = {}, made: Record<string, number> = { gather: 0, hunt: 0, farm: 0, cook: 0, ate: 0 }, cal = (l: unknown) => Array.isArray(l) ? (l as [string, number][]).reduce((a, [i, n]) => a + foodKcal(i) * n, 0) : 0; let share = 0, shares = 0, reaps = 0;
  for (const k of ['gather', 'farm', 'bring', 'cook', 'eat'] as const) { const old = (H as never as Record<string, (...a: unknown[]) => Promise<unknown>>)[k].bind(H); (H as never as Record<string, unknown>)[k] = async (...a: unknown[]) => { const r = await old(...a); if (k === 'eat') made.ate += r ? foodKcal(r as string) : 0; else { made[k === 'bring' ? 'hunt' : k] += cal(r); if (k === 'farm' && Array.isArray(r)) reaps++; } return r; }; }
  A = new AwayLife({ manage: async () => { const a = performance.now(); await S.tick(); share += performance.now() - a; shares++; for (const f of S.crew) { if (f.p.doing === 'sleep') continue; const o = F.held(f), k = o ? `*${o.kind}` : f.p.job ?? 'idle'; work[k] = (work[k] ?? 0) + 1; } }, R: T.R, store: s, camp, people: P, foreman: F, hamlet: H, nature, me: () => me, clock: t, around: (d, r) => wild.around(d, r), settled: async () => { for (let l; l !== line;) { l = line; await l; } await s.settled(); }, suit: (o, k) => land(o, k).suit, wet, site: (k, who) => { const s = siting.find(k, () => true, who); if (s) siting.hold(s.d, who); return s; }, game: () => game, rain: (d, min) => weather.wet(cellOf(d), min), tend: () => { camp.grow((o, k) => land(o, k), (o, min, c) => weather.at(cellOf(toDir(o) as Vec3), min, c) === 'rain'); camp.keepAll(() => [], true); }, ready: () => true, shown: () => {}, told: () => {}, oops: note }, rnd);
  // 1人ずつの用事の長さ [遊びの分] を、種類ごとに足す
  const use: Record<string, number> = {}, mile: Record<string, number> = {}, ev = (A as never as { event(m: { f: Folk; t: number; step: { text: string } | null }, t: number): Promise<void> }), old = ev.event.bind(A); ev.event = async (m, t) => { await old(m, t); const o = F.held(m.f), w = m.step?.text ?? '', k = m.f.p.doing === 'sleep' ? 'sleep' : !m.step ? 'rest' : o ? ['fish'].includes(o.kind) ? 'food' : o.kind === 'wood' ? 'mats' : 'shop' : /食べ|飲/.test(w) ? 'eat' : w === '採集' ? H.seek === 'food' ? 'food' : 'mats' : ['狩り', '料理', '畑仕事', '牧畜'].includes(w) ? 'food' : /建築|焚き火/.test(w) ? 'build' : 'other'; use[k] = (use[k] ?? 0) + (m.t - t) / 1000; };
  const rows: Record<string, number>[] = [], sum = (...k: string[]) => k.reduce((a, i) => a + (H.stock()[i] ?? 0), 0), cpu0 = performance.now(); let low = 0, seen = 0; console.log(`土地 ${JSON.stringify(toGeo(ME))} 気温${e.f.tempC[cellOf(ME)].toFixed(1)} 雨${Math.round(e.f.precipMm[cellOf(ME)])} 水${wet()} 動物${game.length} 釣り${waters.banks(ME).length} 草木${wild.around(ME, 140).filter(p => p.k).length}`);
  for (let day = 1; day <= DAYS; day++) {
    for (let q = 0; q < 4; q++) { date += DAY_MS / 4; vi.setSystemTime(date); camp.clock.min += 360; let n = 0; do { A.tick(1000); await A.idle(); if (++n > 9000) throw new Error('終わらない'); } while (A.catching); for (const f of P.residents) { seen++; if (f.p.kcal <= 0) low++; } if (!NOGUEST) { guests.tick(); await s.settled(); } H.beds().forEach((b, i) => { const f = P.residents[i]; if (f) { f.p.bedId = b.id; f.home = toDir(b.at) as Vec3; } }); }
    for (const x of s.discoveries?.keys?.() ?? []) void x; const l = P.residents, st = H.stock(), dd = H.days(l.length), hit = (k: string, ok: boolean) => { if (ok && mile[k] === undefined) mile[k] = day; }, tot = Object.values(work).reduce((a, b) => a + b, 0) || 1;
    hit('3日分', dd >= 3); hit('7日分', dd >= 7); hit('全員屋根', H.covered() >= l.length); hit('畑', H.houses('farm').filter(h => h.crop).length >= l.length * 0.8); hit('作業台', H.houses('workbench').length > 0); hit('丸太の家', H.houses('cabin').some(h => h.stage === 25)); hit('弓', !!st.bow); hit('炉', H.houses('furnace').length > 0); hit('炭', !!st.charcoal); hit('金属', Object.keys(st).some(i => /_bar$/.test(i))); const day1: Record<string, number> = {}; for (const [k, n] of Object.entries(use)) { day1[`u_${k}`] = Math.round(n / l.length); delete use[k]; }
    rows.push({ ...day1, day, pop: l.length, food: +H.days(l.length).toFixed(2), kcal: Math.round(l.reduce((a, f) => a + f.p.kcal, 0) / l.length), farms: H.houses('farm').length, sown: H.houses('farm').filter(h => h.crop).length, beds: H.beds().length, roof: H.houses().filter(h => h.kind === 'shelter' || (h.kind === 'cabin' && h.stage === 25)).length * 2, wood: sum('log', 'log_short', 'branch', 'dry_branch'), stone: st.stone ?? 0, known: s.craft.known.length, cabin: H.houses('cabin').filter(h => h.stage === 25).length, bench: H.houses('workbench').length, furnace: H.houses('furnace').length, tools: sum(...Object.keys(st).filter(i => ITEMS[i]?.tool)), copper: st.copper_bar ?? 0, charcoal: st.charcoal ?? 0, clay: st.clay ?? 0, grass: sum('dry_grass', 'leaves', 'fiber'), log: st.log ?? 0, cord: st.cord ?? 0, gather: Math.round(made.gather), hunt: Math.round(made.hunt), farm: Math.round(made.farm), ate: Math.round(made.ate), reaps, idle: +(100 * (work.idle ?? 0) / tot).toFixed(1), cpu: Math.round(performance.now() - cpu0) });
    if (day % Math.max(1, Math.round(DAYS / 18)) === 0 || day < 4) { console.log(JSON.stringify(rows[rows.length - 1]), [...S.say].map(x => x.join(':')).join(' / ').slice(0, 300), JSON.stringify(Object.fromEntries(Object.entries(work).map(([k, n]) => [k, Math.round(100 * n / tot)])))); }
    if (process.env.DBG) console.log('DBG', day, JSON.stringify(F.list.filter(o => o.kind === 'mine' || o.kind === 'build').map(o => [o.kind, o.item, o.state, o.done, o.total, o.who.length, F.why.get(o.id), o.who.map(w => [F.doing.get(w), P.all.find(f => f.key === w)?.p.bag])])), JSON.stringify(st.clay));
    for (const k of Object.keys(work)) delete work[k]; if (OUT) writeFileSync(OUT, JSON.stringify({ N0, DAYS, PLACE, low: low / seen, share: share / shares, shares, mile, known: s.craft.known, stock: st, say: [...S.say], spots: waters.banks(ME).length, rows }));
  }
  console.log(`空腹の割合 ${(100 * low / seen).toFixed(1)}% ふり分け ${(share / shares).toFixed(2)}ms×${shares}`); expect(oops).toEqual([]);
});
