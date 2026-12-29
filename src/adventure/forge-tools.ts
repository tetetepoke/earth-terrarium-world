// 金床とハンマー：持ち物と物置の中から、使える物を選ぶ（画面を使わない）
import { STUFF, inventedIn, read } from './invent';
export interface Hammer { id: string; /** 0〜1。かたくて重いほど、かすをよくしぼり出せる */ skill: number }
/** 熱い金属をたたける槌。とけやすい金属（スズ・鉛・銀・金）の槌は、へこむので使えない */
export function hammerIn(pool: Record<string, number>): Hammer | null {
  const l: Hammer[] = pool.hammer > 0 ? [{ id: 'hammer', skill: 0.35 }] : [], up = pool.iron_anvil > 0 ? 0.12 : 0;
  for (const i of inventedIn(pool)) { const d = read(i)!, s = Math.max(d.head === 'h' ? STUFF[d.stuff].forge : 0, d.back === 'h' ? STUFF[d.backStuff].forge : 0); if (s > 0) l.push({ id: i, skill: s }); }
  const b = l.sort((x, y) => y.skill - x.skill)[0]; return b ? { ...b, skill: Math.min(1, b.skill + up) } : null;
}
export const anvilIn = (pool: Record<string, number>): string | null => pool.iron_anvil > 0 ? 'iron_anvil' : pool.stone_anvil > 0 ? 'stone_anvil' : null;
