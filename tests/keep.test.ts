import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it } from 'vitest';
import type { Vec3 } from '@et/sim/cubesphere';
import { speciesById } from '@et/game/catalog';
import { peopleForCell } from '@et/game/people';
import { Camp, HOUSES, isPen, roomOf, type House } from '../src/adventure/camp';
import { makeBeast } from '../src/adventure/beasts';
import { HOUR_MS, MAX_LED, PEN, catchable, fodderDays, setTrap, spOf } from '../src/adventure/keep';
import { DAY_MS } from '../src/adventure/nature';
import { VillageWork } from '../src/adventure/village';
import { PEN_GATE, Yard, frameOf } from '../src/adventure/yard';
import { comb, unit } from '../src/terrain/vec';
import { toGeo } from '../src/world/geo';
import { whatsAt } from '../src/world/trail';
import { makeBackup, parseBackup } from '../src/world/backup';
import { WorldStore } from '../src/world/store';
const P = { lat: 12, lon: 34 }, R = 6371000, open = async () => { const s = new WorldStore(); await s.open(); return s; }, give = (s: WorldStore, x: Record<string, number>) => s.change(h => { for (const [k, n] of Object.entries(x)) h.items[k] = (h.items[k] ?? 0) + n; return []; });
/** 囲いと、そこに入れた動物。rnd は決まった値 */
const farm = async (sp: string[], rnd = () => 0.99) => { const s = await open(), c = new Camp(s, rnd); await give(s, { ...HOUSES.pen.recipe.need as Record<string, number>, flake: 1 }); await give(s, { cord: sp.length }); expect(await c.raise('pen', P, 0)).toBe(true); for (const x of sp) { expect(await c.capture(x)).toBe(true); await c.intoPen(1); } return { s, c, pen: () => c.houses[0], day: (n: number) => { const o = []; for (let i = 0; i < n; i++) { c.clock.skew += DAY_MS; o.push(...c.keepAll(() => []).pen.flatMap(p => p.news)); } return o; } }; };
beforeEach(() => { (globalThis as { indexedDB: IDBFactory }).indexedDB = new IDBFactory(); });

