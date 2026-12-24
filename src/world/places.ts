// 場所の様子の言葉と、降りるのにおすすめの場所。地球のデータは読むだけで変えない
import type { CellEnv } from '@et/atlas/habitat';
export function comfort(e: CellEnv): { text: string; good: boolean } {
  if (e.depthM > 0) return { text: '海の上です。陸を選ぶと地面に降りられます', good: false };
  const p = e.precipMm ?? 0, t = e.tempC;
  if (e.ice) return { text: '厚い氷におおわれています', good: false };
  if (t < -5) return { text: 'とても寒い土地です', good: false };
  if (t > 32) return { text: 'とても暑い土地です', good: false };
  if (p > 3000) return { text: '雨がとても多い土地です', good: false };
  if (p < 250) return { text: e.fresh ? '雨は少ないけれど、川や湖があります' : 'とても乾いた土地です', good: false };
  if (t < 5) return { text: '寒い土地です。火と服が大切です', good: false };
  if (p >= 400 && t <= 28) return { text: e.fresh ? '暮らしやすい気候で、水もあります' : '暮らしやすい気候です', good: true };
  return { text: '少しきびしい気候です', good: false };
}
/** はじめて降りるのにおすすめのセル：暮らしやすい気候で、川か湖がある陸 */
export function goodCells(cells: number, env: (c: number) => CellEnv): number[] {
  const out: number[] = [];
  for (let c = 0; c < cells; c++) { const e = env(c); if (e.fresh && comfort(e).good) out.push(c); }
  return out;
}
