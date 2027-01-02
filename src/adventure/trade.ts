// 隊商（画面を使わない）。余っている物を、仲間が遠くの集落まで歩いて運び、そこの産物と換えて帰る。
// 物は、こちらからへった分だけ相手でふえ、相手からへった分だけこちらでふえる。相手の産物は、人数に合わせて、少しずつしか出来ない
import { ITEMS } from '@et/game/data';
import { foodKcal } from '@et/game/people';
import type { Group } from '../world/peoples';
import { worth } from './guests';
import { DAY_MS } from './nature';
import type { Partner } from './trade-save';
/** 1日に歩く距離 [km]（旅人と同じ）、歩いて行ける遠さ [km]、1人1日の食べ物 [kcal] */ export const PACE = 32, FAR_KM = 200, MEAL = 2100;
/** 片道の日数 */ export const daysTo = (km: number) => km / PACE;
/** その集落にたまる産物の、いちばん多い数。1人あたりの働きの大きさ（ねうち4）から */ export const most = (g: Group, i: string) => Math.max(2, Math.round(g.pop * 4 / Math.max(0.5, worth(i))));
/** 今ある品物。取り引きのあと、20日でもとの数にもどる（仮定） */
export function stockOf(g: Group, p: Partner | undefined, now: number): Record<string, number> {
  const o: Record<string, number> = {}; for (const i of g.goods) if (ITEMS[i] && worth(i) > 0) { const m = most(g, i); o[i] = Math.floor(p ? Math.min(m, (p.stock[i] ?? 0) + m / 20 * Math.max(0, now - p.at) / DAY_MS) : m); } if (p) for (const [i, n] of Object.entries(p.stock)) if (!(i in o)) o[i] = Math.floor(n); return o;
}
const LIKES = ['board', 'cord', 'rope', 'hide', 'rock_salt', 'charcoal', 'ware', 'jar', 'cloth', 'stone_axe', 'stone_pick', 'stone_shovel', 'copper_bar', 'iron_bar', 'nail', 'bark_container', 'arrow', 'glass', 'brick', 'wheel'];
/** その集落が、とくにほしがる物。自分の所に無い物から、集落ごとに決まった3つ */
export const likes = (g: Group): string[] => { const l = LIKES.filter(i => ITEMS[i] && !g.goods.includes(i)), h = [...g.id].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 99991, 7); return [0, 1, 2].map(k => l[(h + k * 7) % l.length]).filter((x, i, a) => a.indexOf(x) === i); };
/** わたす物の、そこでのねうち。ほしがる物は3割ほど高い。信頼があると、少し良くなる */
export const valueAt = (g: Group, give: Record<string, number>, trust = 0) => Object.entries(give).reduce((a, [i, n]) => a + worth(i) * n * (likes(g).includes(i) ? 1.35 : 1), 0) * (0.85 + Math.min(100, trust) / 100 * 0.15);
/** 換えてもらえる数 */ export const gains = (g: Group, give: Record<string, number>, want: string, stock: Record<string, number>, trust = 0) => worth(want) > 0 ? Math.min(stock[want] ?? 0, Math.floor(valueAt(g, give, trust) / worth(want) + 1e-9)) : 0;
/** わたしてよい物：食べ物は、道中の弁当とまざるので、持って行かない */ export const canGive = (i: string) => worth(i) > 0.05 && !(foodKcal(i) > 0) && !['bark_container', 'water_bark'].includes(i);
/** 取り引きのあとの、相手の記録 */
export function settle(g: Group, p: Partner | undefined, now: number, give: Record<string, number>, want: string, n: number): Partner {
  const s = stockOf(g, p, now); s[want] = Math.max(0, (s[want] ?? 0) - n); for (const [i, k] of Object.entries(give)) s[i] = Math.min(999, (s[i] ?? 0) + k); const keep = Object.fromEntries(Object.entries(s).filter(([i, k]) => k > 0 || g.goods.includes(i)).slice(0, 60)); return { id: g.id, at: now, stock: keep, trust: Math.min(100, (p?.trust ?? 0) + 4), times: (p?.times ?? 0) + 1 };
}
