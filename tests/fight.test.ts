import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it } from 'vitest';
import type { Vec3 } from '@et/sim/cubesphere';
import { ALL_SPECIES } from '@et/game/catalog';
import { ITEMS } from '@et/game/data';
import { fighter, makeBeast, stepBeast, strike, territory, type Beast, type Person } from '../src/adventure/beasts';
import { blowFor, butcher, hitChance, lockFor, pickUp, shootItem, throwItem } from '../src/adventure/hunt';
import { TOOLS_TO_MAKE, craft, hold, holdable } from '../src/adventure/craft';
import { useful } from '../src/adventure/uses';
import { ORDER, WEAPONS, WEAPON_RECIPES, nextWeapon } from '../src/adventure/weapons';
import { WorldStore } from '../src/world/store';
import { makeBackup, parseBackup } from '../src/world/backup';
import { comb, unit } from '../src/terrain/vec';
const R = 6371000, O: Vec3 = [0, 0, 1], at = (x: number, y = 0): Vec3 => unit([x / R, y / R, 1]), gap = (a: Vec3, b: Vec3) => Math.hypot(...comb([a, 1], [b, -1])) * R;
const LION = fighter('A00007')!, DEER = fighter('A00003')!, WOLF = fighter('A00041')!, half = () => 0.5, dry = () => false;
const who = (d: Vec3, o: Partial<Person> = {}): Person => ({ dir: d, crouch: false, running: false, safe: false, air: 0, ...o });
const run = (b: Beast, sec: number, p: (t: number) => Person, from = 0) => { const ev: string[] = []; let hurt = 0; for (let t = from; t < from + sec; t += 1 / 30) for (const e of stepBeast(b, 1 / 30, t, p(t), R, dry, half)) { ev.push(e.type); if (e.type === 'attack') hurt += e.damage; } return { ev, hurt }; };