describe('捕まえる', () => {
  it('弱った・よろけた・しゃがんで気づかれていない動物だけ。猛獣や大きすぎる動物は捕まえられない', () => {
    const o: Vec3 = [0, 0, 1], b = (id: string) => makeBeast(speciesById(id)!, o, [1, 0, 0], 0.3, false), r = b('rabbit'); expect(catchable(r, 0, false)).toBe(false); expect(catchable(r, 0, true)).toBe(true); r.mood = 'flee'; expect(catchable(r, 0, true)).toBe(false); r.stunUntil = 5; expect(catchable(r, 1, false)).toBe(true); expect(catchable(r, 6, false)).toBe(false); r.hp = 0.5 * r.sp.hp; expect(catchable(r, 6, false)).toBe(true); r.mood = 'dead'; expect(catchable(r, 6, true)).toBe(false);
    for (const id of ['tiger', 'lion', 'elephant']) { const s = speciesById(id); if (s) expect(catchable(b(id), 0, true), id).toBe(false); }
  });
  it('ひもが1本減り、3頭まで連れて歩ける。放せる。ひもが無ければ捕まえられない', async () => { const s = await open(), c = new Camp(s); expect(await c.capture('rabbit')).toBe(false); await give(s, { cord: 5 }); await Promise.all(Array.from({ length: 5 }, () => c.capture('rabbit'))); expect(c.led.length).toBe(MAX_LED); expect(new Set(c.led.map(k => k.id)).size).toBe(MAX_LED); expect(s.bag.cord).toBe(2); await c.letGo(c.led[0].id); expect(new Camp(await open()).led.length).toBe(2); });
});
describe('囲い', () => {
  it('6頭まで入る。連れ出せる。動物がいる間は片づけられない', async () => { const { s, c, pen } = await farm(Array(6).fill('rabbit')); await give(s, { cord: 1 }); await c.capture('deer'); expect(await c.intoPen(1)).toBe(0); expect(pen().herd!.length).toBe(PEN.capacity); expect(await c.outOfPen(1, pen().herd![0].id)).toBe(true); expect(c.led.length).toBe(2); expect(await c.intoPen(1)).toBe(1); expect(pen().herd!.length + c.led.length).toBe(7); expect(await c.tearDown(1)).toBe(false); });
  it('えさを毎日食べて、人になれる。食べない物は入れられない', async () => { const { s, c, pen, day } = await farm(['rabbit']); await give(s, { dry_grass: 12, raw_meat: 1 }); expect(await c.fodder(1, 'raw_meat')).toBe(0); expect(await c.fodder(1, 'dry_grass')).toBe(10); expect(s.bag.dry_grass).toBe(2); expect(fodderDays(pen())).toBe(10); const t = pen().herd![0].tame; day(4); expect(pen().items!.dry_grass).toBe(6); expect(pen().herd![0].tame).toBeCloseTo(t + 0.12, 6); });
  it('遊んでいる間、えさの無い日が3日続くと逃げる', async () => { const { pen, day } = await farm(['rabbit']); expect(day(2).map(e => e.type)).toEqual(['hungry', 'hungry']); expect(pen().herd!.length).toBe(1); expect(day(1).at(-1)!.type).toBe('escaped'); expect(pen().herd).toEqual([]); });
  it('留守の間は、えさの分だけ進み、逃げない。続けて調べても進まない', async () => { const { s, c, pen } = await farm(['rabbit', 'rabbit']); await give(s, { leaves: 0, dry_grass: 10 }); await c.fodder(1, 'dry_grass'); c.clock.skew += 20 * DAY_MS; c.keepAll(() => []); expect(pen().items!.dry_grass ?? 0).toBe(0); expect(pen().herd!.length).toBe(2); expect(pen().herd![0].hunger).toBe(0); const at = JSON.stringify(pen()); c.keepAll(() => []); expect(JSON.stringify(pen())).toBe(at); c.clock.skew -= 50 * DAY_MS; c.keepAll(() => []); expect(pen().herd!.length).toBe(2); });
  it('鳥は卵を産み、集められる。2頭いると子が生まれ、6頭で止まる', async () => {
    const { s, c, pen, day } = await farm(['guineafowl', 'guineafowl'], () => 0); await give(s, { berries: 40 }); for (let i = 0; i < 4; i++) await c.fodder(1, 'berries'); const ev = day(6); expect(ev.some(e => e.type === 'egg')).toBe(true); expect(ev.some(e => e.type === 'born')).toBe(true); expect(pen().herd!.length).toBe(6); expect(Math.max(...pen().herd!.map(k => k.gen))).toBeGreaterThan(1); expect(new Set(pen().herd!.map(k => k.id)).size).toBe(6);
    const n = pen().items!.egg; expect(await c.eggs(1)).toBe(n); expect(await c.eggs(1)).toBe(0); expect(s.bag.egg).toBe(n);
  });
  it('解体には石の刃がいる。1頭だけ減る', async () => { const { s, c, pen } = await farm(['deer', 'deer']), id = pen().herd![0].id; expect((await c.slaughter(1, id))!.items.length).toBeGreaterThan(0); expect(await c.slaughter(1, id)).toBeNull(); expect(s.bag.raw_meat).toBe(spOf({ sp: 'deer' }).yields.raw_meat); expect(pen().herd!.length).toBe(1); await s.change(h => { delete h.items.flake; return []; }); expect(await c.slaughter(1, pen().herd![0].id)).toBeNull(); });
  it('柵は通れず、正面の出入り口からは入れる。野生の動物は中に入れない', () => { const h = { id: 1, kind: 'pen' as const, ...P, rot: 40 }, y = new Yard(() => [h], R), f = frameOf(h), at = (x: number, z: number) => unit(comb([f.d, 1], [f.x, x / R], [f.z, z / R])), far = (d: Vec3) => Math.hypot(...comb([d, 1], [f.d, -1])) * R; const go = (x: number, z: number) => { let p = at(x, z); for (let i = 0; i < 80; i++) p = y.push(unit(comb([p, 1], [f.x, -x * 0.02 / R], [f.z, -z * 0.02 / R]))); return far(p); }; expect(PEN_GATE).toBeGreaterThan(0.2); expect(go(0, 5)).toBeLessThan(3); expect(go(5, 0)).toBeGreaterThan(3.2); expect(go(0, -5)).toBeGreaterThan(3.2); expect(y.blocked(at(0, 0))).toBe(true); expect(y.blocked(at(5, 0))).toBe(false); });
});
describe('わな', () => {
  it('まわりに捕まえられる動物がいるときだけかかる。1つのわなに1頭。連れて行くと、また使える', async () => {
    const s = await open(), c = new Camp(s, () => 0); await give(s, { ...HOUSES.trap.recipe.need as Record<string, number>, flake: 1 }); await c.raise('trap', P, 0); const w = (id: string) => ({ key: id, sp: speciesById(id)! }); c.clock.skew += 3 * HOUR_MS; expect(c.keepAll(() => []).trap).toEqual([]); c.clock.skew += HOUR_MS; expect(c.keepAll(() => [w('reindeer')]).trap).toEqual([]); c.clock.skew += HOUR_MS; expect(c.keepAll(() => [w('rabbit')]).trap.length).toBe(1); c.clock.skew += HOUR_MS; expect(c.keepAll(() => [w('rabbit')]).trap).toEqual([]);
    expect(await c.fromTrap(1)).toBe(true); expect(await c.fromTrap(1)).toBe(false); expect(c.led[0].sp).toBe('rabbit'); c.clock.skew += HOUR_MS; expect(c.keepAll(() => [w('rabbit')]).trap.length).toBe(1);
  });
  it('かかる割合は、1時間に1頭あたり4%', () => { let n = 0, x = 1; const rnd = () => { x = (x * 16807) % 2147483647; return x / 2147483647; }; for (let i = 0; i < 20000; i++) if (setTrap({ id: 1, kind: 'trap', ...P, rot: 0, tick: 0 }, HOUR_MS, () => [{ key: 'a', sp: speciesById('rabbit')! }, { key: 'b', sp: speciesById('rabbit')! }], rnd)) n++; expect(n / 20000).toBeGreaterThan(0.07); expect(n / 20000).toBeLessThan(0.09); });
});
describe('牧畜の仕事と記録', () => {
  it('住民が、物置のえさを囲いに入れ、卵を物置に入れる。数は増えも減りもしない', async () => {
    const { s, c, pen } = await farm(['guineafowl', 'guineafowl']); await give(s, { ...HOUSES.storage.recipe.need as Record<string, number>, berries: 20 }); await c.raise('storage', { lat: 12.0001, lon: 34 }, 0); await c.stow(2, 'berries', 20); await c.found('村', P); const v = new VillageWork(c, { stock: () => ({}) }, R, () => 0.1), p = structuredClone(peopleForCell(5, 1, 1, 1, () => true)[0] ?? peopleForCell(5, 2, 1, 1, () => true)[0] ?? peopleForCell(5, 3, 1, 1, () => true)[0]);
    pen().items = { egg: 3 }; const h = v.penJob()!; expect(h.id).toBe(1); await Promise.all([v.herd(p, 1, 2), v.herd(p, 1, 2)]); expect(c.houses[1].items!.egg).toBe(3); expect(pen().items!.egg).toBeUndefined(); expect((pen().items!.berries ?? 0) + (c.houses[1].items!.berries ?? 0)).toBe(20); expect(pen().items!.berries).toBeGreaterThanOrEqual(8); expect(v.penJob()).toBeNull();
  });
  it('控えに入り、戻せる。一覧に出る。壊れた記録は受け取らない', async () => {
    const { s, c } = await farm(['rabbit']); await give(s, { cord: 1 }); await c.capture('deer'); expect(whatsAt(s, P)).toContain('🐐 囲い'); const t = JSON.stringify(makeBackup([], [], null, new Date(), s.bagRecord, [])), b = parseBackup(t).bag!; expect(b.led!.length).toBe(1); expect(b.houses![0].herd!.length).toBe(1);
    for (const f of [(x: any) => { x.houses[0].herd[0].tame = 7; }, (x: any) => { x.led[0].sp = 5; }, (x: any) => { x.houses[0].herd = Array(9).fill(x.houses[0].herd[0]); }]) { const x = JSON.parse(t); f(x.bag); expect(() => parseBackup(JSON.stringify(x))).toThrow(); } const x = JSON.parse(t); x.bag.led[0].sp = 'dragon'; (globalThis as { indexedDB: IDBFactory }).indexedDB = new IDBFactory(); const n = await open(); await n.mergeBag(parseBackup(JSON.stringify(x)).bag, []); expect(new Camp(n).led).toEqual([]);
  });
});

