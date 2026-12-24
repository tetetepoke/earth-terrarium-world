import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it } from 'vitest';
import { ITEMS } from '@et/game/data';
import { DISHES } from '@et/game/cooking';
import { HOUSES, dayWarmth, hourAt, sunDir, type Around, type BodyState, Camp, FIRE_RECIPE, WAYS, cookProblem, cookables, eatInto, freshBody, tickBody } from '../src/adventure/camp';
import { TOOLS_TO_MAKE, craft, guard, warmth, wear } from '../src/adventure/craft';
import { toDir } from '../src/world/geo';
import { WorldStore } from '../src/world/store';
import { makeBackup, parseBackup } from '../src/world/backup';
const open = async () => { const s = new WorldStore(); await s.open(); return s; }, give = (s: WorldStore, x: Record<string, number>) => s.change(h => { for (const [k, n] of Object.entries(x)) h.items[k] = (h.items[k] ?? 0) + n; return []; }), P = { lat: 3, lon: 4 };
const WARM: Around = { airC: 26, fireHeat: 0, bed: false, shelter: false, clothing: 0 };
const grill = WAYS.find(m => m.id === 'grill')!, skewer = WAYS.find(m => m.id === 'skewer')!, bake = WAYS.find(m => m.id === 'stone_bake')!;
beforeEach(() => { (globalThis as { indexedDB: IDBFactory }).indexedDB = new IDBFactory(); });

