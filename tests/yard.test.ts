import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it } from 'vitest';
import type { Vec3 } from '@et/sim/cubesphere';
import { CROPS } from '@et/game/village';
import { CABIN_LOGS, CABIN_STAGES, Camp, HOUSES, ROOF, type House } from '../src/adventure/camp';
import { CABIN_HALF, FENCE_HALF, Yard, frameOf, tooClose } from '../src/adventure/yard';
import { DAY_MS } from '../src/adventure/nature';
import { cropYield } from '../src/adventure/soil';
import { toGeo } from '../src/world/geo';
import { comb, unit } from '../src/terrain/vec';
import { WorldStore } from '../src/world/store';
import { makeBackup, parseBackup } from '../src/world/backup';
const R = 6371000, P = { lat: 12, lon: 34 }, open = async () => { const s = new WorldStore(); await s.open(); return s; }, give = (s: WorldStore, x: Record<string, number>) => s.change(h => { for (const [k, n] of Object.entries(x)) h.items[k] = (h.items[k] ?? 0) + n; return []; });
const gap = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) * R;
/** 建物から見て x（右）・z（正面）m の所 */
const at = (h: House, x: number, z: number): Vec3 => { const f = frameOf(h); return unit(comb([f.d, 1], [f.x, x / R], [f.z, z / R])); };
const house = (kind: House['kind'], o: Partial<House> = {}): House => ({ id: 1, kind, ...P, rot: 30, ...o });
/** 時刻を動かせる野営 */
const farmer = async () => { const s = await open(), c = new Camp(s); await give(s, { ...HOUSES.farm.recipe.need as Record<string, number>, flake: 1, berries: 10, bark_container: 1, water_bark: 2 }); expect(await c.raise('farm', P, 0)).toBe(true); return { s, c, id: c.houses[0].id, land: () => ({ tempC: 20, suit: 1 }), later: (d: number) => { c.clock.skew += d * DAY_MS; } }; };
beforeEach(() => { (globalThis as { indexedDB: IDBFactory }).indexedDB = new IDBFactory(); });

