import { describe, expect, it } from 'vitest';
import { mulberry } from '@et/game/rng';
import { World, type Spec } from '../tools/world-model';
import { grow, village } from '../tools/needs-model';
const specs = (n: number): Spec[] => { const r = mulberry(7), G = ['copper_bar', 'hide', 'cloth', 'dried_fish', 'ware']; return Array.from({ length: n }, (_, id) => ({ id, land: { name: '', plot: id % 3 ? 2300 : 303, plots: 1300, wild: 10000, water: 120, logs: 40 }, pop: 10 + id, goods: [G[id % 5]], arts: [`a${id % 7}`], x: r() * 400, y: r() * 400 })); }, ARTS = Array.from({ length: 30 }, (_, i) => `a${i}`);
describe('遠くの集落（試作）', () => {
  it('まとめて進めても、1日ずつでも、同じ結果になる', () => { const a = new World(specs(12), ARTS), b = new World(specs(12), ARTS); a.advance(90); for (let i = 0; i < 90; i++) b.advance(1); expect(a.save()).toEqual(b.save()); });
  it('集落ごとに、人口と技術がちがっていく。交易で、無かった産物がとどく', () => { const w = new World(specs(12), ARTS); w.advance(365); expect(new Set(w.v.map(a => a.S.pop)).size).toBeGreaterThan(6); expect(new Set(w.v.map(a => [...a.arts].sort().join())).size).toBeGreaterThan(6); expect(w.v.every(a => a.arts.size >= 1)).toBe(true); expect(w.v.filter(a => Object.keys(a.stock).length > 1).length).toBeGreaterThan(6); expect(w.v.every(a => Object.values(a.stock).every(n => n >= 0))).toBe(true); });
});
describe('困りごとから作る物を選ぶ（試作）', () => {
  const base = ['hide', 'bone', 'raw_meat', 'water_bark', 'raw_fish', 'clay', 'sand', 'stone', 'flint', 'dry_grass'], wood = ['branch', 'dry_branch', 'log', 'bark', 'leaves', 'berries', 'feather'], run = (o: Parameters<typeof village>[1], raw: string[]) => grow(village(20, o), raw, 200, mulberry(3));
  it('水が遠い村は水の入れ物、寒い村は毛皮の服を早く作る。木が無い土地で、木の道具は作らない', () => {
    const far = run({ waterM: 190, tempC: 18, farm: 0.7, hunt: 0.15, gather: 0.15 }, [...base, ...wood]), cold = run({ waterM: 40, tempC: 0, farm: 0, hunt: 0.9, gather: 0.1 }, [...base, ...wood]), bare = run({ waterM: 120, tempC: 0, farm: 0, hunt: 0.9, gather: 0.1 }, base), at = (r: typeof far, i: string) => { const k = r.log.findIndex(x => x.what === i); return k < 0 ? 99 : k; };
    expect(at(far, 'bark_container')).toBeLessThan(3); expect(at(cold, 'fur_vest')).toBeLessThan(at(far, 'fur_vest')); expect(far.kinds.size).toBeGreaterThanOrEqual(40); expect(bare.kinds.has('bow')).toBe(false); expect(bare.kinds.size).toBeLessThan(20);
  });
});
