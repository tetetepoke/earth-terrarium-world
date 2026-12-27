import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it } from 'vitest';
import { RECIPES } from '@et/game/data';
import { peopleForCell, type Person } from '@et/game/people';
import { Camp, CABIN_LOGS, CABIN_STAGES, HOUSES, type House } from '../src/adventure/camp';
import { craftAtBench } from '../src/adventure/craft';
import { DAY_MS } from '../src/adventure/nature';
import { VillageWork } from '../src/adventure/village';
import { WorldStore } from '../src/world/store';
const P = { lat: 12, lon: 34 }, R = 6371000, open = async () => { const s = new WorldStore(); await s.open(); return s; }, rec = (id: string) => RECIPES.find(r => r.id === id)!;
const someone = (job: Person['job']): Person => { let p: Person | undefined; for (let i = 0; !p; i++) p = peopleForCell(5, i, 1, i, () => true)[0]; return { ...structuredClone(p), role: 'resident', job, traits: { ...p.traits, diligent: 0 } }; };
/** 物置だけの村。box：それぞれの物置の中身 */
const town = async (box: Record<string, number>[], bag: Record<string, number> = {}, more: Partial<House>[] = []) => { const s = await open(), c = new Camp(s); await c.op(h => { Object.assign(h.items, bag); return true; }, (_, __, h) => { box.forEach((items, i) => h.push({ id: i + 1, kind: 'storage', ...P, rot: 0, items: { ...items } })); more.forEach((m, i) => h.push({ id: box.length + i + 1, kind: 'bed', ...P, rot: 0, ...m } as House)); }); await c.found('村', P); return { s, c, v: new VillageWork(c, { stock: () => ({}) }, R, () => 0.1), box: (i = 0) => c.houses[i].items! }; };
beforeEach(() => { (globalThis as { indexedDB: IDBFactory }).indexedDB = new IDBFactory(); });
describe('作業台', () => {
  it('手もとから先に使い、足りない分だけ物置から出す。道具は借りるだけで減らない', async () => {
    const { s, c, box } = await town([{ stone: 1, flake: 1 }, { cord: 5 }], { branch: 1, cord: 1 }); expect(await craftAtBench(c, s, rec('axe'), [1, 2])).toMatchObject({ n: 1 }); expect(s.bag).toEqual({ stone_axe: 1 }); expect(s.held).toBe('stone_axe'); expect(box(0)).toEqual({ flake: 1 }); expect(box(1)).toEqual({ cord: 4 }); expect((await open()).camp.houses[1].items).toEqual({ cord: 4 });
  });
  it('足りなければ何も減らない。そばに無い物置は使わない', async () => { const { s, c, box } = await town([{ fiber: 2 }, { fiber: 9 }]); expect(await craftAtBench(c, s, rec('cord'), [1])).toEqual({ n: 0, found: false }); expect(box(0)).toEqual({ fiber: 2 }); expect(s.bag).toEqual({}); });
  it('まとめて作ると、材料のある回数まで作る。続けて押しても合わない数にならない', async () => { const { s, c, box } = await town([{ fiber: 10 }, { fiber: 4 }]); expect((await craftAtBench(c, s, rec('cord'), [1, 2], 5)).n).toBe(4); expect(s.bag.cord).toBe(4); expect((box(0).fiber ?? 0) + (box(1).fiber ?? 0) + (s.bag.fiber ?? 0)).toBe(2); await Promise.all([1, 2, 3].map(() => craftAtBench(c, s, rec('cord'), [1, 2]))); expect(s.bag.cord).toBe(4); });
  it('道具が材料にもなる物も、正しく数える', async () => { const { s, c, box } = await town([{ flake: 1, branch: 1, cord: 1 }]); expect((await craftAtBench(c, s, rec('spear'), [1])).n).toBe(1); expect(s.bag).toEqual({ spear: 1 }); expect(box(0)).toEqual({}); });
});
describe('建築の仕事', () => {
  it('寝る所が足りないときだけ建てる。2人なら小屋、1人なら寝床。材料は物置から減る', async () => {
    const need = { ...HOUSES.shelter.recipe.need } as Record<string, number>; for (const [k, n] of Object.entries(HOUSES.bed.recipe.need)) need[k] = (need[k] ?? 0) + n!; const { c, v, box } = await town([need]), p = someone('build'); expect(v.buildJob(0)).toBeNull(); expect(v.buildJob(1)).toEqual({ act: 'raise', kind: 'bed' }); expect(v.buildJob(3)).toEqual({ act: 'raise', kind: 'shelter' }); expect(await v.raise(p, 'shelter', P, 10, 1)).toBe(true); expect(v.beds().length).toBe(2); expect(v.buildJob(3)).toEqual({ act: 'raise', kind: 'bed' }); expect(await v.raise(p, 'bed', P, 0, 1)).toBe(true); expect(box()).toEqual({}); expect(await v.raise(p, 'bed', P, 0, 1)).toBe(false); expect(new Set(c.houses.map(h => h.id)).size).toBe(3); expect(p.skill!.build).toBeGreaterThan(0);
  });
  it('ひもだけ足りなければ、繊維からよる', async () => { const { cord: _, ...rest } = HOUSES.shelter.recipe.need as Record<string, number>, { v, box } = await town([{ ...rest, fiber: 7 }]), p = someone('build'); for (let i = 0; i < 2; i++) { expect(v.buildJob(2)).toEqual({ act: 'cord' }); expect(await v.cord(p, 1)).toBe(true); } expect(box().fiber).toBe(1); expect(v.buildJob(2)).toEqual({ act: 'raise', kind: 'shelter' }); });
  it('繊維が無くても、樹皮か枯れ草からひもをよる', async () => { const { cord: _, ...rest } = HOUSES.shelter.recipe.need as Record<string, number>, { v, box } = await town([{ ...rest, bark: 1, dry_grass: 5 }]), p = someone('build'); expect(await v.cord(p, 1)).toBe(true); expect(await v.cord(p, 1)).toBe(true); expect(await v.cord(p, 1)).toBe(false); expect(box()).toMatchObject({ cord: 2, dry_grass: 1 }); expect(box().bark ?? 0).toBe(0); expect(v.buildJob(2)).toEqual({ act: 'raise', kind: 'shelter' }); });
  it('作りかけの丸太の家を、物置の丸太で積む。2人で積んでも、丸太は1本ずつ減る', async () => {
    const { c, v, box } = await town([{ log: 30 }], {}, [{ kind: 'cabin', stage: 1 }]), p = someone('build'); while (c.houses[1].stage! < CABIN_LOGS) { const j = v.buildJob(0)!; expect(j.act).toBe('stack'); await Promise.all([v.stack(p, 2, 1), v.stack(p, 2, 1)]); } expect(30 - (box().log ?? 0)).toBe(CABIN_LOGS - 1); expect(v.buildJob(0)).toBeNull(); await v.bring([['dry_grass', 12], ['branch', 4]], 1); expect(await v.stack(p, 2, 1)).toBe('done'); expect(c.houses[1].stage).toBe(CABIN_STAGES); expect(await v.stack(p, 2, 1)).toBeNull(); expect(v.beds().length).toBe(2);
  });
  it('留守の間も建てる。場所が無ければ材料は減らない', async () => {
    const bed = HOUSES.bed.recipe.need as Record<string, number>, two = Object.fromEntries(Object.entries(bed).map(([k, n]) => [k, n * 3])), { c, v, box } = await town([two]), l = [someone('build')]; c.clock.skew += DAY_MS; await v.catchUp(l, () => [], () => 1, false); expect(box()).toEqual(two); expect(v.raised).toEqual([]); c.clock.skew += DAY_MS; await v.catchUp(l, () => [], () => 1, false, () => ({ at: P, rot: 0 })); expect(v.raised).toEqual(['寝床']); expect(v.beds().length).toBe(1);
  });
});
