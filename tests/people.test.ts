import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { beforeEach, describe, expect, it } from 'vitest';
import { parseEarth } from '@et/earth/data';
import type { Vec3 } from '@et/sim/cubesphere';
import { parseGeo } from '../src/earth/geo-data';
import { MAX_FOLLOW, People, type Folk, type Help, type Scene } from '../src/adventure/people';
import { validFolk } from '../src/adventure/folk-save';
import { groundRadius } from '../src/terrain/node';
import { WorldTerrain } from '../src/terrain/terrain';
import { comb, flat, unit } from '../src/terrain/vec';
import { toDir, toGeo } from '../src/world/geo';
import { WorldStore } from '../src/world/store';
import { makeBackup, parseBackup } from '../src/world/backup';
import { Yard, frameOf } from '../src/adventure/yard';
import type { House } from '../src/adventure/camp';
import SITES from '../data/sites.json';
const load = (p: string) => { const b = gunzipSync(readFileSync(p)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length) as ArrayBuffer; };
const e = parseEarth(load('vendor/earth-terrarium/public/earth/earth-data.bin')), g = parseGeo(load('data/earth/earth-geo.bin'), e);
const T = new WorldTerrain({ N: e.head.N, seed: e.head.seed, planetRadius: e.head.planetRadius, seaLevel: e.head.seaLevel, height: e.f.height, slope: e.f.slope, rock: g.rock, receiver: g.receiver, discharge: e.f.discharge, lake: e.f.lake });
const ME = toDir(SITES.sites[0]) as Vec3, LOOK = flat([0.2, 1, 0.1], ME), open = async () => { const s = new WorldStore(); await s.open(); return s; }, give = (s: WorldStore, x: Record<string, number>) => s.change(h => { Object.assign(h.items, x); return []; });
const gap = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) * T.R, NONE: Help = { find: () => null }, stay = (p: Vec3) => p;
const scene = (o: Partial<Scene> = {}): Scene => ({ me: ME, day: 0, hour: 12, asleep: false, foe: null, ...o });
const run = (P: People, sec: number, s: Scene, help = NONE, from = 100) => { for (let t = 0; t < sec; t += 0.05) P.step(0.05, 0.05, from + t, s, help, stay); };
/** 1人を仲間にする */
const befriend = async (P: People, f: Folk) => { await P.meet(f, 0); f.p.trust = 90; f.p.mood = 0.5; expect((await P.invite(f, 0)).ok).toBe(true); return f; };
beforeEach(() => { (globalThis as { indexedDB: IDBFactory }).indexedDB = new IDBFactory(); });

