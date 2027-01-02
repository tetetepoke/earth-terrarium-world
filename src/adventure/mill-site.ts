// 水車を置ける所と、そこの流れを測る（画面を使わない）。川・沢・滝・掘った水路の水を、同じ見方で測る
import type { Vec3 } from '@et/sim/cubesphere';
import type { WorldTerrain } from '../terrain/terrain';
import { comb, cross, dot, unit } from '../terrain/vec';
import { flowPower } from './river-works';
import { groundRadius } from '../terrain/node';
import { powerOf, type Flow, type Power } from './machines';
export interface Spot extends Flow { at: Vec3; /** 流れの向き */ dir: Vec3; /** 水車のすぐ下流の水面 [中心からの m] */ low: number }
const water = (T: WorldTerrain, d: Vec3) => { const g = groundRadius(T, d); return g.water !== null && g.water - g.r > 0.04 ? { top: g.water, depth: g.water - g.r } : null; };
/** その点の流れ。大きな川は、川の計算に速さが無いので、深さと水面の傾きから見積もる（マニングの式、粗さ 0.035） */
function stream(T: WorldTerrain, d: Vec3): { dir: Vec3; speed: number } | null {
  const c = T.streams?.current(d) ?? T.rivers?.current(d) ?? T.pools?.current(d); if (c) return c; const w = water(T, d); if (!w || T.sample(d).kind !== 'river') return null; let best: Vec3 | null = null, slope = 0; const n: Vec3 = Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], e = unit(cross(n, d)), q = cross(d, e);
  for (let k = 0; k < 16; k++) { const a = k * Math.PI / 8, v = comb([e, Math.cos(a)], [q, Math.sin(a)]), f = water(T, unit(comb([d, 1], [v, 25 / T.R]))), b = water(T, unit(comb([d, 1], [v, -25 / T.R]))); if (!f || !b) continue; const s = (b.top - f.top) / 50; if (s > slope) { slope = s; best = v; } } return best ? { dir: best, speed: Math.min(3, w.depth ** (2 / 3) * Math.sqrt(slope) / 0.035) } : null;
}
/** その点に水車を置いたときの流れ。水が無いか、ほとんど流れていなければ null */
export function measure(T: WorldTerrain, d: Vec3): (Spot & Power) | null {
  const a = T.rivers?.any ? T.rivers.mill(d) : null; if (a) { const p = flowPower(a); return { ...p, speed: a.speed, depth: a.depth, head: a.head, most: a.q, at: d, dir: a.dir, low: a.low + T.R }; } // 人工河川は、川の計算から
  const w = water(T, d); if (!w || w.depth < 0.1) return null; let c = stream(T, d); const R = T.R;
  // 滝つぼでは流れが消えるので、まわりの流れを見る
  if (!c) for (let k = 0; k < 8 && !c; k++) { const n: Vec3 = Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], e = unit(cross(n, d)), q = cross(d, e), a = k * Math.PI / 4; c = stream(T, unit(comb([d, 1], [e, Math.cos(a) * 1.4 / R], [q, Math.sin(a) * 1.4 / R]))); }
  if (!c || c.speed < 0.12) return null; const dir = unit(comb([c.dir, 1], [d, -dot(c.dir, d)])), side = (m: number) => { const p = unit(comb([d, 1], [dir, m / R])); return water(T, p); }; let up = w.top, low = w.top, thin = w.depth, fast = c.speed;
  for (const m of [0.8, 1.4, 2, 2.8, 3.6]) { const a = side(-m), b = side(m); if (a && a.top > up) { up = a.top; thin = Math.max(0.15, Math.min(thin, a.depth)); const s = stream(T, unit(comb([d, 1], [dir, -m / R]))); if (s) fast = Math.min(fast, Math.max(0.12, s.speed)); } if (b && b.top < low) low = b.top; }
  // 沢と小川は、絵では広めに見せているので、雨から決まる本当の水の量をこえて使わない
  const pc = T.streams?.current(d) || T.sample(d).small ? T.streams?.piece(d) : null, most = pc?.q, head = Math.min(6, Math.max(0, up - low - 0.02)), f = { speed: c.speed, depth: w.depth, head, most }, p = powerOf(head > 0.15 ? { speed: fast, depth: Math.max(0.15, thin), head, most } : f); return { ...f, ...p, at: d, dir, low };
}
/** 立っている所から、向いている方の水辺で、いちばん力の出る所 */
export function siteFor(T: WorldTerrain, me: Vec3, look: Vec3, far = 6): (Spot & Power) | null { const R = T.R, s = cross(look, me); let best: (Spot & Power) | null = null; for (let r = 0.8; r <= far; r += 0.7) for (let k = -3; k <= 3; k++) { const a = k * 0.28, p = measure(T, unit(comb([me, 1], [look, Math.cos(a) * r / R], [s, Math.sin(a) * r / R]))); if (p && p.watts > (best?.watts ?? 0) * 1.03) best = p; } return best; }
