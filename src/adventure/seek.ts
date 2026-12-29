// 足りない材料を探す：近くの木・草・石のうち、その材料が今採れる、いちばん近い物（画面を使わない）
import { dirToFace, type Vec3 } from '@et/sim/cubesphere';
import { NATURE_VERSION, SMALL_LEVEL, STRIDE, TREE_LEVEL, buildGrove, nodeSize, type Climate } from '../terrain/node';
import type { WorldTerrain } from '../terrain/terrain';
import { comb, cross, unit } from '../terrain/vec';
import type { Kind, Nature } from './nature';
import { SYSTEMS } from '../world/ores';

/** 探せる広さ [m] */
export const SEEK_FAR = 400;
const SMALL = new Set(['stone', 'flint', 'fiber', 'dry_grass']), TREES = new Set(['branch', 'dry_branch', 'leaves', 'bark']);
/** 地面に落ちている鉱石 */ const PICKED = new Set(SYSTEMS.flatMap(s => s.cap.map(c => c[0])));
/** 作る物の材料は、もとの材料を探す */
const FROM: Record<string, string> = { cord: 'dry_grass', flake: 'flint' };
export interface Spot { item: string; id: string; kind: Kind; at: Vec3; m: number }
/** 足りない材料のうち、はじめの1つを探せるなら、その名前 */
export function toSeek(items: Record<string, number>, r: { need: Partial<Record<string, number>>; tools?: string[] }): string | null {
  const i = [...Object.entries(r.need), ...(r.tools ?? []).map(t => [t, 1] as const)].find(([k, n]) => (items[k] ?? 0) < n!)?.[0], s = i && (FROM[i] ?? i); if (!s || (s !== i && (items[s] ?? 0) >= (s === 'dry_grass' ? 4 : 1))) return null; return SMALL.has(s) || TREES.has(s) || PICKED.has(s) ? s : null;
}
/** 近い所から順に、少しずつ広げて探す */
export function seek(T: WorldTerrain, cl: Climate, N: Nature, me: Vec3, item: string): Spot | null {
  const l = SMALL.has(item) ? SMALL_LEVEL : TREE_LEVEL; return scan(T, cl, N, me, item, l) ?? (item === 'branch' || item === 'fiber' ? scan(T, cl, N, me, item, l === TREE_LEVEL ? SMALL_LEVEL : TREE_LEVEL) : null); // 枝は低木から、繊維はエンセーテからも取れる
}
function scan(T: WorldTerrain, cl: Climate, N: Nature, me: Vec3, item: string, level: number): Spot | null {
  const E = unit(cross(Math.abs(me[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], me)), U = cross(me, E), foot = comb([me, T.R + T.sample(me).height]), M = 2 ** level, st = nodeSize(T.R, level) * 0.5, n = Math.ceil(SEEK_FAR / st), seen = new Set<string>(); let best: Spot | null = null;
  const cells = Array.from({ length: (2 * n + 1) ** 2 }, (_, k) => [(k % (2 * n + 1) - n) * st, (Math.floor(k / (2 * n + 1)) - n) * st]).sort((a, b) => Math.hypot(...a) - Math.hypot(...b));
  for (const [x, y] of cells) {
    const g = Math.hypot(x, y); if (g > SEEK_FAR || (best && g - st * 3 > best.m)) break; const p = dirToFace(...comb([me, 1], [E, x / T.R], [U, y / T.R])), c = (v: number) => Math.min(M - 1, Math.floor((v + 1) / 2 * M)), key = `${p.f}/${level}/${c(p.s)}/${c(p.t)}`; if (seen.has(key)) continue; seen.add(key);
    const G = buildGrove(T, cl, p.f, level, c(p.s), c(p.t)), l = G.list; for (let i = 0; i < l.length; i += STRIDE) {
      if (l[i + 6] < 0) continue; const at: Vec3 = [G.center[0] + l[i], G.center[1] + l[i + 1], G.center[2] + l[i + 2]], m = Math.hypot(...comb([at, 1], [foot, -1])); if (best && m >= best.m) continue;
      const id = `n${NATURE_VERSION}:${key}:${l[i + 6]}`, kind = N.kindOf(id, `g${key}`, G.center, l[i + 4], l[i + 7]); if (kind?.parts.some(q => q.item === item) && N.stock(id, kind)[item] >= 1) best = { item, id, kind, at, m };
    }
  }
  return best;
}
