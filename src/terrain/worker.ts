// 地面と木を、画面とは別の所（Web Worker）で作る。歩いている間も画面が止まらない
import { WorldTerrain, type TerrainSource } from './terrain';
import { buildNode, buildGrove, type Climate } from './node';
let T: WorldTerrain, cl: Climate;
type Ask = { src?: TerrainSource; climate?: Climate; id: string; node?: [number, number, number, number]; grove?: [number, number, number, number] };
self.onmessage = (e: MessageEvent<Ask>) => {
  const m = e.data, post = self.postMessage.bind(self) as (d: unknown, t?: Transferable[]) => void;
  try {
    if (m.src) { T = new WorldTerrain(m.src); cl = m.climate!; }
    else if (m.node) { const n = buildNode(T, cl, ...m.node); post({ id: m.id, node: n }, [n.pos.buffer, n.col.buffer, ...(n.water ? [n.water.buffer] : [])]); }
    else if (m.grove) { const t = buildGrove(T, cl, ...m.grove); post({ id: m.id, grove: t }, [t.list.buffer]); }
  } catch (x) { post({ id: m.id, error: String(x) }); }
};
