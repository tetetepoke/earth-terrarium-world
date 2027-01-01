import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { beforeEach, describe, expect, it } from 'vitest';
import { parseEarth } from '@et/earth/data';
import { ITEMS } from '@et/game/data';
import type { Vec3 } from '@et/sim/cubesphere';
import '../src/adventure/goods';
import { BOOK } from '../src/adventure/smelt';
import { parseGeo } from '../src/earth/geo-data';
import { terrainSource } from '../src/terrain/world';
import { WorldTerrain } from '../src/terrain/terrain';
import { groundRadius } from '../src/terrain/node';
import { comb, cross, flat, unit } from '../src/terrain/vec';
import { Peoples, along, wordIn } from '../src/world/peoples';
import { WorldStore, validBag } from '../src/world/store';
import { toDir } from '../src/world/geo';
import { People } from '../src/adventure/people';
import { DAY_MS } from '../src/adventure/nature';
import { Guests, HOUR, deal, person, pull, rateOf, ready, willOf, worth, type GuestHost, type Town } from '../src/adventure/guests';
const load = (p: string) => { const b = gunzipSync(readFileSync(p)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length) as ArrayBuffer; };
const e = parseEarth(load('vendor/earth-terrarium/public/earth/earth-data.bin')), g = parseGeo(load('data/earth/earth-geo.bin'), e), T = new WorldTerrain(terrainSource(e, g));
const cell = (d: Vec3) => T.grid.cellAt(...d), P = () => new Peoples({ at: d => { const s = T.plain(d, 900, false); return { land: s.kind !== 'sea' && s.kind !== 'lake' && s.height > 0, height: s.height, bank: s.bank }; }, env: d => e.env(cell(d)), found: () => [] }, T.R);
const rng = (s: number) => () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
const seat = (): Vec3 => { const p = P(); for (let c = 0; c < e.cells; c += 37) { const v = e.env(c); if (v.depthM > 0 || !v.fresh || v.tempC < 12 || v.tempC > 22 || (v.precipMm ?? 0) < 600) continue; const o = T.grid.center, d: Vec3 = [o[c * 3], o[c * 3 + 1], o[c * 3 + 2]], q = groundRadius(T, d); if (q.water === null && q.slope < 0.2 && p.near(d, 160).length >= 3) return d; } throw new Error('なし'); }, HOME = seat();
const good: Town = { pop: 5, food: 8, beds: 3, jobs: { gather: true, farm: true, hunt: true, cook: true, build: true, herd: true }, shops: 5, safe: 0.8, tech: 6, tempC: 16, room: true }, bare: Town = { pop: 1, food: 0, beds: 0, jobs: {}, shops: 0, safe: 0.1, tech: 0, tempC: 16, room: true };
beforeEach(() => { (globalThis as { indexedDB: IDBFactory }).indexedDB = new IDBFactory(); });
async function camp(town: Town = good, seed = 5) {
  const s = new WorldStore(); await s.open(); await s.change(h => { h.village = { name: '村', lat: 0, lon: 0, founded: 0, seen: 0 } as never; return []; }); const w = { now: 1000 * DAY_MS, me: HOME, town, said: [] as string[], beds: [{ id: 7, at: unit(comb([HOME, 1], [flat([0.2, 1, 0.3], HOME), 6 / T.R])) }, { id: 8, at: HOME }] };
  const people = new People(T, s, rng(9)), G = new Guests({ R: T.R, store: s, people, peoples: P(), center: () => HOME, me: () => w.me, now: () => w.now, day: () => Math.floor(w.now / DAY_MS), town: () => w.town, beds: () => w.beds, spot: i => { const n = flat([0.3, 1, 0.2], HOME); return unit(comb([HOME, 1], [n, Math.cos(i) * 4 / T.R], [cross(n, HOME), Math.sin(i) * 4 / T.R])); }, stand: d => groundRadius(T, d).water === null, tell: t => w.said.push(t), oops: x => { throw x; } }, rng(seed));
  return { s, people, G, w, tick: async () => { G.tick(); await s.settled(); } };
}
/** 目の前で、歩いて着くまで進める */
async function meet(x: Awaited<ReturnType<typeof camp>>) { for (let i = 0; i < 2000 && !x.G.trips.some(t => t.state === 'here'); i++) { x.w.now += 1000; for (let k = 0; k < 10; k++) x.people.step(0.1, 0.1, i + k / 10, { me: HOME, day: 1, hour: 12, asleep: false, foe: null }, { find: () => null }, p => p); if (i % 2 === 0) await x.tick(); } const t = x.G.trips.find(q => q.state === 'here')!; return { t, f: x.G.folks(t)[0] }; }

