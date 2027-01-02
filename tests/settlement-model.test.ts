import { describe, expect, it } from 'vitest';
import { RULES, Settlement, eats, fading, works, type Land } from '../tools/settlement-model';
const good: Land = { name: 'ふつう', plot: 2300, plots: 1300, wild: 10000, water: 120, logs: 60 }, run = (L: Land, days: number, R = RULES, seed = 5) => { const S = new Settlement(L, R, 8, () => (seed = (seed * 16807) % 2147483647) / 2147483647); for (let i = 0; i < days; i++) S.step(); return S; };
describe('集落をまとめて進める計算（試作）', () => {
  it('人口は固定の上限ではなく、土地の食べ物で決まる', () => { const a = run(good, 1500).pop, b = run({ ...good, plot: 303 }, 1500).pop; expect(a).toBeGreaterThan(1200); expect(a).toBeLessThan(1700); expect(b).toBeGreaterThan(140); expect(b).toBeLessThan(260); });
  it('人の出入りが合う。土地がせまければ、ふえない', () => { const S = run(good, 600); expect(S.pop).toBe(8 + S.born + S.came - S.died); expect(run({ ...good, plot: 0, plots: 0 }, 600).pop).toBeLessThan(12); });
  it('1歳の長さは設定で変えられる', () => { expect(run(good, 360, { ...RULES, yearDays: 6 }).pop).toBeGreaterThan(run(good, 360, { ...RULES, yearDays: 24 }).pop); });
  it('子どもは働かず、食べる量は少ない', () => { expect(works(5)).toBe(0); expect(eats(2)).toBeLessThan(eats(20)); expect(fading(80)).toBeGreaterThan(fading(20)); });
});