describe('体', () => {
  it('歩き続けると、満腹から空まで約50分。走ると早い', () => { const t = (a: 'walk' | 'run') => { const b = { ...freshBody(), kcal: 2500, water: 3 }; let s = 0; while (b.kcal > 0) { b.water = 3; b.temp = 37; tickBody(b, 1, a, WARM, true); s++; } return s / 60; }; expect(t('walk')).toBeCloseTo(52, 0); expect(t('run')).toBeLessThan(31); });
  it('休むと体力が戻る。おなかが空・水が空・襲われた直後は戻らない', () => { const run = (o: object, calm = true) => { const b = { ...freshBody(), hp: 50, ...o }; for (let i = 0; i < 60; i++) tickBody(b, 1, 'rest', WARM, calm); return b.hp; }; expect(run({})).toBeGreaterThan(60); expect(run({}, false)).toBe(50); expect(run({ kcal: 0 })).toBeLessThan(50); expect(run({ water: 0 })).toBeLessThan(50); expect(run({ sick: 99 })).toBeLessThan(50); });
  it('食べると、おなかと体力が戻る。上限を超えない', () => { const b = { ...freshBody(), hp: 40, kcal: 500 }; eatInto(b, ITEMS.cooked_meat.food!, false); expect(b.kcal).toBe(500 + ITEMS.cooked_meat.food!.kcal); expect(b.hp).toBeCloseTo(40 + ITEMS.cooked_meat.food!.kcal * 0.06); for (let i = 0; i < 20; i++) eatInto(b, ITEMS.cooked_meat.food!, false); expect(b).toMatchObject({ hp: 100, kcal: 2500, protein: 1 }); });
});
describe('焚き火と料理', () => {
  it('材料で焚き火を作り、火きり棒で火をつける。開き直しても残る', async () => {
    const s = await open(), c = new Camp(s, () => 0.1); expect(await c.build(P)).toBe(false); await give(s, { ...FIRE_RECIPE.need as Record<string, number>, stone: 4 }); expect(await c.build(P)).toBe(true); expect(s.bag).toEqual({ stone: 1 });
    const id = c.fires[0].id; expect(await c.ignite(id)).toBe('no_drill'); await give(s, { hand_drill: 1, dry_branch: 1 }); expect(await c.ignite(id)).toBe('lit'); expect(s.wear.hand_drill).toBe(1); expect(await c.feed(id)).toBe(true); expect(await c.feed(id)).toBe(false);
    const d = new Camp(await open()); expect(d.fires).toEqual([{ id, ...P, lit: true, fuel: 160 }]); let out = 0; for (let i = 0; i < 170; i++) out += d.tick(1, 'rest', WARM, true).length; expect(out).toBe(1); expect(d.fires[0]).toMatchObject({ lit: false, fuel: 0 });
  });
  it('燃えつきた炉は、枯れ草がないとつかない。運が悪いと煙だけ', async () => { const s = await open(), c = new Camp(s, () => 0.9); await give(s, { ...FIRE_RECIPE.need as Record<string, number>, hand_drill: 1 }); await c.build(P); c.fires[0].fuel = 0; expect(await c.ignite(1)).toBe('no_grass'); await give(s, { dry_grass: 1 }); expect(await c.ignite(1)).toBe('smoke'); expect(c.fires[0].lit).toBe(false); expect(s.bag.dry_grass).toBeUndefined(); });
  it('肉を焼くと、焼いた肉になって発見に残る。材料は必要な分だけ減る', async () => {
    const s = await open(), c = new Camp(s); await give(s, { raw_meat: 3, branch: 1 }); expect(await c.cook(['raw_meat'], grill)).toEqual({ dish: 'cooked_meat', found: true }); expect(await c.cook(['raw_meat', 'raw_meat'], skewer)).toEqual({ dish: 'meat_skewer', found: true }); expect(s.bag).toEqual({ cooked_meat: 1, meat_skewer: 1 }); expect(await c.cook(['raw_meat'], grill)).toBeNull();
    expect(c.foodOf('cooked_meat')!.kcal).toBeGreaterThan(250); expect(cookProblem({ raw_meat: 1 }, ['raw_meat'], bake)).toBe('石がいります'); expect(cookProblem({ stone: 1 }, ['stone'], grill)).not.toBeNull();
  });
  it('同時に押しても、材料より多くは作れない', async () => { const s = await open(), c = new Camp(s); await give(s, { raw_meat: 2 }); const r = await Promise.all([1, 2, 3, 4].map(() => c.cook(['raw_meat'], grill))); expect(r.filter(Boolean).length).toBe(2); expect(s.bag).toEqual({ cooked_meat: 2 }); });
  it('どの料理も、材料がそろえば一覧に出て、栄養がある', () => { for (const d of DISHES) { const have = { ...Object.fromEntries(Object.entries(d.ingredients)), stone: 1, branch: 1 } as Record<string, number>; expect(cookables(have).some(x => x.dish === d.id)).toBe(true); expect(ITEMS[d.id].food!.kcal).toBeGreaterThan(0); } expect(cookables({})).toEqual([]); });
  it('食べると1つ減る。生肉はおなかをこわすことがある。水は入れ物が残る', async () => {
    const s = await open(), lucky = new Camp(s, () => 0.99), bad = new Camp(s, () => 0); await give(s, { raw_meat: 2, bark_container: 1 }); expect(await lucky.eat('raw_meat')).toBe('ok'); expect(await bad.eat('raw_meat')).toBe('sick'); expect(bad.body.sick).toBe(240); expect(await bad.eat('raw_meat')).toBeNull(); expect(await bad.eat('stone')).toBeNull();
    expect(await lucky.fill()).toBe(true); expect(await lucky.fill()).toBe(false); lucky.body.water = 1; await lucky.eat('water_bark'); expect(lucky.body.water).toBeCloseTo(2); expect(s.bag).toEqual({ bark_container: 1 }); await lucky.drink(); expect(lucky.body.water).toBeCloseTo(2.5);
  });
  it('体・焚き火・料理の栄養は保存され、控えにも入る。前の版の記録も読める', async () => {
    const s = await open(), c = new Camp(s); await give(s, { ...FIRE_RECIPE.need as Record<string, number>, raw_meat: 1 }); await c.build(P); await c.cook(['raw_meat'], grill); c.body.hp = 33; await c.save(); const t = await open(); expect(new Camp(t).body.hp).toBe(33); expect(t.camp.dish.cooked_meat.kcal).toBeGreaterThan(0);
    const json = JSON.stringify(makeBackup([], [], null, new Date(0), t.bagRecord, [])), b = parseBackup(json); expect(b.bag!.fires!.length).toBe(1); const old = JSON.parse(json); for (const k of ['body', 'fires', 'dish', 'thrown']) delete old.bag[k]; expect(parseBackup(JSON.stringify(old)).bag).not.toBeNull(); const ng = JSON.parse(json); ng.bag.body.hp = 'x'; expect(() => parseBackup(JSON.stringify(ng))).toThrow();
  });
  it('気を失ったあとは、動ける状態に戻る', async () => { const s = await open(), c = new Camp(s); Object.assign(c.body, { hp: 0, kcal: 0, water: 0, sick: 50 }); await c.recover(); expect(c.body).toMatchObject({ hp: 100, kcal: 800, water: 1.5, sick: 0 }); });
});