describe('閉じた柵の中で飼う', () => {
  const F = frameOf({ ...P, rot: 25 }), at = (x: number, z: number): Vec3 => unit(comb([F.d, 1], [F.x, x / R], [F.z, z / R])), geo = (d: Vec3) => toGeo(d);
  /** 横 w 枚、たて h 枚の柵。skip 番目は作らない。gap：横の柵の間を少しあける */
  const ring = (w: number, h: number, skip = -1, gap = 0): House[] => { const L = 2.1 + gap, l: House[] = [], add = (x: number, z: number, rot: number) => l.push({ id: l.length + 1, kind: 'fence', ...geo(at(x, z)), rot }); for (const s of [-1, 1]) { for (let i = 0; i < w; i++) add((i - (w - 1) / 2) * L, s * h * L / 2, 25); for (let i = 0; i < h; i++) add(s * w * L / 2, (i - (h - 1) / 2) * L, 115); } return l.filter((_, i) => i !== skip); };
  it('閉じていれば中が分かる。1枚足りなければ閉じていない。端の少しのすき間は、閉じているとみなす', () => {
    const y = new Yard(() => ring(2, 2), R), o = y.fold(geo(at(0.5, 0.5)))!; expect(o).not.toBeNull(); expect(o.walls.length).toBe(8); expect(o.room).toBe(6); expect(y.inFold(o, at(-1, 1))).toBe(true); expect(y.inFold(o, at(4, 0))).toBe(false); expect(y.fold(geo(at(5, 0)))).toBeNull(); expect(y.toFold(o, at(3.2, 0))).toBeLessThan(1.6); expect(y.toFold(o, at(9, 0))).toBeGreaterThan(5);
    for (let k = 0; k < 8; k++) expect(new Yard(() => ring(2, 2, k), R).fold(geo(at(0, 0))), `${k}`).toBeNull(); expect(new Yard(() => ring(2, 2, -1, 0.3), R).fold(geo(at(0, 0)))).not.toBeNull(); expect(new Yard(() => ring(2, 2, -1, 1.2), R).fold(geo(at(0, 0)))).toBeNull(); expect(new Yard(() => ring(1, 1), R).fold(geo(at(0, 0)))!.room).toBeLessThan(3);
  });
  it('中に入れて、えさをやり、控えにも残る。閉じている柵は片づけられない', async () => {
    const s = await open(), c = new Camp(s, () => 0.99); await c.op(() => true, (_, __, p) => { p.push(...ring(2, 1)); }); const y = new Yard(() => c.houses, R), o = y.fold(geo(at(0, 0)))!; await give(s, { cord: 2, dry_grass: 9 }); await c.capture('rabbit'); await c.capture('deer'); expect(await c.intoPen(1)).toBe(0); expect(y.holds(c.houses[2])).toBe(false);
    expect(await c.usePen(1, { ...geo(y.middle(o)), room: o.room })).toBe(true); const h = () => c.houses[0]; expect(isPen(h())).toBe(true); expect(roomOf(h())).toBe(o.room); expect(await c.intoPen(1)).toBe(2); expect(c.led).toEqual([]); expect(await c.fodder(1, 'dry_grass')).toBe(9); expect(c.houses.every(x => y.holds(x))).toBe(true); expect(await c.tearDown(1)).toBeFalsy();
    const b = parseBackup(JSON.stringify(makeBackup([], [], null, new Date(0), s.bagRecord, []))); expect(b.bag!.houses![0].pen!.room).toBe(o.room); expect(b.bag!.houses![0].herd!.length).toBe(2); expect(new Camp(await open()).houses[0].herd!.length).toBe(2);
    c.clock.skew += DAY_MS; c.keepAll(() => []); expect(h().items!.dry_grass).toBeLessThan(9); for (const k of [...h().herd!]) expect(await c.outOfPen(1, k.id)).toBe(true); expect(y.holds(c.houses[2])).toBe(false);
  });
});
