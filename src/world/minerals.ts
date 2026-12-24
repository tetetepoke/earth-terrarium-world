// 地質 → その場所の地面と、見つかりそうな鉱物。判断の元は科学エンジンの岩石・鉱床・有望度だけ
import type { EarthGeo } from '../earth/geo-data';
/** 岩石の番号（科学エンジンの ROCK）→ 図鑑の番号 */
export const ROCK_IDS = ['M00009', 'M00010', 'M00011', 'M00012', 'M00013'];
export const ROCK_SHORT = ['玄武岩', '花こう岩や安山岩', '火山の安山岩', '変成岩', '堆積岩'];
/** 鉱床の番号（科学エンジンの DEPOSIT_TYPES）→ 図鑑の番号 */
export const DEPOSIT_IDS = ['M00004', 'M00008', 'M00005', 'M00006', 'M00007'];
/** 手道具で届く深さの目安 [m]。ゲームの決まりで、科学の値ではない */
export const HAND_DEPTH = 30;
const PROSPECT = [['copper', 'M00004'], ['placer', 'M00005'], ['evaporite', 'M00006'], ['bauxite', 'M00007']] as const;
export interface Find { id: string; how: 'deposit' | 'deep' | 'maybe'; depthM?: number }
/** 確かな鉱床を先に、有望度 0.5 以上（科学エンジンの集計と同じ区切り）は「あるかもしれない」とする */
export function findsAt(g: EarthGeo, c: number): Find[] {
  const m = new Map<string, Find>();
  for (const d of g.deposits(c)) { const id = DEPOSIT_IDS[d.type], how = d.depthM <= HAND_DEPTH ? 'deposit' as const : 'deep' as const, o = m.get(id); if (id && (!o || (o.depthM ?? 0) > d.depthM)) m.set(id, { id, how, depthM: d.depthM }); }
  for (const [k, id] of PROSPECT) if (g.f[k][c] >= 0.5 && !m.has(id)) m.set(id, { id, how: 'maybe' });
  return [...m.values()];
}
