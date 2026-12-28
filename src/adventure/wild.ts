// 画面に出ていない所の草木・石・岩（画面を使わない）。場所と種類は、近くへ行ったときに見える物と同じ
import { dirToFace, type Vec3 } from '@et/sim/cubesphere';
import { NATURE_VERSION, ROCK, SMALL_LEVEL, STRIDE, TREE_LEVEL, buildGrove, nodeSize, type Climate } from '../terrain/node';
import type { WorldTerrain } from '../terrain/terrain';
import { comb, cross, unit } from '../terrain/vec';
import type { Kind, Nature } from './nature';

/** k が null の物は、採れない（岩など） */
export interface Plant { id: string; k: Kind | null; shape: number; size: number; at: Vec3 }
/** 中心から r [m] までの物。計算は1回だけで、あとは覚えておく。採った跡や切り株は、使う側で見る */
export class Wild {
  private memo = new Map<string, Plant[]>();
  constructor(private T: WorldTerrain, private cl: Climate, private N: Pick<Nature, 'kindOf'>) {}
  around(d: Vec3, r: number): Plant[] {
    const key = `${r}/${d.map(x => Math.round(x * this.T.R / 4)).join()}`; let l = this.memo.get(key); if (!l) { l = [...this.scan(d, r, TREE_LEVEL), ...this.scan(d, r, SMALL_LEVEL)]; if (this.memo.size > 40) this.memo.clear(); this.memo.set(key, l); }
    return l.filter(p => !this.T.edit?.at(p.at)?.touched); // 掘ったり、ならしたりした所には無い
  }
  private scan(me: Vec3, far: number, level: number): Plant[] {
    const T = this.T, E = unit(cross(Math.abs(me[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], me)), U = cross(me, E), M = 2 ** level, st = nodeSize(T.R, level) * 0.5, n = Math.ceil(far / st) + 1, seen = new Set<string>(), out: Plant[] = [], c = (v: number) => Math.max(0, Math.min(M - 1, Math.floor((v + 1) / 2 * M)));
    for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) {
      if (Math.hypot(i, j) * st > far + st * 2) continue; const p = dirToFace(...comb([me, 1], [E, i * st / T.R], [U, j * st / T.R])), key = `${p.f}/${level}/${c(p.s)}/${c(p.t)}`; if (seen.has(key)) continue; seen.add(key);
      const G = buildGrove(T, this.cl, p.f, level, c(p.s), c(p.t)), l = G.list; for (let q = 0; q < l.length; q += STRIDE) {
        const at = unit([G.center[0] + l[q], G.center[1] + l[q + 1], G.center[2] + l[q + 2]]); if (Math.hypot(...comb([at, 1], [me, -1])) * T.R > far) continue; const num = l[q + 6], shape = l[q + 4]; if (num < 0 && shape !== ROCK && shape !== 4) continue;
        const id = `n${NATURE_VERSION}:${key}:${num}`, k = num < 0 ? null : this.N.kindOf(id, `g${key}`, G.center, shape, l[q + 7]); if (num >= 0 && !k) continue; out.push({ id, k, shape, size: l[q + 3], at });
      }
    }
    return out;
  }
  /** 木や岩が近すぎて、建てられない所か */
  crowded(l: Plant[], d: Vec3, r: number, gone: (id: string) => boolean) { return l.some(p => (p.shape < 5 || (p.shape === ROCK && p.size > 0.55)) && Math.hypot(...comb([p.at, 1], [d, -1])) * this.T.R < r + (p.shape === ROCK ? 0.75 : 0.25) * p.size && !(p.k && gone(p.id))); }
}