describe('動物の動き', () => {
  it('戦えるのは野生の陸の動物だけ。家畜・ペット・鳥・海の動物は対象にしない', () => { for (const s of ALL_SPECIES) if (['domestic', 'fly', 'sea', 'tiny'].includes(s.profile.move)) expect(fighter(s.atlasId)).toBeNull(); expect(fighter('A00077')).toBeNull(); expect(fighter('A00078')).toBeNull(); expect(LION.attack).toBe(40); expect(fighter('なし')).toBeNull(); });
  it('シカは近づくと逃げる。しゃがんで背後から近づくと気づかない', () => {
    const a = makeBeast(DEER, O, [1, 0, 0], 0.4, false); run(a, 4, () => who(at(10))); expect(gap(a.d, at(10))).toBeGreaterThan(18);
    const b = makeBeast(DEER, O, [1, 0, 0], 0.4, false); run(b, 2, () => who(at(-8), { crouch: true })); expect(b.mood).not.toBe('flee'); expect(gap(b.d, O)).toBeLessThan(5);
  });
  it('ライオンはなわばりで威嚇し、離れないと襲う。すぐ離れれば襲わない', () => {
    const near = at(territory(LION) * 0.5), a = makeBeast(LION, O, [1, 0, 0], 0.7, false), r = run(a, 12, () => who(near)); expect(r.ev[0]).toBe('warn'); expect(r.ev).toContain('attack'); expect(r.hurt).toBeGreaterThan(5);
    const b = makeBeast(LION, O, [1, 0, 0], 0.7, false), q = run(b, 12, t => who(t < 3 ? near : at(120))); expect(q.ev).toEqual(['warn']); expect(b.mood).not.toBe('charge');
  });
  it('おなかをすかせたオオカミは忍び寄って襲う', () => { const b = makeBeast(WOLF, O, [1, 0, 0], 0.5, true), r = run(b, 30, () => who(at(35))); expect(r.ev[0]).toBe('stalk'); expect(r.ev).toContain('attack'); });
  it('かみつきは、跳ぶとよけられる。水の中や倒れているときは襲われない', () => {
    const b = makeBeast(LION, O, [1, 0, 0], 0.7, false); b.angryUntil = 99; const r = run(b, 6, () => who(at(2), { air: 0.8 })); expect(r.ev).toContain('miss'); expect(r.hurt).toBe(0);
    const c = makeBeast(LION, O, [1, 0, 0], 0.7, true); c.angryUntil = 99; expect(run(c, 8, () => who(at(2), { safe: true })).ev).toEqual([]);
  });
  it('水には入らない', () => { const b = makeBeast(DEER, O, [1, 0, 0], 0.4, false), wet = (d: Vec3) => d[0] * R > 6; let max = 0; for (let t = 0; t < 20; t += 1 / 30) { stepBeast(b, 1 / 30, t, who(at(-8)), R, wet, Math.random); max = Math.max(max, b.d[0] * R); } expect(max).toBeLessThanOrEqual(6.001); });
  it('当てると体力が減り、反撃する動物は怒り、逃げる動物は逃げる。倒した動物はもう動かない', () => {
    const b = makeBeast(LION, O, [1, 0, 0], 0.7, false); expect(strike(b, 8, 1)).toBe(false); expect(b.hp).toBe(LION.hp - 8); expect(b.angryUntil).toBeGreaterThan(1); const d = makeBeast(DEER, O, [1, 0, 0], 0.4, false); strike(d, 2, 1); expect(d.mood).toBe('flee');
    expect(strike(d, 999, 2)).toBe(true); const p = d.d; run(d, 3, () => who(at(1)), 3); expect(d.d).toEqual(p); expect(strike(d, 5, 3)).toBe(false);
  });
  it('どの種も、長く動かしても値がこわれない', () => { for (const s of ALL_SPECIES) { const f = fighter(s.atlasId); if (!f) continue; const b = makeBeast(f, O, [1, 0, 0], 0.5, true); for (let t = 0; t < 12; t += 0.1) stepBeast(b, 0.1, t, who(at(6 + Math.sin(t) * 5, t)), R, dry, Math.random); expect(b.d.every(Number.isFinite) && b.h.every(Number.isFinite) && Math.abs(Math.hypot(...b.d) - 1) < 1e-9).toBe(true); } });
});
describe('武器と解体', () => {
  beforeEach(() => { (globalThis as { indexedDB: IDBFactory }).indexedDB = new IDBFactory(); });
  const open = async () => { const s = new WorldStore(); await s.open(); return s; }, P = { lat: 1, lon: 2 };
  it('石槍は近くで突き、離れると投げる。素手は近くだけ', () => { expect(blowFor('spear', 2)!.kind).toBe('melee'); expect(blowFor('spear', 12)).toMatchObject({ kind: 'throw', damage: 30 }); expect(blowFor('spear', 19)).toBeNull(); expect(blowFor('stone', 1)!.kind).toBe('throw'); expect(blowFor(null, 1)).toMatchObject({ kind: 'melee', damage: 2 }); expect(blowFor(null, 3)).toBeNull(); expect(hitChance(5, 0)).toBe(0.98); expect(hitChance(18, 5)).toBeLessThan(0.7); });
  it('投げた槍は地面に残り、開き直しても拾える。数は増えも減りもしない', async () => {
    const s = await open(); await s.change(h => { h.items.spear = 1; return []; }); await hold(s, 'spear'); expect(await throwItem(s, 'spear', P)).toEqual({ ok: true, broke: false }); expect(s.bag.spear).toBeUndefined(); expect(s.held).toBeNull(); expect((await throwItem(s, 'spear', P)).ok).toBe(false);
    const b = await open(); expect(b.thrown).toEqual([{ item: 'spear', ...P }]); const c = parseBackup(JSON.stringify(makeBackup([], [], null, new Date(0), b.bagRecord, []))); expect(c.bag!.thrown!.length).toBe(1);
    const r = await Promise.all([pickUp(b, b.thrown[0]), pickUp(b, b.thrown[0])]); expect(r.filter(Boolean).length).toBe(1); expect(b.bag.spear).toBe(1); expect(b.thrown).toEqual([]); expect(b.held).toBe('spear');
  });
  it('使い切った槍は折れて、地面に残らない', async () => { const s = await open(); await s.change(h => { h.items.spear = 1; h.wear.spear = ITEMS.spear.durability! - 1; return []; }); expect(await throwItem(s, 'spear', P)).toEqual({ ok: true, broke: true }); expect(s.thrown).toEqual([]); expect(s.bag.spear).toBeUndefined(); });
  it('解体には刃物が要る。肉と毛皮と骨が、カタログの量だけ取れる', async () => { const s = await open(); expect(await butcher(s, DEER)).toBeNull(); expect(s.bag).toEqual({}); await s.change(h => { h.items.flake = 1; return []; }); const g = (await butcher(s, DEER))!; expect(Object.fromEntries(g.items)).toEqual(DEER.yields); expect(s.bag.raw_meat).toBe(DEER.yields.raw_meat); expect(s.wear.flake).toBe(2); });
});