describe('物置', () => {
  it('しまう・出す。持っている数より多くは動かない。開き直しても残る', async () => {
    const s = await open(), c = new Camp(s); await give(s, { ...HOUSES.storage.recipe.need as Record<string, number>, flake: 1, stone: 5 }); expect(await c.raise('storage', P, 0)).toBe(true); const id = c.houses[0].id;
    expect(await c.stow(id, 'stone', 3)).toBe(3); expect(await c.stow(id, 'stone', 9)).toBe(2); expect(await c.stow(id, 'stone', 1)).toBe(0); expect(s.bag).toEqual({ flake: 1 }); const d = new Camp(await open()); expect(d.houses[0].items).toEqual({ stone: 5 }); expect(await c.stow(id, 'stone', -2)).toBe(2); expect(await c.stow(id, 'stone', -99)).toBe(3); expect(c.houses[0].items).toEqual({}); expect(s.bag.stone).toBe(5);
  });
  it('続けて押しても、数は増えも減りもしない', async () => { const s = await open(), c = new Camp(s); await give(s, { ...HOUSES.storage.recipe.need as Record<string, number>, flake: 1, stone: 4 }); await c.raise('storage', P, 0); await Promise.all(Array.from({ length: 9 }, (_, i) => c.stow(1, 'stone', i % 3 ? 1 : -1))); expect((s.bag.stone ?? 0) + (c.houses[0].items!.stone ?? 0)).toBe(4); });
  it('傷んだ道具と料理の栄養は、しまっても変わらない。片づけると中身が戻る', async () => {
    const s = await open(), c = new Camp(s), food = { kcal: 1, protein: 2, fat: 3, carb: 4, vitC: 5, water: 6 }; await give(s, { ...HOUSES.storage.recipe.need as Record<string, number>, flake: 1, stone_axe: 1, cooked_meat: 1 }); await s.change(h => { h.wear.stone_axe = 7; h.held = 'stone_axe'; h.dish.cooked_meat = food as never; return []; }); await c.raise('storage', P, 0); await c.stow(1, 'stone_axe', 1); await c.stow(1, 'cooked_meat', 1);
    expect(s.held).toBeNull(); expect(s.wear.stone_axe).toBe(7); expect(s.camp.dish.cooked_meat).toEqual(food); expect(await c.tearDown(1)).toBe(true); expect(s.bag.stone_axe).toBe(1); expect(s.bag.cooked_meat).toBe(1); expect(s.wear.stone_axe).toBe(7);
  });
});
describe('畑', () => {
  it('種が足りないと植えられない。その土地で育たない物も植えられない', async () => { const { s, c, id } = await farmer(); expect(await c.plant(id, 'berry', 0)).toBe(false); expect(await c.plant(id, 'fig', 1)).toBe(false); expect(s.bag.berries).toBe(10); expect(await c.plant(id, 'berry', 1)).toBe(true); expect(s.bag.berries).toBe(5); expect(await c.plant(id, 'berry', 1)).toBe(false); });
  it('水をやり続けると、決まった日数で実る。収穫して、また植えられる', async () => {
    const { s, c, id, land, later } = await farmer(); await c.plant(id, 'berry', 1); let d = 0; while (c.houses[0].crop!.growth < 1 && d < 20) { await give(s, { water_bark: 1 }); expect(await c.water(id)).toBe(true); later(0.5); c.grow(land); d += 0.5; } expect(d).toBeGreaterThanOrEqual(CROPS.berry.days / 1.25); expect(d).toBeLessThanOrEqual(CROPS.berry.days + 0.5);
    expect(await c.harvest(id)).toEqual({ item: 'berries', n: cropYield('berry') }); expect(await c.harvest(id)).toBeNull(); expect(s.bag.berries).toBe(5 + cropYield('berry')); expect(s.bag.bark_container).toBeGreaterThan(1); expect(await c.plant(id, 'berry', 1)).toBe(true);
  });
  it('乾くとゆっくり。閉じている間のぶんも進む。寒い土地では育たない。時計が戻っても壊れない', async () => {
    const { c, id, land, later } = await farmer(); await c.plant(id, 'berry', 1); later(3); c.grow(land); const g = c.houses[0].crop!.growth; expect(g).toBeGreaterThan(0.2); expect(g).toBeLessThan(0.6); expect(c.houses[0].crop!.moist).toBe(0); await c.save(); const d = new Camp(await open()); d.clock.skew += 30 * DAY_MS; d.grow(land); expect(d.houses[0].crop!.growth).toBe(1);
    later(5); c.grow(() => ({ tempC: 2, suit: 1 })); expect(c.houses[0].crop!.growth).toBe(g); later(-9); c.grow(land); expect(c.houses[0].crop!.growth).toBe(g); later(0.1); c.grow(land); expect(c.houses[0].crop!.growth).toBeGreaterThan(g);
  });
});
describe('柵と壁', () => {
  it('柵は人も動物も通れない。跳んでいる間は越えられる', () => { const f = house('fence'), y = new Yard(() => [f], R), p = at(f, 0.3, 0.1); expect(gap(y.push(p), at(f, 0.3, 0.38))).toBeLessThan(0.01); expect(y.push(p, 0.3, false)).toBe(p); expect(y.blocked(p)).toBe(true); expect(y.blocked(at(f, 0, 2))).toBe(false); expect(y.push(at(f, 0, 2))).toEqual(at(f, 0, 2)); });
  it('柵の端が、近くの柵の端にぴったり付く', () => { const f = house('fence'), y = new Yard(() => [f], R), F = frameOf(f), side = F.z, c = at(f, FENCE_HALF + 0.4, FENCE_HALF + 0.3), s = y.snap(c, side); expect(gap(s, at(f, FENCE_HALF, FENCE_HALF))).toBeLessThan(0.01); const far = at(f, 9, 0); expect(y.snap(far, side)).toBe(far); });
  it('丸太の家：戸口からは入れて、壁は通れない。動物は中へ入れない', () => {
    const c = house('cabin', { stage: CABIN_STAGES }), y = new Yard(() => [c], R); let p = at(c, 0, 4); for (let i = 0; i < 90; i++) p = y.push(unit(comb([p, 1], [frameOf(c).z, -0.08 / R]))); expect(y.home(p)?.id).toBe(1); expect(gap(p, at(c, 0, -(CABIN_HALF - 0.47)))).toBeLessThan(0.05);
    p = at(c, 4, 0); for (let i = 0; i < 90; i++) p = y.push(unit(comb([p, 1], [frameOf(c).x, -0.08 / R]))); expect(y.home(p)).toBeNull(); expect(gap(p, at(c, CABIN_HALF + 0.47, 0))).toBeLessThan(0.05); expect(y.blocked(at(c, 0, 0))).toBe(true); expect(new Yard(() => [house('cabin', { stage: 4 })], R).push(at(c, 0, 1.4))).toEqual(at(c, 0, 1.4)); expect(new Yard(() => [house('cabin', { stage: 24 })], R).home(at(c, 0, 0))).toBeNull();
  });
  it('重ねて建てられない。寝床は家の中に置ける', () => { const c = house('cabin', { stage: CABIN_STAGES }), y = new Yard(() => [c], R); expect(tooClose('bed', at(c, 0, 0), [c], [], y, R)).toBe(false); expect(tooClose('bed', at(c, 1.4, 0), [c], [], y, R)).toBe(true); expect(tooClose('farm', at(c, 2, 0), [c], [], y, R)).toBe(true); expect(tooClose('farm', at(c, 5, 0), [c], [], y, R)).toBe(false); expect(tooClose('farm', at(c, 5, 0), [c], [at(c, 5, 1)], y, R)).toBe(true); });
});
describe('丸太の家', () => {
  it('丸太を1本ずつ24本積み、屋根をふくとでき上がる。続けて押しても丸太は1本ずつ減る', async () => {
    const s = await open(), c = new Camp(s); expect(await c.raise('cabin', P, 0)).toBe(false); await give(s, { log: 23 }); expect(await c.raise('cabin', P, 0)).toBe(true); await Promise.all(Array.from({ length: 30 }, () => c.stack(1))); expect(c.houses[0].stage).toBe(23); expect(s.bag.log).toBeUndefined(); await give(s, { log: 1 }); await c.stack(1); expect(c.houses[0].stage).toBe(CABIN_LOGS); expect(await c.stack(1)).toBe(false); await give(s, ROOF as Record<string, number>); expect(await c.stack(1)).toBe(true); expect(c.houses[0].stage).toBe(CABIN_STAGES); expect(await c.stack(1)).toBe(false);
    await c.tearDown(1); expect(s.bag).toEqual({ log: 12 });
  });
});
describe('記録', () => {
  it('控えに入り、戻せる。壊れた記録は受け取らない', async () => {
    const { s, c, id } = await farmer(); await c.plant(id, 'berry', 1); await give(s, { log: 1, ...HOUSES.storage.recipe.need as Record<string, number>, stone: 2 }); await c.raise('cabin', { lat: 12.1, lon: 34 }, 5); await c.raise('storage', { lat: 12.2, lon: 34 }, 5); await c.stow(3, 'stone', 2); const b = makeBackup([], [], null, new Date(), s.bagRecord, []), text = JSON.stringify(b);
    (globalThis as { indexedDB: IDBFactory }).indexedDB = new IDBFactory(); const n = await open(); expect(await n.mergeBag(parseBackup(text).bag, [])).toBe(true); expect(new Camp(n).houses).toEqual(c.houses);
    for (const bad of [{ stage: 99 }, { items: { stone: -1 } }, { crop: { kind: 'berry', growth: 5, moist: 0, at: 0 } }, { kind: 'castle' }]) { const x = JSON.parse(text); Object.assign(x.bag.houses[0], bad); expect(() => parseBackup(JSON.stringify(x))).toThrow(); }
  });
  it('建物が何百あっても、近くの建物にぶつかる結果は、1つずつ調べたときと同じ', () => {
    let k = 5; const rnd = () => (k = k * 16807 % 2147483647) / 2147483647, base = house('fence'), kinds = ['fence', 'storage', 'cabin', 'furnace'] as const, l = Array.from({ length: 300 }, (_, i) => { const d = at(base, (rnd() - 0.5) * 120, (rnd() - 0.5) * 120), g = toGeo(d); return house(kinds[i % 4], { id: i + 1, lat: g.lat, lon: g.lon, rot: rnd() * 360, stage: CABIN_STAGES }); }), all = new Yard(() => l, R);
    for (let i = 0; i < 400; i++) { const d = at(base, (rnd() - 0.5) * 120, (rnd() - 0.5) * 120); let e = d, hit = false; for (const h of l) { const y = new Yard(() => [h], R); e = y.push(e); hit ||= y.blocked(d); } expect(gap(all.push(d), e)).toBeLessThan(0.001); expect(all.blocked(d)).toBe(hit); }
  });
});