describe('人が暮らす所', () => {
  it('同じ所には、いつ来ても同じ人がいる。野営地は乾いた平らな陸', async () => {
    const s = await open(), all: string[] = []; for (const site of SITES.sites) { const d = toDir(site) as Vec3, a = new People(T, s), b = new People(T, s); a.around(d); b.around(d); b.around(d); expect(b.all.map(f => [f.key, f.p.name, ...f.home])).toEqual(a.all.map(f => [f.key, f.p.name, ...f.home])); for (const f of a.all) { const g = groundRadius(T, f.home); expect(g.water).toBeNull(); expect(gap(f.home, d)).toBeLessThan(6000); all.push(f.key); } }
    expect(all.length).toBeGreaterThan(3);
  });
  it('はじめて遊ぶときは、近くに1人いる。だれかに会ったあとは、足さない', async () => {
    const s = await open(); for (const site of SITES.sites.slice(0, 6)) { const d = toDir(site) as Vec3, P = new People(T, s); P.around(d); P.first(d, flat([0.2, 1, 0.1], d)); expect(Math.min(...[...P.camps().values()].map(h => gap(h, d))), site.name).toBeLessThan(350); }
    const P = new People(T, s); P.first(ME, LOOK); const n = P.all.length; await P.meet(P.all[0], 0); P.first(toDir(SITES.sites[2]) as Vec3, LOOK); expect(P.all.length).toBe(n);
  });
  it('暮らしている人は、野営地のまわりで過ごす。食べ物は自分で見つける', async () => { const P = new People(T, await open()); P.first(ME, LOOK); const f = P.all[0]; run(P, 300, scene({ me: unit(comb([f.home, 1], [flat([1, 0, 0], f.home), 60 / T.R])) })); expect(gap(f.d, f.home)).toBeLessThan(20); expect(f.p.kcal).toBeGreaterThan(300); });
});
describe('仲良くなる', () => {
  it('話すのは1日1回、食べ物をあげると減って信頼が上がる。食べ物でない物は渡せない', async () => {
    const s = await open(), P = new People(T, s); P.first(ME, LOOK); const f = P.all[0]; await give(s, { berries: 2, stone: 3 }); await P.meet(f, 0); const t0 = f.p.trust; expect(f.p.met).toBe(true); expect(await P.talk(f, 0)).toBeGreaterThan(0); expect(await P.talk(f, 0)).toBe(0); const t1 = f.p.trust; expect(t1).toBeGreaterThan(t0);
    expect(await P.give(f, 'berries', 0)).toBeGreaterThan(0); expect(s.bag.berries).toBe(1); expect(f.p.trust).toBeGreaterThan(t1); expect(await P.give(f, 'stone', 0)).toBeNull(); await P.give(f, 'berries', 0); expect(await P.give(f, 'berries', 0)).toBeNull(); expect(s.bag).toEqual({ stone: 3 });
  });
  it('信頼が足りないと断られる。足りれば仲間になり、開き直しても残る', async () => {
    const s = await open(), P = new People(T, s); P.first(ME, LOOK); const f = P.all[0]; await P.meet(f, 0); f.p.trust = 10; expect((await P.invite(f, 0)).ok).toBe(false); expect(f.p.role).toBe('wild'); await befriend(P, f); expect(P.camps().size).toBe(0);
    const Q = new People(T, await open()); expect(Q.mates.map(m => m.p.name)).toEqual([f.p.name]); expect(Q.mates[0].p.memories.at(-1)!.kind).toBe('joined'); expect(gap(Q.mates[0].d, f.d)).toBeLessThan(0.01);
  });
  it('いっしょに歩けるのは4人まで。待っていてもらうと、そこに残る', async () => {
    const s = await open(), P = new People(T, s); P.first(ME, LOOK); const o = P.all[0]; for (let i = 0; i < 5; i++) P.all.push({ ...o, key: `t#${i}`, p: structuredClone(o.p), d: ME, home: ME }); const l = P.all.slice(1); for (const f of l.slice(0, MAX_FOLLOW)) await befriend(P, f); await P.meet(l[4], 0); l[4].p.trust = 95; expect((await P.invite(l[4], 0)).ok).toBe(false);
    expect(await P.role(l[0], 'wait')).toBe(true); expect((await P.invite(l[4], 0)).ok).toBe(true); expect(await P.role(l[0], 'follow')).toBe(false); run(P, 20, scene({ me: unit(comb([ME, 1], [LOOK, 40 / T.R])) })); expect(gap(l[0].d, ME)).toBeLessThan(20); expect(gap(l[1].d, ME)).toBeGreaterThan(25);
  });
  it('保存できなければ、食べ物も信頼も変わらない', async () => { const s = await open(), P = new People(T, s); P.first(ME, LOOK); const f = P.all[0]; await give(s, { berries: 1 }); await P.meet(f, 0); const t = f.p.trust; (s as unknown as { keep: () => Promise<void> }).keep = () => Promise.reject(new Error('満杯')); await expect(P.give(f, 'berries', 0)).rejects.toThrow('満杯'); expect(f.p.trust).toBe(t); expect(s.bag.berries).toBe(1); });
});
describe('仲間の手伝い', () => {
  it('仲間の方を向いたときだけ、話すボタンの相手になる', async () => { const { P, f } = await mate(); f.d = unit(comb([ME, 1], [LOOK, 2 / T.R])); expect(P.near(ME, LOOK)).toBe(f); expect(P.near(ME, comb([LOOK, -1]))).toBeNull(); });
  const mate = async (brave = 1, rnd = () => 0.1) => { const s = await open(), P = new People(T, s, rnd); P.first(ME, LOOK); const f = await befriend(P, P.all[0]); f.p.traits.brave = brave; P.gather(ME, LOOK); return { s, P, f }; };
  it('ついて来て、近くで止まる。離れすぎたら、そばに現れる。眠る', async () => {
    const { P, f } = await mate(), to = unit(comb([ME, 1], [LOOK, 30 / T.R])); run(P, 12, scene({ me: to })); expect(gap(f.d, to)).toBeLessThan(4); expect(gap(f.d, to)).toBeGreaterThan(1.5); expect(f.speed).toBeLessThan(0.2);
    const far = unit(comb([ME, 1], [LOOK, 400 / T.R])); run(P, 0.2, scene({ me: far })); expect(gap(f.d, far)).toBeLessThan(5); f.p.energy = 10; for (let i = 0; i < 100; i++) P.step(0.1, 3, 200, scene({ me: far, asleep: true, hour: 23 }), NONE, stay); expect(f.p.doing).toBe('sleep'); expect(f.p.energy).toBeGreaterThan(50);
  });
  it('戦いでは、4秒に1度だけ石槍を投げる。しとめると信頼が上がる。遠い相手には投げない', async () => {
    const { P, f } = await mate(), hits: number[] = [], t = f.p.trust, foe = (m: number) => ({ d: unit(comb([ME, 1], [LOOK, m / T.R])), name: 'シカ', hit: (n: number) => { hits.push(n); return hits.length === 2; } }); run(P, 7, scene({ foe: foe(9) })); expect(hits.length).toBe(2); expect(hits[0]).toBeGreaterThanOrEqual(25); expect(f.p.trust).toBeGreaterThan(t); expect(f.p.memories.at(-1)!.kind).toBe('hunt'); expect(P.events.length).toBe(2);
    run(P, 6, scene({ foe: foe(60) }), NONE, 300); expect(hits.length).toBe(2);
  });
  it('臆病な人は、当てにくい', async () => { const { P } = await mate(0, () => 0.3); let n = 0; run(P, 30, scene({ foe: { d: unit(comb([ME, 1], [LOOK, 8 / T.R])), name: 'シカ', hit: () => { n++; return false; } } })); expect(n).toBe(0); });
  it('ときどき近くの物を集めてくれる', async () => { const { P } = await mate(); let n = 0; const help: Help = { find: () => ({ at: unit(comb([ME, 1], [LOOK, 7 / T.R])), take: async () => { n++; return '木の実×2'; } }) }; run(P, 200, scene(), help); await Promise.resolve(); expect(n).toBeGreaterThanOrEqual(2); expect(n).toBeLessThanOrEqual(6); });
});
describe('手のあいている住民', () => {
  it('ひまな人どうしは、歩み寄って向き合い、話すとさびしさがやわらぐ。火のそばにも座る。仕事があれば、仕事をする', async () => {
    let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const P = new People(T, await open(), rnd); P.first(ME, LOOK); const one = P.all[0], two = { ...one, key: 'z#2', p: structuredClone(one.p) }; P.all.splice(0, P.all.length, one, two); const at = (m: number) => unit(comb([ME, 1], [LOOK, m / T.R])); P.all.forEach((f, i) => { f.d = f.home = at(20 + i * 8); f.p.role = 'resident'; f.p.job = null; f.p.social = 20; f.p.think = i; f.p.id = 50 + i; f.p.energy = 90; f.p.kcal = 2000; });
    let met = false, sat = false; const fire = at(24), help: Help = { ...NONE, hearth: () => fire, needs: () => null }; for (let t = 0; t < 400; t += 0.05) { P.step(0.05, 0.05, 100 + t, scene({ me: at(-15) }), help, stay); if (P.all.every(f => f.face && 100 + t < f.animUntil) && gap(one.d, two.d) < 4) met = true; if (P.all.some(f => f.anim === 'Sit' && 100 + t < f.animUntil && gap(f.d, fire) < 2.5)) sat = true; }
    expect(met).toBe(true); expect(sat).toBe(true); expect(Math.min(one.p.social, two.p.social)).toBeGreaterThan(40); let asked = 0; one.p.job = 'gather'; run(P, 60, scene({ me: at(-15) }), { ...help, work: f => { if (f === one) asked++; return null; } }, 500); expect(asked).toBeGreaterThan(0);
  });
});
describe('記録', () => {
  it('控えに入り、戻せる。前の版の記録も読める。壊れた記録は受け取らない', async () => {
    const s = await open(), P = new People(T, s); await give(s, { stone: 1 }); expect(s.folk).toEqual([]); P.first(ME, LOOK); await befriend(P, P.all[0]); await P.save(true); const text = JSON.stringify(makeBackup(s.places, [...s.found.values()], null, new Date(), s.bagRecord, [...s.taken.values()])), b = parseBackup(text); expect(b.bag!.people).toHaveLength(1);
    (globalThis as { indexedDB: IDBFactory }).indexedDB = new IDBFactory(); const n = await open(); expect(await n.mergeBag(b.bag, [])).toBe(true); expect(new People(T, n).mates).toHaveLength(1);
    const f = s.folk[0]; expect(validFolk(f)).toBe(true); for (const bad of [{ ...f, lat: 200 }, { ...f, p: { ...f.p, trust: NaN } }, { ...f, p: { ...f.p, role: 'king' } }, { ...f, p: { ...f.p, name: 'あ'.repeat(50) } }, { ...f, p: { ...f.p, look: { skin: -1, hair: 0, cloth: 0 } } }, null]) expect(validFolk(bad)).toBe(false);
  });
  it('開き直しても、性格・腕前・仲のよさ・思い出・持ち物・生い立ち・自分で決めた仕事の印が残る', async () => {
    const s = await open(), P = new People(T, s); P.first(ME, LOOK); await befriend(P, P.all[0]); const p = P.all[0].p, mine = { skill: { dig: 0.42, farm: 0.3 }, rel: { 77: 55 }, bag: [['bow', 1], ['walnut', 3]], arm: 'spear', armWear: 2, water: 1.5, hp: 64, wear: { bow: 4 }, loose: { soil: 120 }, own: true, seen: 123456, trust: 66, mood: 0.4 }; Object.assign(p, mine); delete p.auto; P.all[0].p.role = 'resident';
    await P.save(true); const s2 = new WorldStore(); await s2.open(); const q = new People(T, s2).all[0].p; expect(q).toMatchObject(mine); expect(q.memories).toEqual(p.memories); for (const k of ['id', 'name', 'sex', 'age', 'look', 'traits', 'role'] as const) expect(q[k]).toEqual(p[k]); expect(q.auto).toBeUndefined();
  });
  it('控えを戻しても、今いる仲間は消えない', async () => { const s = await open(), P = new People(T, s); P.first(ME, LOOK); await befriend(P, P.all[0]); const old = { ...s.bagRecord!, items: { stone: 2 }, people: [] }; expect(await s.mergeBag(old, [])).toBe(true); expect(s.folk).toHaveLength(1); expect(s.bag.stone).toBe(2); });
});

