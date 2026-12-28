// 集落の自動運営のもと（画面を使わない）。まだ画面からは使えない。
// 目標を決めておくと、足りない分を「だれが・何を」に直す所まで。次の段階で、away.ts の plan() と walk.ts の workFor() が、個人の仕事の前にこれを見る
import type { Work } from './village';
import type { OrderKind } from './order-save';

export type Goal =
  | { kind: 'food'; /** 何日分 */ days: number }
  | { kind: 'stock'; item: string; n: number }
  | { kind: 'homes' }
  | { kind: 'farm'; lat: number; lon: number; rot: number; w: number; h: number; /** 畑の数 */ plots: number };
/** 目標を決めるときに見る、集落の今。1つの集落だけを見るので、集落が増えても同じ計算が使える */
export interface Now { people: number; beds: number; foodDays: number; stock: Record<string, number>; plots: number }
export interface Gap { goal: Goal; /** 0〜1。1なら足りている */ met: number; /** 足りない数 */ lack: number; /** これを進める仕事。村の仕事か、指示の種類 */ by: { work?: Work; order?: OrderKind } }
const WOOD = new Set(['log', 'log_short']);
export function judge(g: Goal, s: Now): Gap {
  const of = (have: number, want: number, by: Gap['by']): Gap => ({ goal: g, met: want > 0 ? Math.min(1, have / want) : 1, lack: Math.max(0, want - have), by });
  if (g.kind === 'food') return of(s.foodDays, g.days, { work: s.plots ? 'farm' : 'gather' }); if (g.kind === 'homes') return of(s.beds, s.people, { work: 'build' });
  if (g.kind === 'stock') return of(s.stock[g.item] ?? 0, g.n, WOOD.has(g.item) ? { order: 'wood' } : { work: 'gather' }); return of(s.plots, g.plots, { order: 'level' });
}
/** いちばん足りていない目標から並べる。食べ物が2日分を切ったら、いつも先 */
export const queue = (l: Goal[], s: Now): Gap[] => l.map(g => judge(g, s)).filter(x => x.lack > 0).sort((a, b) => +(b.goal.kind === 'food' && s.foodDays < 2) - +(a.goal.kind === 'food' && s.foodDays < 2) || a.met - b.met);
