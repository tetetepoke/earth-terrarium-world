// 建てた物の向き・当たり・家の中の判定（画面を使わない）。1つの建物のまわりを、x（右）・z（正面）の m で考える
import type { Vec3 } from '@et/sim/cubesphere';
import { comb, cross, flat, unit } from '../terrain/vec';
import { toDir } from '../world/geo';
import { CABIN_LOGS, CABIN_STAGES, type House } from './camp';

export interface Frame { d: Vec3; x: Vec3; z: Vec3 }
export function frameOf(p: Pick<House, 'lat' | 'lon' | 'rot'>): Frame { const d = toDir(p) as Vec3, n = flat(Math.abs(d[1]) < 0.9999 ? [0, 1, 0] : [0, 0, -1], d), a = p.rot * Math.PI / 180, z = unit(comb([n, Math.cos(a)], [cross(n, d), Math.sin(a)])); return { d, z, x: cross(d, z) }; }
/** 丸太の家の半分の幅と、戸口の半分の幅 */
export const CABIN_HALF = 1.45, DOOR_HALF = 0.5;
/** 柵の半分の長さ。端どうしをつなぐ */
export const FENCE_HALF = 1.05;
type Seg = [x1: number, z1: number, x2: number, z2: number, r: number];
const C = CABIN_HALF, FENCE: Seg[] = [[-FENCE_HALF, 0, FENCE_HALF, 0, 0.08]], BOX: Seg[] = [[-0.25, 0, 0.25, 0, 0.38]], CABIN: Seg[] = [[-C, -C, C, -C, 0.17], [-C, -C, -C, C, 0.17], [C, -C, C, C, 0.17], [-C, C, -DOOR_HALF, C, 0.17], [DOOR_HALF, C, C, C, 0.17]];
const BENCH: Seg[] = [[-0.4, 0, 0.4, 0, 0.34]];
/** 囲いの出入り口の半分の角度。囲いの柵は、円を12に分けた折れ線 */
export const PEN_GATE = 0.24;
const PR = 3.2, RING: Seg[] = Array.from({ length: 12 }, (_, i) => { const a = (k: number) => PEN_GATE + (Math.PI * 2 - PEN_GATE * 2) * k / 12; return [Math.sin(a(i)) * PR, Math.cos(a(i)) * PR, Math.sin(a(i + 1)) * PR, Math.cos(a(i + 1)) * PR, 0.08]; });
/** 家は、2段より高く積むと通れない壁になる */
const segs = (p: House): Seg[] => p.kind === 'fence' ? FENCE : p.kind === 'pen' ? RING : p.kind === 'storage' ? BOX : p.kind === 'workbench' ? BENCH : p.kind === 'cabin' && (p.stage ?? 0) > 8 ? CABIN : [];
const nearest = ([a, b, c, d]: Seg, x: number, z: number): [number, number] => { const u = c - a, v = d - b, t = Math.max(0, Math.min(1, ((x - a) * u + (z - b) * v) / (u * u + v * v))); return [a + u * t, b + v * t]; };

