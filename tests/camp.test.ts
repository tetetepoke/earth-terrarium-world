import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it } from 'vitest';
import { ITEMS } from '@et/game/data';
import { DISHES } from '@et/game/cooking';
import { Camp, FIRE_RECIPE, WAYS, cookProblem, cookables, eatInto, freshBody, tickBody } from '../src/adventure/camp';
import { WorldStore } from '../src/world/store';
import { makeBackup, parseBackup } from '../src/world/backup';
const open = async () => { const s = new WorldStore(); await s.open(); return s; }, give = (s: WorldStore, x: Record<string, number>) => s.change(h => { for (const [k, n] of Object.entries(x)) h.items[k] = (h.items[k] ?? 0) + n; return []; }), P = { lat: 3, lon: 4 };
const grill = WAYS.find(m => m.id === 'grill')!, skewer = WAYS.find(m => m.id === 'skewer')!, bake = WAYS.find(m => m.id === 'stone_bake')!;
beforeEach(() => { (globalThis as { indexedDB: IDBFactory }).indexedDB = new IDBFactory(); });

describe('体', () => {
  it('歩き続けると、満腹から空まで約50分。走ると早い', () => { const t = (a: 'walk' | 'run') => { const b = { ...freshBody(), kcal: 2500, water: 3 }; let s = 0; while (b.kcal > 0) { b.water = 3; tickBody(b, 1, a, 15, true); s++; } return s / 60; }; expect(t('walk')).toBeCloseTo(52, 0); expect(t('run')).toBeLessThan(31); });
  it('休むと体力が戻る。おなかが空・水が空・襲われた直後は戻らない', () => { const run = (o: object, calm = true) => { const b = { ...freshBody(), hp: 50, ...o }; for (let i = 0; i < 60; i++) tickBody(b, 1, 'rest', 15, calm); return b.hp; }; expect(run({})).toBeGreaterThan(60); expect(run({}, false)).toBe(50); expect(run({ kcal: 0 })).toBeLessThan(50); expect(run({ water: 0 })).toBeLessThan(50); expect(run({ sick: 99 })).toBeLessThan(50); });
  it('食べると、おなかと体力が戻る。上限を超えない', () => { const b = { ...freshBody(), hp: 40, kcal: 500 }; eatInto(b, ITEMS.cooked_meat.food!, false); expect(b.kcal).toBe(500 + ITEMS.cooked_meat.food!.kcal); expect(b.hp).toBeCloseTo(40 + ITEMS.cooked_meat.food!.kcal * 0.06); for (let i = 0; i < 20; i++) eatInto(b, ITEMS.cooked_meat.food!, false); expect(b).toMatchObject({ hp: 100, kcal: 2500, protein: 1 }); });
});
describe('焚き火と料理', () => {
  it('材料で焚き火を作り、火きり棒で火をつける。開き直しても残る', async () => {
    const s = await open(), c = new Camp(s, () => 0.1); expect(await c.build(P)).toBe(false); await give(s, { ...FIRE_RECIPE.need as Record<string, number>, stone: 4 }); expect(await c.build(P)).toBe(true); expect(s.bag).toEqual({ stone: 1 });
    const id = c.fires[0].id; expect(await c.ignite(id)).toBe('no_drill'); await give(s, { hand_drill: 1, dry_branch: 1 }); expect(await c.ignite(id)).toBe('lit'); expect(s.wear.hand_drill).toBe(1); expect(await c.feed(id)).toBe(true); expect(await c.feed(id)).toBe(false);
    const d = new Camp(await open()); expect(d.fires).toEqual([{ id, ...P, lit: true, fuel: 160 }]); let out = 0; for (let i = 0; i < 170; i++) out += d.tick(1, 'rest', 15, true).length; expect(out).toBe(1); expect(d.fires[0]).toMatchObject({ lit: false, fuel: 0 });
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
