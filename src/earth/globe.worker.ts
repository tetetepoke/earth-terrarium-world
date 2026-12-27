// 地球の画面の地面を作る Worker。やりとりの形は、元の mesh.worker と同じ
import type { NodeKey } from '@et/render/mesh-builder';
import type { MapMode } from '@et/render/palette';
import type { DisplaySettings, RenderSource } from '@et/render/terrain-sampler';
import { WorldTerrain, type TerrainSource } from '../terrain/terrain';
import { GlobeSampler, buildGlobeNode } from './globe';
type Ask = { type: 'init'; source: RenderSource & { world: TerrainSource }; display: DisplaySettings; generation: number } | { type: 'build'; id: string; key: NodeKey; mode: MapMode; generation: number; version: number };
let sampler: GlobeSampler | null = null, T: WorldTerrain | null = null, generation = -1;
self.onmessage = (e: MessageEvent<Ask>) => {
  const m = e.data; if (m.type === 'init') { T ??= new WorldTerrain(m.source.world); sampler = new GlobeSampler(m.source, m.display, T); generation = m.generation; return; }
  if (!sampler || m.generation !== generation) return; const t0 = performance.now(), n = buildGlobeNode(sampler, m.key, m.mode), t = n.terrain;
  const terrain = { positions: t.positions.slice(), colors: t.colors.slice(), cells: t.cells.slice() }, w = n.water;
  (self.postMessage.bind(self) as (d: unknown, t: Transferable[]) => void)({ type: 'built', id: m.id, generation, version: m.version, mesh: { ...n, terrain }, ms: performance.now() - t0 }, [terrain.positions.buffer, terrain.colors.buffer, terrain.cells.buffer, ...(w ? [w.positions.buffer, w.colors.buffer, w.cells.buffer] : [])]);
};
