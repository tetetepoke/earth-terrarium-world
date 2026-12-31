// 地球の画面の地面を、歩く地形と同じ関数（WorldTerrain）で作る。
// 元の PlanetView（vendor）は変えず、地面を作る部品と、カメラが使う高さだけを差し替える。
import type { PlanetView } from '@et/render/planet-view';
import { buildNodeMesh, type NodeKey, type NodeMesh } from '@et/render/mesh-builder';
import type { MapMode } from '@et/render/palette';
import { TerrainSampler, type DisplaySettings, type RenderSource } from '@et/render/terrain-sampler';
import { nodeSize } from '../terrain/node';
import type { WorldTerrain } from '../terrain/terrain';
import type { Vec3 } from '@et/sim/cubesphere';

/** 頂点の間かくに合わせた細かさ [m] */
const step = (T: WorldTerrain, level: number) => nodeSize(T.R, level) / 16;
/** 頂点の間かくがこれより広い1枚では、川の谷を省く（細い谷を飛び飛びに拾って、穴の列に見えるため） [m] */
const RIVER_STEP = 400;
/** 湖の三角形の印。セルの番号に足す（色を決める所で、湖だと分かるようにする） */
export const LAKE_TAG = 0.25;

export class GlobeSampler extends TerrainSampler {
  /** 1枚を作る間に、湖の頂点があったか */ wet = false;
  constructor(src: RenderSource, display: DisplaySettings, readonly T: WorldTerrain) { super(src, display); }
  /** 高さ（基準球から）。湖は水面の高さ */
  override displayHeight(_f: number, _s: number, _t: number, d: Vec3, level = 6) { const m = step(this.T, level), s = this.T.sample(d, m, m < RIVER_STEP); if (s.kind === 'lake') { this.wet = true; return this.T.src.seaLevel + s.water!; } return this.T.src.seaLevel + s.height; }
  /** 細かな起伏も同じ関数に入っているので、表示だけの起伏は足さない */
  override fineRelief() { return 0; }
}
/** 地球の1枚。形は GlobeSampler から。色を決めるセルは、歩く画面と同じ「曲げた境目」で選ぶ */
export function buildGlobeNode(sampler: GlobeSampler, key: NodeKey, mode: MapMode): NodeMesh {
  sampler.wet = false; const m = buildNodeMesh(sampler, key, mode), T = sampler.T, p = m.terrain.positions, cells = m.terrain.cells, C = m.center, det = step(T, key.level);
  for (let k = 0; k < cells.length; k += 3) {
    const o = k * 3, x = C[0] + (p[o] + p[o + 3] + p[o + 6]) / 3, y = C[1] + (p[o + 1] + p[o + 4] + p[o + 7]) / 3, z = C[2] + (p[o + 2] + p[o + 5] + p[o + 8]) / 3, l = Math.hypot(x, y, z), d: Vec3 = [x / l, y / l, z / l], w = T.riverDir(d);
    const c = T.grid.cellAt(w[0], w[1], w[2]) + (sampler.wet && T.sample(d, det, false).kind === 'lake' ? LAKE_TAG : 0); cells[k] = cells[k + 1] = cells[k + 2] = c;
  }
  return m;
}

/** 色の付け方：湖の色を、セル全体でなく、湖の形の所だけに付ける */
export function lakeShader(s: string): string {
  const swap = (a: string, b: string) => { if (!s.includes(a)) throw new Error('地球の色の部品が変わっています'); s = s.replace(a, b); };
  swap('vec3 base = vColor;', 'vec3 base = vColor; bool isLake = fract(vCell) > 0.1 && fract(vCell) < 0.4;');
  swap('smoothstep(0.5, 3.0, hy.g) * far_', '(isLake ? 1.0 : 0.0)');
  swap('smoothstep(0.3, 3.0, hy.g)', '(isLake ? 1.0 : 0.0)');
  return s;
}
interface Inside { sampler: TerrainSampler; terrainMat: { fragmentShader: string; needsUpdate: boolean }; lod: { workers: Worker[]; onBuilt(d: unknown): void; minRadius: number; maxRadius: number } }
/** 地面を作る Worker を差し替える。setPlanet より前に呼ぶ */
export function useGlobeWorkers(view: PlanetView) {
  const l = (view as unknown as Inside).lod, n = l.workers.length; for (const w of l.workers) w.terminate();
  l.workers = Array.from({ length: n }, () => { const w = new Worker(new URL('./globe.worker.ts', import.meta.url), { type: 'module' }); w.onmessage = e => l.onBuilt(e.data); return w; });
}
/** カメラ・印・押した所の高さも同じ地形にする。setPlanet と updateTerrain のあとに呼ぶ */
export function useGlobeTerrain(view: PlanetView, src: RenderSource, display: DisplaySettings, T: WorldTerrain) {
  const v = view as unknown as Inside, s = v.sampler = new GlobeSampler(src, display, T); view.cam.surfaceRadius = d => s.surfaceRadiusAt(d, 8); // カメラの高さは、川や小さな起伏を省いて調べる（回すたびに川の流れまで計算していた）
  let lo = 0, hi = 0; for (let c = 0; c < T.grid.cellCount; c++) { const h = T.elev0(c); lo = Math.min(lo, h); hi = Math.max(hi, h); }
  v.lod.minRadius = Math.min(v.lod.minRadius, s.radiusOf(T.src.seaLevel + lo - 2500)); v.lod.maxRadius = Math.max(v.lod.maxRadius, s.radiusOf(T.src.seaLevel + hi + 2500));
  v.terrainMat.fragmentShader = lakeShader(v.terrainMat.fragmentShader); v.terrainMat.needsUpdate = true;
}
