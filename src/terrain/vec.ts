// 地球の中心からの位置・向きの計算（倍精度のまま行う）
import type { Vec3 } from '@et/sim/cubesphere';
export const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const unit = (a: Vec3): Vec3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const comb = (...w: [Vec3, number][]): Vec3 => { const o: Vec3 = [0, 0, 0]; for (const [v, k] of w) { o[0] += v[0] * k; o[1] += v[1] * k; o[2] += v[2] * k; } return o; };
/** d での水平面にそろえる。向きを引きついでいくので、極の上でも回らない */
export const flat = (v: Vec3, d: Vec3): Vec3 => unit(comb([v, 1], [d, -dot(v, d)]));