describe('世界の人々', () => {
  it('同じ所には、いつも同じ人々が暮らし、名前も暮らし方もいろいろ', () => {
    const a = P().near(HOME, 330), b = P().near(HOME, 330); expect(a).toEqual(b); expect(a.length).toBeGreaterThan(6); expect(new Set(a.map(x => x.g.name)).size).toBeGreaterThan(a.length * 0.8); expect(new Set(a.map(x => x.g.way)).size).toBeGreaterThan(1); for (const { g } of a) { expect(T.plain(g.d, 900, false).kind).not.toBe('sea'); expect(P().byId(g.id)?.name).toBe(g.name); expect(g.goods.length).toBeGreaterThan(1); for (const i of g.goods) expect(ITEMS[i], i).toBeTruthy(); for (const k of g.knows) expect(BOOK[k], k).toBeTruthy(); }
    expect(P().byId('9/1/1')).toBeNull(); expect(P().byId('0/999/1')).toBeNull();
  });
  it('世界の陸に広がり、海や氷の上にはいない', () => { const p = P(); let land = 0, all = 0; for (let f = 0; f < 6; f++) for (let x = 3; x < 128; x += 9) for (let y = 3; y < 128; y += 9) { const q = p.cell(f, x, y); all++; if (q) { land++; expect(e.env(cell(q.d)).ice).toBe(false); } } expect(land / all).toBeGreaterThan(0.04); expect(land / all).toBeLessThan(0.35); });
  it('名前は、短くて読める', () => { const r = rng(3); for (let i = 0; i < 400; i++) { const n = wordIn(i % 50, r); expect([...n].length).toBeGreaterThanOrEqual(2); expect([...n].length).toBeLessThanOrEqual(4); expect(/^[ァ-ヴー]+$/.test(n)).toBe(true); } });
});
describe('旅人の個性', () => {
  it('年齢・見た目・性格・得意・目的が、ばらばら。交換できる品を持っている', () => {
    const r = rng(11), l = P().near(HOME, 330), used = new Set<string>(), who = Array.from({ length: 60 }, (_, i) => person(l[i % l.length].g, 100 + i, r, used)); expect(new Set(who.map(p => p.name)).size).toBe(60); expect(new Set(who.map(p => p.life!.aim)).size).toBe(5); expect(new Set(who.map(p => p.life!.best)).size).toBeGreaterThanOrEqual(5); expect(new Set(who.map(p => p.life!.hat)).size).toBe(6); expect(Math.min(...who.map(p => p.age))).toBeGreaterThanOrEqual(18); expect(Math.max(...who.map(p => p.age))).toBeGreaterThan(55); for (const p of who) { expect(p.bag.some(([i]) => worth(i) > 0)).toBe(true); expect(p.bag.every(([i, n]) => !!ITEMS[i] && Number.isInteger(n) && n > 0)).toBe(true); }
    const a = person(l[0].g, 1, r, used), b = person(l[0].g, 2, r, used, a); expect(a.life!.kin[0].id).toBe(2); expect(b.life!.kin[0].id).toBe(1); expect(b.rel![1]).toBeGreaterThan(20);
  });
});
describe('来やすさと、住みたい気持ち', () => {
  it('集落がよいほど、来やすく、住みたくなる。寝床が無ければ住めない', () => {
    expect(rateOf(pull(good, 40, 40))).toBeGreaterThan(rateOf(pull(bare, 10, 40)) * 2); const p = person(P().near(HOME, 330)[0].g, 1, rng(2), new Set()); p.trust = 40; p.life!.aim = 'home'; p.life!.tempC = 16; expect(willOf(p, good, 30, false).yes).toBe(true); expect(willOf(p, bare, 30, false).score).toBeLessThan(willOf(p, good, 30, false).score); expect(willOf(p, { ...good, beds: 0 }, 30, false)).toMatchObject({ yes: false }); expect(willOf(p, { ...good, room: false }, 30, false).stop).toContain('人数'); p.trust = 0; p.life!.aim = 'pass'; expect(willOf(p, { ...good, food: 0 }, 10, false).yes).toBe(false);
  });
  it('ねうちの合う数で交換する。ただではもらえない', () => { const p = person(P().near(HOME, 330)[0].g, 1, rng(2), new Set()); p.bag = [['copper_bar', 2], ['banana', 20]]; const d = deal(p, 'stone', 'copper_bar')!; expect(d.n * worth('stone')).toBeGreaterThan(worth('copper_bar') * 0.6); const q = deal(p, 'gold_bar', 'banana')!; expect(q.n).toBe(1); expect(q.k).toBeGreaterThan(1); expect(q.k).toBeLessThanOrEqual(20); expect(deal(p, 'stone', 'cloth')).toBeNull(); expect(deal(p, 'nothing', 'banana')).toBeNull(); });
});
describe('訪問', () => {
  it('遠くから少しずつ近づき、姿が見える所からは歩いて来る。急に現れない', async () => {
    const x = await camp(); await x.tick(); expect(x.G.trips.length).toBe(1); const t = x.G.trips[0]; expect(t.state).toBe('road'); expect(x.people.all.length).toBe(0); const d0 = x.G.km(x.G.at(t), HOME); expect(d0).toBeGreaterThan(2); expect(t.eta - x.w.now).toBeLessThanOrEqual(5 * HOUR + 1); let last = d0, jump = 0; for (let i = 0; i < 3000 && t.state === 'road'; i++) { x.w.now += 500; for (let k = 0; k < 5; k++) x.people.step(0.1, 0.1, i * 0.5 + k / 10, { me: HOME, day: 1, hour: 12, asleep: false, foe: null }, { find: () => null }, p => p); await x.tick(); const d = x.G.km(x.G.at(t), HOME); jump = Math.max(jump, last - d); last = d; }
    expect(t.state).toBe('here'); expect(jump).toBeLessThan(0.2); expect(last).toBeLessThan(0.02); expect(x.w.said.some(s => s.includes('近づいています'))).toBe(true); expect(x.people.all.length).toBe(t.keys.length);
  });
  it('離れている間は計算だけ。近づくと姿が出て、離れるとまた計算に戻り、場所はつながっている', async () => {
    const x = await camp(); await x.tick(); const t = x.G.trips[0]; x.w.now = (t.left + t.eta) / 2 > x.w.now ? (t.left + t.eta) / 2 : x.w.now + (t.eta - x.w.now) / 2; const mid = x.G.at(t); x.w.me = mid; await x.tick(); expect(x.people.all.length).toBe(t.keys.length); expect(t.who.length).toBe(0); expect(x.G.km(x.G.at(t), mid)).toBeLessThan(0.12); const n = x.people.all[0].p.name; x.w.me = HOME; await x.tick(); expect(x.people.all.length).toBe(0); expect((t.who[0] as { name: string }).name).toBe(n); expect(x.G.km(x.G.at(t), mid)).toBeLessThan(0.12); expect(t.eta).toBeGreaterThan(x.w.now);
  });
  it('集落に人がいない間に着いても、待っている。長く待つと帰る。何か月あいても、増えすぎない', async () => {
    const x = await camp(); x.w.me = unit(comb([HOME, 1], [flat([1, 0, 0], HOME), 0.02])); await x.tick(); x.w.now = x.G.trips[0].eta + 1000; await x.tick(); expect(x.G.trips[0].state).toBe('here'); expect(x.people.all.length).toBeGreaterThan(0); x.w.now += 3 * DAY_MS; await x.tick(); expect(x.G.trips.find(t => t.id === 1)?.state).toBe('here'); x.w.now += 4 * DAY_MS; await x.tick(); expect(x.G.trips.find(t => t.id === 1)?.state).toBe('home'); for (let i = 0; i < 12; i++) { x.w.now += 30 * DAY_MS; for (let k = 0; k < 4; k++) await x.tick(); expect(x.G.trips.length).toBeLessThanOrEqual(6); } expect(x.people.all.length).toBeLessThan(20);
  });
  it('食事・宿・交換・教わる・見送る。閉じても残る', async () => {
    const x = await camp(), { t, f } = await meet(x); await x.people.meet(f, 1); await x.s.change(h => { h.items = { cooked_meat: 9, gold_bar: 3 }; return []; }); expect(await x.people.give(f, 'cooked_meat', 1)).toBeGreaterThan(0); x.G.fed(f); const fame = x.G.fame; expect(fame).toBeGreaterThan(10); expect(await x.G.lodge(f)).toContain(t.keys.length <= 2 ? 'ありがとう' : ''); const want = f.p.bag.find(([i]) => worth(i) > 0 && i !== 'cooked_meat')![0], had = f.p.bag.find(b => b[0] === want)![1], d = await x.G.trade(f, 'gold_bar', want); expect(d).not.toBeNull(); expect(x.s.bag.gold_bar).toBe(2); expect(x.s.bag[want]).toBe(d!.k); expect(f.p.bag.find(b => b[0] === want)?.[1] ?? 0).toBe(had - d!.k);
    f.p.trust = 40; f.p.life!.knows = ['bronze']; const y = await x.G.learn(f); expect(y).toMatchObject({ kind: 'art', id: 'bronze' }); expect(x.s.craft.known).toContain('bronze'); expect((await x.G.learn(f)).kind).toBe('none'); const r = await x.G.hear(f); expect(r?.name).toBe(f.p.life!.from.name); expect(validBag(x.s.bagRecord)).toBe(true); const s2 = new WorldStore(); await s2.open(); expect(s2.guests?.known.length).toBe(1); expect(s2.guests?.trips[0].state).toBe('here'); expect(new People(T, s2).all.find(q => q.key === f.key)?.p.life?.from.name).toBe(r!.name);
    await x.G.bye(f); await x.tick(); expect(t.state).toBe('home'); x.w.me = unit(comb([HOME, 1], [flat([1, 0, 0], HOME), 0.02])); await x.tick(); expect(x.people.all.length).toBe(0); x.w.now += 60 * DAY_MS; await x.tick(); expect(x.G.trips.some(q => q.id === t.id)).toBe(false);
  });
  it('気に入れば住民になる。気に入らなければ断る。いっしょに冒険もできる', async () => {
    const x = await camp(), { t, f } = await meet(x); await x.people.meet(f, 1); f.p.trust = 0; f.p.life!.aim = 'pass'; x.w.town = { ...bare, beds: 1 }; expect((await x.G.welcome(f)).ok).toBe(false); expect(f.p.role).toBe('wild'); f.p.trust = 60; f.p.life!.aim = 'home'; f.p.life!.tempC = 16; x.w.town = good; const r = await x.G.welcome(f); expect(r.ok).toBe(true); expect(f.p.role).toBe('resident'); expect(t.keys).not.toContain(f.key); expect(x.people.residents.length).toBe(1); expect(validBag(x.s.bagRecord)).toBe(true); const s2 = new WorldStore(); await s2.open(); expect(new People(T, s2).residents[0].p.name).toBe(f.p.name); expect(s2.guests?.trips.some(q => q.keys.includes(f.key))).toBe(false); for (let i = 0; i < 4; i++) { x.w.now += 1000; await x.tick(); } expect(x.people.all).toContain(f);
    const y = await camp(good, 21), m = await meet(y); m.f.p.trust = 5; m.f.p.traits.brave = m.f.p.traits.curious = 0; expect((await y.G.adventure(m.f, true)).ok).toBe(false); m.f.p.trust = 70; expect((await y.G.adventure(m.f, false)).ok).toBe(false); expect((await y.G.adventure(m.f, true)).ok).toBe(true); expect(y.people.mates.length).toBe(1);
  });
  it('自動運営で余裕があると、来た人に食事を出して、住民のほうから迎える。余裕が無ければ迎えず、食べ物も減らさない', async () => {
    for (const call of [true, false]) { let fed = 0, in1 = 0, seen = 0; for (let k = 1; k < 9; k++) { (globalThis as { indexedDB: IDBFactory }).indexedDB = new IDBFactory(); const x = await camp({ ...good, call }, k * 31), h = (x.G as unknown as { h: GuestHost }).h; h.meal = async () => { fed++; return true; }; h.joined = f => { in1++; expect(f.p.role).toBe('resident'); }; const { f } = await meet(x); seen++; expect(f.p.met).toBe(false); x.w.now += HOUR * 2; for (let i = 0; i < 6; i++) { await x.tick(); await x.s.settled(); } expect(validBag(x.s.bagRecord!)).toBe(true); } expect(seen).toBe(8); if (call) { expect(fed).toBeGreaterThan(5); expect(in1).toBeGreaterThan(0); } else { expect(fed).toBe(0); expect(in1).toBe(0); } } expect(rateOf(pull(good, 20, 50)) * ready({ ...good, call: true })).toBeGreaterThan(rateOf(pull(good, 20, 50)) * ready(good));
  }, 60000);
  it('12人をこえても、寝床と食べ物の蓄えがあれば迎えられる。40人でも、保存して読みもどせる', async () => {
    const x = await camp(), { f } = await meet(x), g = P().near(HOME, 330)[0].g, used = new Set<string>(); await x.people.meet(f, 1); f.p.trust = 90; f.p.life!.aim = 'home'; f.p.life!.tempC = 16; const big = { ...good, pop: 13, big: true }; expect(willOf(f.p, { ...big, food: 1 }, 30, false).stop).toContain('蓄え'); expect(willOf(f.p, { ...big, beds: 0 }, 30, false).stop).toContain('寝床'); for (let i = 0; i < 39; i++) { const p = person(g, 9e9 + i, rng(i + 3), used); p.role = 'resident'; p.met = true; x.people.add(`r#${i}`, p, HOME, HOME); }
    x.w.town = big; expect((await x.G.welcome(f)).ok).toBe(true); expect(x.people.residents.length).toBe(40); expect(validBag(x.s.bagRecord)).toBe(true); const s2 = new WorldStore(); await s2.open(); expect(new People(T, s2).residents.length).toBe(40);
  });
  it('こわれた旅の記録は受けつけない', async () => { const x = await camp(); await x.tick(); const b = structuredClone(x.s.bagRecord!); expect(validBag(b)).toBe(true); expect(validBag({ ...b, guests: { ...b.guests!, fame: 999 } })).toBe(false); expect(validBag({ ...b, guests: { ...b.guests!, trips: [{ ...b.guests!.trips[0], who: [{ name: 3 }] }] } })).toBe(false); expect(along(HOME, HOME, 0.5)).toEqual(HOME); expect(toDir({ lat: b.guests!.trips[0].lat, lon: b.guests!.trips[0].lon })).toBeTruthy(); });
});
