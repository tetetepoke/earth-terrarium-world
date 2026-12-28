// 地面の下の重なり：土 → 砂や粘土 → 岩。科学計算の岩石・雨・標高と、川や海からの近さから決める（ゲームの決まりで、科学の値ではない）
import { faceToDir, type Vec3 } from '@et/sim/cubesphere';
import type { WorldTerrain } from './terrain';
import { MAX_LEVEL, hash, nodeSize, type Climate } from './node';
import { comb, cross, unit } from './vec';
export type Layer = 'soil' | 'sand' | 'clay' | 'rock';
/** 固さ。0：素手、1：掘り棒とシャベル、2：つるはし */ export const HARD: Record<Layer, number> = { soil: 0, sand: 0, clay: 1, rock: 2 };
export interface Strata { /** 上から順に、[種類, その層の底の深さ m] */ layers: [Layer, number][]; /** 岩石の番号 */ rock: number }
const memo = new WeakMap<WorldTerrain, Map<string, Strata>>();
/** 約38 m 四方ごとの、地面の下の重なり */
export function strataAt(T: WorldTerrain, cl: Climate, f: number, x: number, y: number): Strata {
  let m = memo.get(T); if (!m) memo.set(T, m = new Map()); const key = `${f}/${x}/${y}`, old = m.get(key); if (old) return old; if (m.size > 3000) m.clear();
  const M = 2 ** MAX_LEVEL, d = faceToDir(f, -1 + (x + 0.5) * 2 / M, -1 + (y + 0.5) * 2 / M), w = T.riverDir(d), c = T.grid.cellAt(w[0], w[1], w[2]), s = T.sample(d), rock = T.src.rock[c], rain = cl.precipMm[c], u = hash(x, y, f + 11), v = hash(y, x, f + 23);
  const E = unit(cross(Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], d)), N = cross(d, E), st = nodeSize(T.R, MAX_LEVEL) / 3, h = (a: number, b: number) => T.sample(unit(comb([d, 1], [E, a * st / T.R], [N, b * st / T.R])) as Vec3).height, slope = Math.hypot(h(1, 0) - h(-1, 0), h(0, 1) - h(0, -1)) / (2 * st);
  const wet = s.bank < 60 || s.height < 4, sandy = wet || rain < 250, thin = Math.max(0.3, Math.min(1, 1.3 - slope * 1.6)), a = (sandy ? 1.1 + 0.9 * u : 0.6 + 0.6 * u) * thin, b = a + (0.7 + 1.3 * v) * thin;
  const o: Strata = { rock, layers: [[sandy ? 'sand' : 'soil', a], [wet || rain > 700 || rock === 0 || rock === 4 ? 'clay' : 'sand', b], ['rock', Infinity]] }; m.set(key, o); return o;
}
/** その深さ [m] の層 */
export const layerAt = (s: Strata, depth: number): Layer => s.layers.find(l => depth < l[1])![0];