describe('昼と夜', () => {
  it('太陽は東から昇り、経度ごとに時刻が違う。真昼がいちばん高い', () => {
    const up = (min: number, lat: number, lon: number) => { const s = sunDir(min), d = toDir({ lat, lon }); return s[0] * d[0] + s[1] * d[1] + s[2] * d[2]; };
    expect(up(720, 0, 0)).toBeCloseTo(1); expect(up(0, 0, 0)).toBeCloseTo(-1); expect(up(360, 0, 0)).toBeCloseTo(0); expect(up(420, 0, 0)).toBeGreaterThan(0); expect(up(360, 0, 30)).toBeGreaterThan(0); expect(up(360, 0, -30)).toBeLessThan(0);
    expect(hourAt(720, 90)).toBe(18); expect(hourAt(0, -90)).toBe(18); for (const lon of [-170, -20, 60, 179]) for (const min of [0, 500, 4000]) { const h = hourAt(min, lon); expect(up(min, 20, lon)).toBeCloseTo(Math.cos((h - 12) / 12 * Math.PI) * Math.cos(20 * Math.PI / 180), 6); }
    expect(dayWarmth(14, 0.5)).toBeCloseTo(4.5); expect(dayWarmth(2, 0.5)).toBeCloseTo(-4.5);
  });
  it('はじめは降りた所の朝9時。時刻は保存されて続く', async () => { const s = await open(), c = new Camp(s); c.begin(133); expect(hourAt(c.clock.min, 133)).toBeCloseTo(9); for (let i = 0; i < 60; i++) c.tick(1, 'rest', WARM, true); await c.save(); const d = new Camp(await open()); d.begin(0); expect(hourAt(d.clock.min, 133)).toBeCloseTo(10); });
});
describe('服・寝床・小屋', () => {
  const run = (o: Partial<Around>, act: 'rest' | 'sleep' = 'rest', min = 240, b: BodyState = { ...freshBody(), fatigue: 80 }) => { for (let i = 0; i < min; i++) { b.kcal = b.water = 2; b.kcal = 1500; tickBody(b, 1, act, { ...WARM, ...o }, true); } return b; };
  it('寒いと体温が下がり、服・焚き火・小屋で保てる', () => { const cold = run({ airC: 0 }).temp; expect(cold).toBeLessThan(35); expect(run({ airC: 0, clothing: 0.75 }).temp).toBeGreaterThan(cold + 0.8); expect(run({ airC: 0, fireHeat: 0.8 }).temp).toBeGreaterThan(cold + 0.8); expect(run({ airC: 0, shelter: true }).temp).toBeGreaterThan(cold); expect(run({ airC: 26 }).temp).toBeGreaterThan(36.5); });
  it('起きていると疲れ、眠ると取れる。寝床と小屋があると早い', () => { expect(run({}).fatigue).toBe(100); const g = run({}, 'sleep', 120).fatigue, b = run({ bed: true, shelter: true }, 'sleep', 120).fatigue; expect(g).toBeLessThan(80); expect(b).toBeLessThan(g - 8); });
  it('眠ると時間が30倍で進み、焚き火も植物の時刻も進む', async () => { const s = await open(), c = new Camp(s); c.begin(0); c.fires.push({ id: 1, ...P, lit: true, fuel: 100 }); const m = c.clock.min, t = c.now() - Date.now(); c.tick(2, 'sleep', WARM, true); expect(c.clock.min - m).toBe(60); expect(c.now() - Date.now() - t).toBeCloseTo(58000, -2); expect(c.fires[0].fuel).toBe(40); });
  it('服を作ると身につき、着替えられる。暖かさと守りが増える', async () => {
    const s = await open(); await give(s, { hide: 2, cord: 5, flake: 1, fiber: 10, bark: 3 }); const make = (id: string) => craft(s, TOOLS_TO_MAKE.find(r => r.id === id)!); expect((await make('fur_vest')).ok).toBe(true); expect(s.gear).toEqual({ body: 'fur_vest' }); expect(warmth(s.gear)).toBeCloseTo(0.35); expect(guard(s.gear)).toBeCloseTo(0.18);
    expect((await make('fiber_tunic')).ok).toBe(true); expect(s.gear.body).toBe('fur_vest'); await wear(s, 'fiber_tunic'); expect(s.gear.body).toBe('fiber_tunic'); await wear(s, 'fiber_tunic'); expect(s.gear).toEqual({}); await make('bark_shield'); expect((await open()).gear).toEqual({ lhand: 'bark_shield' }); expect(await wear(s, 'fur_boots')).toBe(false);
  });
  it('寝床と小屋を建て、開き直しても残る。片づけると材料の半分が戻る。控えにも入る', async () => {
    const s = await open(), c = new Camp(s); expect(await c.raise('bed', P, 90)).toBe(false); await give(s, { leaves: 11, branch: 10, cord: 2, flake: 1 }); expect(await c.raise('bed', P, 90)).toBe(true); expect(await c.raise('shelter', { lat: 3, lon: 4.001 }, 0)).toBe(true); expect(s.bag).toEqual({ flake: 1 });
    const d = new Camp(await open()); expect(d.houses.map(h => h.kind)).toEqual(['bed', 'shelter']); const b = parseBackup(JSON.stringify(makeBackup([], [], null, new Date(0), s.bagRecord, []))); expect(b.bag!.houses!.length).toBe(2);
    expect(await c.tearDown(2)).toBe(true); expect(s.bag).toEqual({ flake: 1, branch: 4, leaves: 3, cord: 1 }); expect(c.houses.length).toBe(1); expect(await c.tearDown(9)).toBe(false); expect(HOUSES.shelter.recipe.need.leaves).toBe(6);
  });
  it('体温と疲れが無い前の記録も読める', async () => { const s = await open(), c = new Camp(s); await c.save(); const r = JSON.parse(JSON.stringify(s.bagRecord)); delete r.body.temp; delete r.body.fatigue; delete r.houses; delete r.gear; delete r.clock; const b = parseBackup(JSON.stringify(makeBackup([], [], null, new Date(0), r, []))).bag!; s.bagRecord = b; expect(new Camp(s).body).toMatchObject({ temp: 37, fatigue: 10 }); });
});