describe('武器を増やす', () => {
  beforeEach(() => { (globalThis as { indexedDB: IDBFactory }).indexedDB = new IDBFactory(); });
  const open = async () => { const s = new WorldStore(); await s.open(); return s; }, P = { lat: 1, lon: 2 }, give = (s: WorldStore, x: Record<string, number>) => s.change(h => { Object.assign(h.items, x); return []; });
  it('どの武器も、拾える材料から作れて、持てる。強さと届く距離は、武器ごとにちがう', async () => {
    const s = await open(); for (const r of WEAPON_RECIPES) { expect(TOOLS_TO_MAKE).toContain(r); for (const i of [...Object.keys(r.need), ...(r.tools ?? [])]) expect(['branch', 'stone', 'cord', 'flake', 'bone'], i).toContain(i); await give(s, { branch: 5, stone: 5, cord: 5, flake: 5, bone: 5 }); const n = s.bag[r.out] ?? 0; expect((await craft(s, r)).ok).toBe(true); expect(s.bag[r.out]).toBe(n + r.n); expect(useful(r.out)).toBe(true); }
    expect(s.found.has('')).toBe(false); expect(holdable('arrow')).toBe(false); for (const w of Object.keys(WEAPONS)) { expect(holdable(w)).toBe(true); expect(ORDER).toContain(w); } expect(new Set(Object.keys(WEAPONS).map(w => `${ITEMS[w as 'spear'].tool!.damage}/${WEAPONS[w].shoot?.damage}/${WEAPONS[w].sec}`)).size).toBe(Object.keys(WEAPONS).length);
    const b = parseBackup(JSON.stringify(makeBackup([], [], null, new Date(0), s.bagRecord, []))); expect(b.bag!.items.bow).toBe(1); expect((await open()).bag.arrow).toBe(4);
  });
  it('弓は40 m まで届き、矢が無いと射れない。すぐそばなら、弓でたたく', () => { expect(blowFor('bow', 39, { arrow: 1 })).toMatchObject({ kind: 'throw', ammo: 'arrow', damage: 27 }); expect(blowFor('bow', 41, { arrow: 1 })).toBeNull(); expect(blowFor('bow', 20, {})!.kind).toBe('empty'); expect(blowFor('bow', 1, {})!.kind).toBe('melee'); expect(blowFor('hammer', 2)!.damage).toBe(40); expect(blowFor('throw_stick', 1)!.kind).toBe('melee'); expect(blowFor('throw_stick', 15)!.ammo).toBe('throw_stick'); expect(lockFor('bow')).toBeGreaterThan(40); expect(lockFor('spear')).toBe(24); });
  it('射ると矢が1本減り、弓も傷む。落ちた矢は拾える。5回目に折れる', async () => {
    const s = await open(); await give(s, { bow: 1, arrow: 2 }); await hold(s, 'bow'); let lost = 0; for (let i = 0; i < 5; i++) { const x = await shootItem(s, 'bow', P); expect(x.ok).toBe(true); if (x.lost) lost++; else expect(await pickUp(s, s.thrown[0])).toBe(true); expect(s.held).toBe('bow'); } expect(lost).toBe(1); expect(s.bag.arrow).toBe(1); expect(s.wear.bow).toBe(5);
    await shootItem(s, 'bow', P); expect(s.bag.arrow).toBeUndefined(); expect((await shootItem(s, 'bow', P)).ok).toBe(false); await give(s, { throw_stick: 1, stone: 1, sling: 1 }); expect((await shootItem(s, 'throw_stick', P)).ok).toBe(true); expect(s.bag.throw_stick).toBeUndefined(); expect((await shootItem(s, 'sling', P)).ok).toBe(true); expect(s.thrown.map(t => t.item)).toEqual(['arrow', 'throw_stick', 'stone']);
  });
  it('持ちかえ：素手と、持っている武器を順に回る', () => { const b = { bow: 1, spear: 1, arrow: 9, flake: 2 }; expect(nextWeapon(b, null, 1)).toBe('spear'); expect(nextWeapon(b, 'spear', 1)).toBe('bow'); expect(nextWeapon(b, 'bow', 1)).toBeNull(); expect(nextWeapon(b, null, -1)).toBe('bow'); expect(nextWeapon(b, 'flake', 1)).toBe('spear'); expect(nextWeapon({}, null, 1)).toBeNull(); });
});
