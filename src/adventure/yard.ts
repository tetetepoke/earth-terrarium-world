// 建てた物の向き・当たり・家の中の判定（画面を使わない）。1つの建物のまわりを、x（右）・z（正面）の m で考える
import type { Vec3 } from '@et/sim/cubesphere';
import { comb, cross, flat, unit } from '../terrain/vec';
import { toDir, toGeo } from '../world/geo';
import { covered, stepsOf, inside, waysIn, wallSegs } from './hall';
import { CABIN_LOGS, CABIN_STAGES, isPen, type House } from './camp';

export interface Frame { d: Vec3; x: Vec3; z: Vec3 }
export function frameOf(p: Pick<House, 'lat' | 'lon' | 'rot'>): Frame { const d = toDir(p) as Vec3, n = flat(Math.abs(d[1]) < 0.9999 ? [0, 1, 0] : [0, 0, -1], d), a = p.rot * Math.PI / 180, z = unit(comb([n, Math.cos(a)], [cross(n, d), Math.sin(a)])); return { d, z, x: cross(d, z) }; }
/** 丸太の家の半分の幅と、戸口の半分の幅 */
export const CABIN_HALF = 1.45, DOOR_HALF = 0.5;
/** 柵の半分の長さ。端どうしをつなぐ */
export const FENCE_HALF = 1.05;
/** 人の体の半分の幅 [m]。戸口を通れる大きさ */
const BODY = 0.27;
/** 線分どうしの、いちばん近い距離 */
function apart(a: Seg, b: Seg): number { const s = (p: Seg, x: number, z: number) => (p[2] - p[0]) * (z - p[1]) - (p[3] - p[1]) * (x - p[0]), g = (p: Seg, x: number, z: number) => { const [u, v] = nearest(p, x, z); return Math.hypot(x - u, z - v); }; if (s(a, b[0], b[1]) * s(a, b[2], b[3]) < 0 && s(b, a[0], a[1]) * s(b, a[2], a[3]) < 0) return 0; return Math.min(g(a, b[0], b[1]), g(a, b[2], b[3]), g(b, a[0], a[1]), g(b, a[2], a[3])); }
const dotR = (a: Vec3, b: Vec3, R: number) => (a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) * R;
type Seg = [x1: number, z1: number, x2: number, z2: number, r: number];
const C = CABIN_HALF, FENCE: Seg[] = [[-FENCE_HALF, 0, FENCE_HALF, 0, 0.08]], BOX: Seg[] = [[-0.25, 0, 0.25, 0, 0.38]], CABIN: Seg[] = [[-C, -C, C, -C, 0.17], [-C, -C, -C, C, 0.17], [C, -C, C, C, 0.17], [-C, C, -DOOR_HALF, C, 0.17], [DOOR_HALF, C, C, C, 0.17]];
/** 水車は z が流れの向き */ const WHEEL: Seg[] = [[0, -0.9, 0, 0.9, 0.5]], MILL: Seg[] = [[-0.5, -0.5, 0.5, -0.5, 0.55], [-0.5, 0.45, 0.5, 0.45, 0.55]], POST: Seg[] = [[-0.05, 0, 0.05, 0, 0.12]];
const BENCH: Seg[] = [[-0.4, 0, 0.4, 0, 0.34]];
/** 囲いの出入り口の半分の角度。囲いの柵は、円を12に分けた折れ線 */
export const PEN_GATE = 0.24;
const PR = 3.2, RING: Seg[] = Array.from({ length: 12 }, (_, i) => { const a = (k: number) => PEN_GATE + (Math.PI * 2 - PEN_GATE * 2) * k / 12; return [Math.sin(a(i)) * PR, Math.cos(a(i)) * PR, Math.sin(a(i + 1)) * PR, Math.cos(a(i + 1)) * PR, 0.08]; });
/** 家は、2段より高く積むと通れない壁になる */
const segs = (p: House): Seg[] => p.kind === 'fence' ? FENCE : p.kind === 'pen' ? RING : p.kind === 'storage' ? BOX : p.kind === 'workbench' ? BENCH : p.kind === 'furnace' ? BOX : p.kind === 'waterwheel' ? WHEEL : p.kind === 'mill' ? MILL : p.kind === 'shaft' ? POST : p.kind === 'hall' ? p.plan && (p.stage ?? 0) > 2 ? wallSegs(p.plan) : [] : p.kind === 'anvil' || p.kind === 'potter' || p.kind === 'loom' || p.kind === 'stove' || p.kind === 'mason' || p.kind === 'well' ? BENCH : p.kind === 'cabin' && (p.stage ?? 0) > 8 ? CABIN : [];
/** 当たりを調べる広さ [m] */ const reachOf = (p: House) => p.kind === 'hall' && p.plan ? Math.hypot(p.plan.w, p.plan.d) / 2 + 1.2 : 4.5;
const nearest = ([a, b, c, d]: Seg, x: number, z: number): [number, number] => { const u = c - a, v = d - b, t = Math.max(0, Math.min(1, ((x - a) * u + (z - b) * v) / (u * u + v * v || 1))); return [a + u * t, b + v * t]; };