export class Yard {
  private frames = new Map<number, { key: string; f: Frame }>();
  constructor(private list: () => House[], private R: number) {}
  frame(p: House): Frame { const key = `${p.lat},${p.lon},${p.rot}`; let o = this.frames.get(p.id); if (o?.key !== key) this.frames.set(p.id, o = { key, f: frameOf(p) }); return o!.f; }
  /** 建物から見た位置 [x, z]。reach より遠ければ null */
  private local(p: House, d: Vec3, reach: number): [number, number] | null { const f = this.frame(p), a = (d[0] - f.d[0]) * this.R, b = (d[1] - f.d[1]) * this.R, c = (d[2] - f.d[2]) * this.R; if (a * a + b * b + c * c > reach * reach) return null; return [a * f.x[0] + b * f.x[1] + c * f.x[2], a * f.z[0] + b * f.z[1] + c * f.z[2]]; }
  /** いちばん近い建物 */
  near(kind: House['kind'], me: Vec3, r: number): House | null { let best: House | null = null, m = r; for (const p of this.list()) { if (p.kind !== kind) continue; const d = this.frame(p).d, g = Math.hypot(d[0] - me[0], d[1] - me[1], d[2] - me[2]) * this.R; if (g < m) { m = g; best = p; } } return best; }
  /** 屋根までできた丸太の家の中にいるか */
  home(me: Vec3): House | null { return this.list().find(p => { if (p.kind !== 'cabin' || (p.stage ?? 0) < CABIN_STAGES) return false; const l = this.local(p, me, 4); return !!l && Math.abs(l[0]) < C && Math.abs(l[1]) < C; }) ?? null; }
  /** 壁や柵にめり込まないよう、外へ押し出す。fences：柵も通れない */
  push(d: Vec3, body = 0.3, fences = true): Vec3 {
    for (const p of this.list()) {
      if ((p.kind === 'fence' || p.kind === 'pen') && !fences) continue; const S = segs(p); if (!S.length) continue; const l = this.local(p, d, 4.5); if (!l) continue; let [x, z] = l, hit = false;
      for (const s of S) { const [a, b] = nearest(s, x, z), g = Math.hypot(x - a, z - b), w = s[4] + body; if (g >= w) continue; const u = g > 1e-6 ? (x - a) / g : 0, v = g > 1e-6 ? (z - b) / g : 1; x = a + u * w; z = b + v * w; hit = true; }
      if (hit) { const f = this.frame(p); d = unit(comb([d, 1], [f.x, (x - l[0]) / this.R], [f.z, (z - l[1]) / this.R])); }
    }
    return d;
  }
  /** 動物が入れない所（柵・壁・家の中） */
  blocked(d: Vec3, pad = 0.45): boolean { return this.list().some(p => { const S = segs(p); if (!S.length) return false; const l = this.local(p, d, 4.5); if (!l) return false; return (p.kind === 'cabin' && Math.abs(l[0]) < C && Math.abs(l[1]) < C) || (p.kind === 'pen' && Math.hypot(...l) < PR) || S.some(s => { const [a, b] = nearest(s, l[0], l[1]); return Math.hypot(l[0] - a, l[1] - b) < s[4] + pad; }); }); }
  /** 柵の端を、近くの柵の端にぴったり合わせた中心。side：柵の伸びる向き */
  snap(at: Vec3, side: Vec3, reach = 1.4): Vec3 {
    let best = reach / this.R, out = at; for (const p of this.list()) { if (p.kind !== 'fence') continue; const f = this.frame(p); for (const i of [-1, 1]) { const e = comb([f.d, 1], [f.x, i * FENCE_HALF / this.R]); for (const j of [-1, 1]) { const q = comb([e, 1], [at, -1], [side, -j * FENCE_HALF / this.R]), g = Math.hypot(...q); if (g < best) { best = g; out = unit(comb([at, 1], [q, 1])); } } } } return out;
  }
}
/** 建てる物の半径 m。重なりの判定に使う */
const SIZE: Record<House['kind'], number> = { bed: 0.85, shelter: 1.75, storage: 0.7, fence: 0.3, farm: 1.7, cabin: 2.2, pen: 3.4, trap: 0.45, workbench: 0.8 };
/** 建てられる近さか。寝床と物置は、小屋や家の中にも置ける */
export function tooClose(kind: House['kind'], at: Vec3, houses: House[], fires: Vec3[], yard: Yard, R: number): boolean {
  const gap = (d: Vec3) => Math.hypot(d[0] - at[0], d[1] - at[1], d[2] - at[2]) * R, small = (k: string) => k === 'bed' || k === 'storage' || k === 'workbench', roof = (k: string) => k === 'shelter' || k === 'cabin';
  if (kind !== 'fence' && fires.some(f => gap(f) < SIZE[kind] + 0.8)) return true; if (small(kind) && houses.some(p => p.kind === 'cabin') && yard.push(at, SIZE[kind] * 0.75) !== at && !yard.near('fence', at, 2)) return true;
  return houses.some(p => gap(yard.frame(p).d) < (kind === 'fence' && p.kind === 'fence' ? 0.6 : (small(kind) && roof(p.kind)) || (small(p.kind) && roof(kind)) ? 0 : (SIZE[kind] + SIZE[p.kind]) * 0.97));
}
export const cabinText = (stage: number) => stage < CABIN_LOGS ? `🪵 丸太を積む（${stage}/${CABIN_LOGS}）` : '🌾 屋根をふく';