describe('仲間に武器をわたす', () => {
  const foe = (m: number, hits: number[]) => ({ d: unit(comb([ME, 1], [LOOK, m / T.R])), name: 'シカ', hit: (n: number) => { hits.push(n); return false; } }), pal = async (rnd = () => 0.1) => { const s = await open(), P = new People(T, s, rnd); P.first(ME, LOOK); const f = await befriend(P, P.all[0]); P.gather(ME, LOOK); return { s, P, f }; };
  it('わたすと持ち物から減り、替えると前の武器が戻る。傷みもいっしょに戻る。開き直しても持っている', async () => {
    const { s, P, f } = await pal(); expect(await P.arm(f, 'bow')).toBe(false); await s.change(h => { Object.assign(h.items, { bow: 1, club: 1, arrow: 3 }); h.wear.bow = 30; h.held = 'bow'; return []; }); expect(await P.arm(f, 'arrow')).toBe(false); expect(await P.arm(f, 'bow')).toBe(true); expect(s.bag).toEqual({ club: 1, arrow: 3 }); expect(s.held).toBeNull();
    const again = new People(T, await open()); expect(again.mates[0].p.arm).toBe('bow'); const b = parseBackup(JSON.stringify(makeBackup([], [], null, new Date(0), s.bagRecord, []))); expect(b.bag!.people![0].p.arm).toBe('bow');
    expect(await P.arm(f, 'club')).toBe(true); expect(s.bag).toEqual({ bow: 1, arrow: 3 }); expect(s.wear.bow).toBe(30); expect(await P.arm(f, null)).toBe(true); expect(s.bag.club).toBe(1); expect(f.p.arm).toBeUndefined(); expect(await P.arm(f, null)).toBe(false); expect(validFolk({ ...s.folk[0], p: { ...s.folk[0].p, arm: 5 } })).toBe(false);
  });
  it('仲間でない人には、わたせない', async () => { const s = await open(), P = new People(T, s); P.first(ME, LOOK); await give(s, { bow: 1 }); expect(await P.arm(P.all[0], 'bow')).toBe(false); expect(s.bag.bow).toBe(1); });
  it('弓なら遠くから射る。こん棒なら走って近づき、何度もたたく。大槌は強いが遅い', async () => {
    const go = async (arm: string | null, m: number) => { const { s, P, f } = await pal(); if (arm) { await give(s, { [arm]: 1 }); await P.arm(f, arm); } const hits: number[] = [], x = foe(m, hits); run(P, 12, scene({ foe: x })); return { n: hits.length, max: Math.max(0, ...hits), gap: gap(f.d, x.d), shots: P.shots.map(o => o.item) }; };
    const none = await go(null, 23), bow = await go('bow', 23), club = await go('club', 14), hammer = await go('hammer', 14); expect(none.n).toBe(0); expect(bow.n).toBeGreaterThan(2); expect(bow.shots[0]).toBe('arrow'); expect(bow.gap).toBeGreaterThan(15); expect(club.gap).toBeLessThan(2.2); expect(club.n).toBeGreaterThan(4); expect(club.shots).toEqual([]); expect(hammer.n).toBeLessThan(club.n); expect(hammer.max).toBeGreaterThan(club.max);
  });
});
describe('建物をよけて歩く', () => {
  const F = (rot: number) => frameOf({ ...toGeo(ME), rot }), place = (f: ReturnType<typeof frameOf>, x: number, z: number): Vec3 => unit(comb([f.d, 1], [f.x, x / T.R], [f.z, z / T.R]));
  /** 住民を from に立たせ、to への用事を頼む。着くまでの秒数（着かなければ Infinity） */
  const trip = async (houses: House[], from: Vec3, to: Vec3, stop: number, o: { route?: boolean; tree?: Vec3; limit?: number } = {}) => {
    const y = new Yard(() => houses, T.R), P = new People(T, await open(), () => 0.5); P.around(ME); const f = P.all[0]; P.all = [f]; f.p.role = 'resident'; f.p.job = 'gather'; f.p.met = true; f.p.kcal = 1800; f.p.doing = 'idle'; f.d = from; f.home = from; if (o.route !== false) P.route = (a, b, s) => y.route(a, b, s);
    let done = Infinity, t = 0; f.task = { at: () => to, stop, speed: 1.9, until: 1e9, reach: () => { done = t; f.task = null; f.p.job = null; } };
    const push = (p: Vec3): Vec3 => { let d = unit(p); if (o.tree) { const q = comb([d, 1], [o.tree, -1]), g = Math.hypot(...q) * T.R; if (g < 0.6 && g > 1e-6) d = unit(comb([o.tree, 1], [q, 0.6 / g])); } return y.push(d, 0.3, false); };
    for (; t < (o.limit ?? 40) && done === Infinity; t += 0.05) P.step(0.05, 0.05, 100 + t, scene({ me: place(F(0), 30, 0) }), NONE, push); return done;
  };
  const cabin = (rot: number, stage = 25): House => ({ id: 1, kind: 'cabin', ...toGeo(ME), rot, stage });
  it('家の中から、どの向きの用事にも出られる。外から中の物にも行ける', async () => {
    for (const rot of [0, 37, 200]) { const f = F(rot); for (const [x, z] of [[0, 0], [0.9, -0.9], [-0.95, 0.9], [0.98, 0.98]]) for (let a = 0; a < 8; a++) { const to = place(f, Math.cos(a * 0.785) * 9, Math.sin(a * 0.785) * 9); expect(await trip([cabin(rot)], place(f, x, z), to, 1.1), `${rot} ${x},${z} ${a}`).toBeLessThan(25); expect(await trip([cabin(rot)], to, place(f, x * 0.6, z * 0.6), 0.5), `中へ ${rot} ${x},${z} ${a}`).toBeLessThan(25); } }
    expect(await trip([cabin(0)], place(F(0), 0, 0), place(F(0), 0, -9), 1.1, { route: false })).toBe(Infinity); // 前の歩き方では、出られなかった
  }, 60000);
  it('家のそばの物置や、家の中の物置にも行ける。作りかけの低い家や柵は、そのまま越える', async () => {
    const f = F(20), box = (x: number, z: number): House => ({ id: 2, kind: 'storage', ...toGeo(place(f, x, z)), rot: 20, items: {} });
    for (const [x, z] of [[-2.6, 0], [2.6, -1], [0, -2.7], [0.7, -0.8]]) for (const [a, b] of [[0, 0.3], [8, 0], [-8, 3], [0, -9]]) expect(await trip([cabin(20), box(x, z)], place(f, a, b), place(f, x, z), 1.3), `${x},${z} ← ${a},${b}`).toBeLessThan(25);
    const fence: House = { id: 3, kind: 'fence', ...toGeo(place(f, 0, 4)), rot: 20 }; expect(new Yard(() => [cabin(20, 3), fence], T.R).route(place(f, 0, 0), place(f, 0, -9), 1)).toEqual([]);
  }, 30000);
  it('木にまっすぐ当たっても、横へよけて着く', async () => { const f = F(0); expect(await trip([], place(f, 0, 0), place(f, 0, 9), 1, { tree: place(f, 0, 4) })).toBeLessThan(20); });
});