/** 閉じた柵の中を調べる細かさ [m]、調べる広さの半分 [m]、柵の端のすき間をふさぐ太さ [m] */
const CELL = 0.25, HALF = 40, SHUT = 0.4;
/** 柵で囲まれた所。cells：中のます（中心からの位置 [m]）、walls：まわりの建物の番号 */
export interface Fold { f: Frame; cells: [number, number][]; has: Uint8Array; walls: number[]; room: number }
const NONE: House[] = [];
export class Yard {
  private folds = new Map<string, Fold | null>(); private made = '';
  /** その場所が柵や壁で閉じているか。開いていれば null。0.8 m より狭いすき間は、動物が通れないので閉じているとみなす */
  fold(p: { lat: number; lon: number }): Fold | null {
    const l = this.list().filter(h => segs(h).length), now = l.map(h => `${h.id}:${h.lat},${h.lon},${h.rot},${h.kind === 'cabin' || h.kind === 'hall' ? h.stage : ''}${h.plan ? h.plan.h + h.plan.v + h.plan.post : ''}`).join(); if (now !== this.made || this.folds.size > 200) { this.made = now; this.folds.clear(); }
    const key = `${p.lat},${p.lon}`; let o = this.folds.get(key); if (o === undefined) this.folds.set(key, o = this.look({ ...p, rot: 0 }, l)); return o;
  }
  private look(p: { lat: number; lon: number; rot: number }, l: House[]): Fold | null {
    const f = frameOf(p), W = HALF * 2 + 1, wall = new Uint8Array(W * W), S: { id: number; s: Seg }[] = [], to = (v: Vec3): [number, number] => { const q = comb([v, 1], [f.d, -1]); return [dotR(q, f.x, this.R), dotR(q, f.z, this.R)]; };
    for (const h of l) { const g = this.frame(h); if (Math.hypot(...comb([g.d, 1], [f.d, -1])) * this.R > HALF * CELL + 4) continue; const at = (x: number, z: number) => to(comb([g.d, 1], [g.x, x / this.R], [g.z, z / this.R])); for (const s of segs(h)) S.push({ id: h.id, s: [...at(s[0], s[1]), ...at(s[2], s[3]), s[4]] }); }
    if (S.length < 3) return null; const gap = (s: Seg, x: number, z: number) => { const [a, b] = nearest(s, x, z); return Math.hypot(x - a, z - b); };
    for (const { s } of S) { const lo = (a: number, b: number) => Math.max(0, Math.floor((Math.min(a, b) - SHUT) / CELL) + HALF), hi = (a: number, b: number) => Math.min(W - 1, Math.ceil((Math.max(a, b) + SHUT) / CELL) + HALF); for (let j = lo(s[1], s[3]); j <= hi(s[1], s[3]); j++) for (let i = lo(s[0], s[2]); i <= hi(s[0], s[2]); i++) if (gap(s, (i - HALF) * CELL, (j - HALF) * CELL) < SHUT) wall[j * W + i] = 1; }
    const c = HALF * W + HALF; if (wall[c]) return null; const has = new Uint8Array(W * W), q = [c]; has[c] = 1;
    for (let k = 0; k < q.length; k++) { const i = q[k] % W, j = (q[k] / W) | 0; if (!i || !j || i === W - 1 || j === W - 1) return null; for (const n of [q[k] - 1, q[k] + 1, q[k] - W, q[k] + W]) if (!wall[n] && !has[n]) { has[n] = 1; q.push(n); } }
    if (q.length * CELL * CELL < 0.6) return null; const cells = q.map(n => [(n % W - HALF) * CELL, (((n / W) | 0) - HALF) * CELL] as [number, number]);
    const walls = [...new Set(S.filter(({ s }) => cells.some(([x, z]) => gap(s, x, z) < SHUT + CELL * 1.5)).map(o => o.id))];
    return { f, cells, has, walls, room: Math.max(1, Math.min(6, Math.round(q.length * CELL * CELL / 1.5))) };
  }
  /** 囲まれた所の中か。中なら、まっすぐ行ける所かを調べるのにも使う */
  inFold(o: Fold, d: Vec3): boolean { const q = comb([d, 1], [o.f.d, -1]), i = Math.round(dotR(q, o.f.x, this.R) / CELL) + HALF, j = Math.round(dotR(q, o.f.z, this.R) / CELL) + HALF, W = HALF * 2 + 1; return i >= 0 && j >= 0 && i < W && j < W && Math.abs(dotR(q, o.f.d, this.R)) < 5 && !!o.has[j * W + i]; }
  spotIn(o: Fold, k: number): Vec3 { const [x, z] = o.cells[Math.min(o.cells.length - 1, Math.floor(k * o.cells.length))]; return unit(comb([o.f.d, 1], [o.f.x, x / this.R], [o.f.z, z / this.R])); }
  /** 囲まれた所の、まん中に近い場所 */
  middle(o: Fold): Vec3 { const n = o.cells.length, x = o.cells.reduce((a, c) => a + c[0], 0) / n, z = o.cells.reduce((a, c) => a + c[1], 0) / n; let b = 0, m = Infinity; o.cells.forEach((c, k) => { const g = Math.hypot(c[0] - x, c[1] - z); if (g < m) { m = g; b = k; } }); return this.spotIn(o, (b + 0.5) / n); }
  /** 囲まれた所まで何 m か */
  toFold(o: Fold, d: Vec3): number { const q = comb([d, 1], [o.f.d, -1]), x = dotR(q, o.f.x, this.R), z = dotR(q, o.f.z, this.R); let m = Infinity; for (const c of o.cells) m = Math.min(m, Math.hypot(c[0] - x, c[1] - z)); return m; }
  /** 動物のいる所を閉じている柵か（外すと逃げるので、片づけられない） */
  holds(h: House): boolean { return this.list().some(p => isPen(p) && p.pen && p.herd?.length && this.fold(p.pen)?.walls.includes(h.id)); }
  /** 新しい建物の四角が、ほかの建物と重なるか */
  rect(d: Vec3, rot: number, w: number, dd: number): boolean { const f = frameOf({ ...toGeo(d), rot }), into = (v: Vec3, g: Frame): [number, number] => { const q = comb([v, 1], [g.d, -1]); return [dotR(q, g.x, this.R), dotR(q, g.z, this.R)]; }, off = (x: number, z: number, a: number, b: number) => Math.hypot(Math.max(0, Math.abs(x) - a / 2), Math.max(0, Math.abs(z) - b / 2)), spots = (g: Frame, a: number, b: number) => Array.from({ length: 25 }, (_, i) => unit(comb([g.d, 1], [g.x, ((i % 5) / 4 - 0.5) * a / this.R], [g.z, (((i / 5) | 0) / 4 - 0.5) * b / this.R])));
    for (const p of this.list()) { const g = this.frame(p), c = into(g.d, f); if (Math.hypot(...c) > 20 || p.hall) continue; if (p.kind !== 'hall' || !p.plan) { if (off(...c, w, dd) < SIZE[p.kind] * 0.9 + 0.25) return true; continue; } if (spots(g, p.plan.w, p.plan.d).some(v => off(...into(v, f), w, dd) < 0.8) || spots(f, w, dd).some(v => off(...into(v, g), p.plan!.w, p.plan!.d) < 0.8)) return true; } return false; }
  private frames = new Map<number, { lat: number; lon: number; rot: number; f: Frame }>();
  constructor(private list: () => House[], private R: number) {}
  /** 建物を、10 m のますに分けておく。人や動物の当たりは、いるますの建物だけを調べる */
  private grid = new Map<number, House[]>(); private of: House[] | null = null; private n = -1; private till = 0;
  private cell(x: number, y: number, z: number) { return (x * 73856093) ^ (y * 19349663) ^ (z * 83492791); }
  private here(d: Vec3): House[] {
    const l = this.list(), t = performance.now(), W = this.R / 10; if (l !== this.of || l.length !== this.n || t > this.till) {
      this.of = l; this.n = l.length; this.till = t + 500; this.grid.clear(); for (const p of l) { const c = this.frame(p).d, r = (reachOf(p) + 1) / this.R, a = (i: number, s: number) => Math.floor((c[i] + s * r) * W); for (let x = a(0, -1); x <= a(0, 1); x++) for (let y = a(1, -1); y <= a(1, 1); y++) for (let z = a(2, -1); z <= a(2, 1); z++) { const k = this.cell(x, y, z), o = this.grid.get(k); if (!o) this.grid.set(k, [p]); else if (o[o.length - 1] !== p) o.push(p); } }
    }
    return this.grid.get(this.cell(Math.floor(d[0] * W), Math.floor(d[1] * W), Math.floor(d[2] * W))) ?? NONE;
  }
  frame(p: House): Frame { let o = this.frames.get(p.id); if (!o || o.lat !== p.lat || o.lon !== p.lon || o.rot !== p.rot) this.frames.set(p.id, o = { lat: p.lat, lon: p.lon, rot: p.rot, f: frameOf(p) }); return o.f; }
  /** 建物から見た位置 [x, z]。reach より遠ければ null */
  local(p: House, d: Vec3, reach: number): [number, number] | null { const f = this.frame(p), a = (d[0] - f.d[0]) * this.R, b = (d[1] - f.d[1]) * this.R, c = (d[2] - f.d[2]) * this.R; if (a * a + b * b + c * c > reach * reach) return null; return [a * f.x[0] + b * f.x[1] + c * f.x[2], a * f.z[0] + b * f.z[1] + c * f.z[2]]; }
  /** いちばん近い建物 */
  near(kind: House['kind'], me: Vec3, r: number): House | null { let best: House | null = null, m = r; for (const p of this.list()) { if (p.kind !== kind) continue; const d = this.frame(p).d, g = Math.hypot(d[0] - me[0], d[1] - me[1], d[2] - me[2]) * this.R; if (g < m) { m = g; best = p; } } return best; }
  /** 屋根までできた丸太の家の中にいるか */
  home(me: Vec3): House | null { return this.list().find(p => { if (p.kind === 'hall' && p.plan) { const l = (p.stage ?? 0) >= stepsOf(p.plan) ? this.local(p, me, 8) : null; return !!l && covered(p.plan, l[0], l[1]); } if (p.kind !== 'cabin' || (p.stage ?? 0) < CABIN_STAGES) return false; const l = this.local(p, me, 4); return !!l && Math.abs(l[0]) < C && Math.abs(l[1]) < C; }) ?? null; }
  /** 壁や柵にめり込まないよう、外へ押し出す。fences：柵も通れない */
  push(d: Vec3, body = 0.3, fences = true): Vec3 {
    for (const p of this.here(d)) {
      if ((p.kind === 'fence' || p.kind === 'pen') && !fences) continue; const l = this.local(p, d, reachOf(p)); if (!l) continue; const S = segs(p); if (!S.length) continue; let [x, z] = l, hit = false;
      for (const s of S) { const [a, b] = nearest(s, x, z), g = Math.hypot(x - a, z - b), w = s[4] + body; if (g >= w) continue; const u = g > 1e-6 ? (x - a) / g : 0, v = g > 1e-6 ? (z - b) / g : 1; x = a + u * w; z = b + v * w; hit = true; }
      if (hit) { const f = this.frame(p); d = unit(comb([d, 1], [f.x, (x - l[0]) / this.R], [f.z, (z - l[1]) / this.R])); }
    }
    return d;
  }
  /**
   * 壁や物置をよけて歩く道。まっすぐ行けるなら空。家には戸口から出入りする。柵は、人がまたげるので数えない
   * 建物の角と戸口を点にして、壁に当たらずに行ける点どうしをつなぎ、いちばん短い道を選ぶ
   */
  route(from: Vec3, to: Vec3, stop = 0): Vec3[] {
    const f = frameOf({ ...toGeo(from), rot: 0 }), R = this.R, loc = (v: Vec3): [number, number] => { const q = comb([v, 1], [f.d, -1]); return [dotR(q, f.x, R), dotR(q, f.z, R)]; }, goal = loc(to), walls: Seg[] = [], pts: [number, number][] = [[0, 0], goal], L = Math.hypot(...goal);
    const most = (Math.hypot(to[0] - from[0], to[1] - from[1], to[2] - from[2]) * R + 24) / R;
    for (const h of this.list()) {
      if (h.kind === 'fence' || h.kind === 'pen') continue; const g = this.frame(h), D = g.d; if (Math.hypot(D[0] - from[0], D[1] - from[1], D[2] - from[2]) + Math.hypot(D[0] - to[0], D[1] - to[1], D[2] - to[2]) > most) continue; /* 道から遠い建物は、細かく調べない */ const S = segs(h); if (!S.length) continue; const c = loc(g.d); if (Math.min(Math.hypot(...c), Math.hypot(c[0] - goal[0], c[1] - goal[1]), Math.hypot(...nearest([0, 0, goal[0], goal[1] + 1e-9, 0], ...c).map((v, i) => v - c[i]))) > 8 + (h.kind === 'hall' ? reachOf(h) - 4.5 : 0)) continue;
      const at = (x: number, z: number) => loc(comb([g.d, 1], [g.x, x / R], [g.z, z / R])); for (const s of S) walls.push([...at(s[0], s[1]), ...at(s[2], s[3]), s[4]]);
      if (h.kind === 'hall') { for (const [x, z] of waysIn(h.plan!)) pts.push(at(x, z)); } else if (h.kind === 'cabin') { const k = C + 0.65; pts.push(at(0, C - 0.6), at(0, C + 0.7), at(k, k), at(-k, k), at(k, -k), at(-k, -k)); } else pts.push(at(0.85, 0.75), at(-0.85, 0.75), at(0.85, -0.75), at(-0.85, -0.75));
    }
    if (!walls.length || L <= stop) return []; const room = walls.map(s => { const [a, b] = nearest(s, 0, 0); return Math.min(BODY, Math.hypot(a, b) - s[4] - 0.01); }); // 壁ぎわに立っているときは、そこから離れる向きなら通れる
    const free = (i: number, j: number) => { const [ax, az] = pts[i]; let [bx, bz] = pts[j]; if (j === 1) { const g = Math.hypot(bx - ax, bz - az), k = Math.max(0, g - stop) / (g || 1); bx = ax + (bx - ax) * k; bz = az + (bz - az) * k; } return walls.every((s, w) => apart([ax, az, bx, bz, 0], s) >= s[4] + (i ? BODY : room[w])); };
    if (free(0, 1)) return []; const far = pts.map((_, i) => i ? Infinity : 0), back = pts.map(() => -1), done = new Set<number>();
    for (;;) { let i = -1; for (let k = 0; k < pts.length; k++) if (!done.has(k) && far[k] < Infinity && (i < 0 || far[k] < far[i])) i = k; if (i < 0) return []; if (i === 1) break; done.add(i); for (let j = 1; j < pts.length; j++) { if (done.has(j)) continue; const g = far[i] + Math.hypot(pts[j][0] - pts[i][0], pts[j][1] - pts[i][1]); if (g < far[j] && free(i, j)) { far[j] = g; back[j] = i; } } }
    const out: Vec3[] = []; for (let i = back[1]; i > 0; i = back[i]) out.unshift(unit(comb([f.d, 1], [f.x, pts[i][0] / R], [f.z, pts[i][1] / R]))); return out;
  }
  /** 動物が入れない所（柵・壁・家の中） */
  blocked(d: Vec3, pad = 0.45): boolean { return this.here(d).some(p => { const l = this.local(p, d, reachOf(p)); if (!l) return false; const S = segs(p); if (!S.length) return false; if (p.kind === 'hall' && p.plan && inside(p.plan, l[0], l[1], 0.2)) return true; return (p.kind === 'cabin' && Math.abs(l[0]) < C && Math.abs(l[1]) < C) || (p.kind === 'pen' && Math.hypot(...l) < PR) || S.some(s => { const [a, b] = nearest(s, l[0], l[1]); return Math.hypot(l[0] - a, l[1] - b) < s[4] + pad; }); }); }
  /** 柵の端を、近くの柵の端にぴったり合わせた中心。side：柵の伸びる向き */
  snap(at: Vec3, side: Vec3, reach = 1.4): Vec3 {
    let best = reach / this.R, out = at; for (const p of this.list()) { if (p.kind !== 'fence') continue; const f = this.frame(p); for (const i of [-1, 1]) { const e = comb([f.d, 1], [f.x, i * FENCE_HALF / this.R]); for (const j of [-1, 1]) { const q = comb([e, 1], [at, -1], [side, -j * FENCE_HALF / this.R]), g = Math.hypot(...q); if (g < best) { best = g; out = unit(comb([at, 1], [q, 1])); } } } } return out;
  }
}
/** 建てる物の半径 m。重なりの判定に使う */
const SIZE: Record<House['kind'], number> = { bed: 0.85, shelter: 1.75, storage: 0.7, fence: 0.3, farm: 1.7, cabin: 2.2, pen: 3.4, trap: 0.45, workbench: 0.8, furnace: 0.9, waterwheel: 1.3, shaft: 0.3, mill: 1.3, hall: 3, anvil: 0.7, potter: 0.7, loom: 0.75, stove: 0.75, mason: 0.75, well: 0.8 };
const INDOOR = new Set(['bed', 'storage', 'workbench', 'furnace', 'anvil', 'potter', 'loom', 'stove', 'mason', 'shaft']);
/** 建てられる近さか。寝床と物置は、小屋や家の中にも置ける */
export function tooClose(kind: House['kind'], at: Vec3, houses: House[], fires: Vec3[], yard: Yard, R: number): boolean {
  const gap = (d: Vec3) => Math.hypot(d[0] - at[0], d[1] - at[1], d[2] - at[2]) * R, small = (k: string) => k === 'bed' || k === 'storage' || k === 'workbench', roof = (k: string) => k === 'shelter' || k === 'cabin';
  if (kind !== 'fence' && fires.some(f => gap(f) < SIZE[kind] + 0.8)) return true; if (small(kind) && houses.some(p => p.kind === 'cabin') && yard.push(at, SIZE[kind] * 0.75) !== at && !yard.near('fence', at, 2)) return true;
  // 設計した建物の中には、設備を足せる。壁ぎわと、ほかの設備の上には置けない
  for (const p of houses) if (p.kind === 'hall' && p.plan) { const l = yard.local(p, at, 12); if (!l || !inside(p.plan, l[0], l[1], SIZE[kind] * 0.8 + 0.2)) continue; if (!INDOOR.has(kind) || !inside(p.plan, l[0], l[1], -0.3) || yard.push(at, SIZE[kind] * 0.55) !== at) return true; return houses.some(q => q.kind !== 'hall' && gap(yard.frame(q).d) < (SIZE[kind] + SIZE[q.kind]) * 0.7); }
  return houses.some(p => p.kind !== 'hall' && gap(yard.frame(p).d) < (kind === 'fence' && p.kind === 'fence' ? 0.6 : (small(kind) && roof(p.kind)) || (small(p.kind) && roof(kind)) ? 0 : (SIZE[kind] + SIZE[p.kind]) * 0.97));
}
export const cabinText = (stage: number) => stage < CABIN_LOGS ? `🪵 丸太を積む（${stage}/${CABIN_LOGS}）` : '🌾 屋根をふく';
