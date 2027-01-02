// 地面の1枚（四分木の1つ）を作る。描画にも足元の高さにも同じ格子を使うので、足が浮いたり埋まったりしない
import { faceToDir, dirToFace, type Vec3 } from '@et/sim/cubesphere';
import { floraAt } from '@et/earth/flora';
import type { CellEnv } from '@et/atlas/habitat';
import type { WorldTerrain } from './terrain';
import { FINE, GRID } from './edit';
import { layerAt, strataAt } from './strata';
export const SEG = 16, MAX_LEVEL = 18;
export interface Climate { tempC: Float32Array; precipMm: Float32Array }
export interface NodeMesh { center: Vec3; pos: Float32Array; col: Uint8Array; water: Float32Array | null }
/** これより粗い1枚は、水面を地面の形に入れてしまう（遠くで水と地面がちらつかない） */
export const FLAT = 13;
export const TREE_LEVEL = 16;
export const nodeSize = (R: number, level: number) => Math.PI * R / 2 / 2 ** level;
export const LAPSE = 0.0065;
/** 0〜1 の決まった乱数。整数の計算だけなので、どの端末でも同じ値になる（採った木や石を、場所で覚えるため） */
export function hash(a: number, b: number, c: number) { let h = Math.imul(Math.floor(a * 16) | 0, 0x9e3779b1) ^ Math.imul((Math.floor(b * 16) | 0) + 0x5bd1e995, 0x85ebca6b) ^ Math.imul((Math.floor(c * 16) | 0) + 0x1b873593, 0xc2b2ae35); h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d); h = Math.imul(h ^ (h >>> 12), 0x297a2d39); return ((h ^ (h >>> 15)) >>> 0) / 4294967296; }
/** 熱帯の森の木のうち、広葉樹の割合。ヤシだけだと、枝も樹皮も取れない。木の場所と番号は変えない */
export const RAIN_BROAD = 0.6;
const TREE = { broad: 0, conifer: 1, palm: 2, acacia: 3, cactus: 4 } as const;

/** 三角形の並び（全ノード共通）。まわりに、すき間を隠す縁（スカート）を付ける */
export function indices(): { land: Uint16Array; water: Uint16Array } {
  const V = SEG + 1, l: number[] = []; for (let j = 0; j < SEG; j++) for (let i = 0; i < SEG; i++) { const a = j * V + i; l.push(a, a + 1, a + V + 1, a, a + V + 1, a + V); }
  const water = Uint16Array.from(l), edge: number[] = [];
  for (let k = 0; k < SEG; k++) edge.push(k, k + 1); for (let k = 0; k < SEG; k++) edge.push(k * V + SEG, (k + 1) * V + SEG); for (let k = SEG; k > 0; k--) edge.push(SEG * V + k, SEG * V + k - 1); for (let k = SEG; k > 0; k--) edge.push(k * V, (k - 1) * V);
  const ring = [...edge.filter((_, i) => i % 2 === 0)]; ring.forEach((a, i) => { const b = ring[(i + 1) % ring.length], A = V * V + i, B = V * V + (i + 1) % ring.length; l.push(a, A, b, b, A, B); });
  return { land: Uint16Array.from(l), water };
}
export const RING = (() => { const V = SEG + 1, r: number[] = []; for (let k = 0; k < SEG; k++) r.push(k); for (let k = 0; k < SEG; k++) r.push(k * V + SEG); for (let k = SEG; k > 0; k--) r.push(SEG * V + k); for (let k = SEG; k > 0; k--) r.push(k * V); return r; })();

export function buildNode(T: WorldTerrain, cl: Climate, f: number, level: number, nx: number, ny: number): NodeMesh {
  const V = SEG + 1, size = 2 / 2 ** level, s0 = -1 + nx * size, t0 = -1 + ny * size, step = nodeSize(T.R, level) / SEG, n = V * V, R = T.R;
  const cd = faceToDir(f, s0 + size / 2, t0 + size / 2), ch = T.sample(cd, step).height, C: Vec3 = [cd[0] * (R + ch), cd[1] * (R + ch), cd[2] * (R + ch)];
  const pos = new Float32Array((n + RING.length) * 3), col = new Uint8Array((n + RING.length) * 3), H = new Float64Array(n), W = new Float64Array(n).fill(NaN), dirs: Vec3[] = [], kind = new Uint8Array(n), small = new Uint8Array(n); let wet = false;
  const env: (CellEnv & { rock: number })[] = [], E = T.edit?.size ? T.edit : null, k0 = 2 ** (FINE - level), at = (n0: number, i: number) => (n0 * SEG + i) * k0; // at：変えた地面の格子での番号
  const lift = (i: number, j: number) => E ? E.now(f, at(nx, i), at(ny, j)) / 1000 : 0;
  // 変えた所の細かい1枚は、いつもの地面の三角形の上に点を足す。だから、となりの1枚とぴったり合う
  const deep = 2 ** Math.max(0, level - MAX_LEVEL), seen = new Map<number, number>(), corner = (a: number, b: number) => { const k = a * 1e4 + b; let h = seen.get(k); if (h === undefined) { const M = 2 ** MAX_LEVEL * SEG; seen.set(k, h = T.sample(faceToDir(f, -1 + (Math.floor(nx * SEG / deep) + a) * 2 / M, -1 + (Math.floor(ny * SEG / deep) + b) * 2 / M), nodeSize(T.R, MAX_LEVEL) / SEG).height); } return h; };
  const under = (i: number, j: number) => { const x = i / deep, y = j / deep, a = Math.floor(x), b = Math.floor(y), u = x - a, v = y - b, A = corner(a, b); if (!u && !v) return A; const D = corner(a + 1, b + 1); if (u >= v) { const B = corner(a + 1, b); return A + (B - A) * u + (D - B) * v; } const B = corner(a, b + 1); return A + (D - B) * u + (B - A) * v; };
  for (let j = 0; j < V; j++) for (let i = 0; i < V; i++) {
    const k = j * V + i, d = faceToDir(f, s0 + size * i / SEG, t0 + size * j / SEG), s = T.sample(d, Math.max(step, nodeSize(T.R, MAX_LEVEL) / SEG)), h = level < FLAT && s.water !== null ? s.water : (level > MAX_LEVEL ? under(i, j) : s.height) + lift(i, j), r = R + h;
    H[k] = h; dirs.push([d[0], d[1], d[2]]); pos[k * 3] = d[0] * r - C[0]; pos[k * 3 + 1] = d[1] * r - C[1]; pos[k * 3 + 2] = d[2] * r - C[2];
    kind[k] = s.kind === 'land' ? 0 : s.kind === 'sea' ? 1 : s.kind === 'river' ? 2 : 3; if (s.water !== null && !s.small) { W[k] = s.water; wet = true; } small[k] = s.small && s.bank < 1.4 ? s.bank < 0 ? 2 : 1 : 0; // 沢と池の水面は、流れに沿って別に描く（stream-view.ts）
    // 気候は、大きな境目をなめらかにするため、少しずらした所のセルを使う
    const w = T.riverDir(d), c = T.grid.cellAt(w[0], w[1], w[2]); env.push({ tempC: cl.tempC[c] - LAPSE * Math.max(0, s.height), precipMm: cl.precipMm[c], elevM: Math.max(0, s.height), depthM: 0, fresh: false, coast: false, ice: false, rock: T.src.rock[c] });
  }
  const up = (i: number, j: number) => { const a = H[j * V + Math.min(SEG, i + 1)] - H[j * V + Math.max(0, i - 1)], b = H[Math.min(SEG, j + 1) * V + i] - H[Math.max(0, j - 1) * V + i], m = step * (i && i < SEG ? 2 : 1), o = step * (j && j < SEG ? 2 : 1); return Math.hypot(a / m, b / o); };
  for (let j = 0; j < V; j++) for (let i = 0; i < V; i++) {
    const k = j * V + i, e = env[k], fl = floraAt(e), d = dirs[k], g = up(i, j), v = hash(d[0] * 9e4, d[1] * 9e4, d[2] * 9e4), sm = (x: number) => { const u = Math.max(0, Math.min(1, x)); return u * u * (3 - 2 * u); };
    let c = fl ? fl.color.map(x => x * 255) : [150, 150, 150];
    const mix = (o: number[], t: number) => { c = c.map((x, q) => x + (o[q] - x) * t); };
    mix([[118, 118, 128], [186, 152, 122], [158, 112, 100], [150, 128, 150], [188, 170, 124]][e.rock], sm((g - 0.5) / 0.35)); // 急な所は岩
    if (e.tempC < -4) mix([240, 246, 255], sm((-4 - e.tempC) / 3) * (1 - 0.6 * sm((g - 0.7) / 0.4)));
    if (kind[k] === 0 && H[k] < 4 && level > 11) mix([236, 214, 160], sm((4 - H[k]) / 2.5)); // 浜
    if (kind[k]) { if (level < FLAT) c = kind[k] === 1 ? [48, 122, 196] : kind[k] === 2 ? [70, 150, 214] : [74, 146, 200]; else mix(W[k] - H[k] > 30 ? [60, 110, 140] : [196, 184, 136], 0.85); }
    if (small[k]) mix(v > 0.62 ? [150, 146, 138] : v > 0.3 ? [178, 160, 122] : [128, 122, 112], small[k] === 2 ? 0.9 : 0.55); // 川底と岸の砂利
    if (E && level > 14) { const I = at(nx, i), J = at(ny, j); if (E.touched(f, I, J)) { const now = E.now(f, I, J), low = E.low(f, I, J), s = strataAt(T, cl, f, Math.min(2 ** MAX_LEVEL - 1, I >> 6), Math.min(2 ** MAX_LEVEL - 1, J >> 6)), l = now > low + 20 || now > -20 ? s.layers[0][0] : layerAt(s, -now / 1000); mix(l === 'rock' ? [[118, 118, 128], [186, 152, 122], [158, 112, 100], [150, 128, 150], [188, 170, 124]][s.rock] : GROUND[l], 0.94 * (1 - E.heal(f, I, J) * (l === 'rock' ? 0.5 : 1))); } }
    const q = 0.93 + 0.14 * v; for (let o = 0; o < 3; o++) col[k * 3 + o] = Math.max(0, Math.min(255, c[o] * q));
  }
  const drop = step * 1.2 + 2; RING.forEach((k, i) => { const o = (n + i) * 3; for (let q = 0; q < 3; q++) { pos[o + q] = pos[k * 3 + q] - dirs[k][q] * drop; col[o + q] = col[k * 3 + q]; } });
  let water: Float32Array | null = null;
  if (wet && level >= FLAT) { // 水面：川岸では地面の下にもぐるので、岸の形がそのまま水ぎわになる
    water = new Float32Array(n * 3); for (let k = 0; k < n; k++) { let h = W[k]; if (h !== h || kind[k] === 0) { h = -1e9; const i = k % V, j = (k / V) | 0; for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) { const x = i + a, y = j + b; if (x < 0 || y < 0 || x > SEG || y > SEG) continue; const m = y * V + x; if (kind[m] && W[m] === W[m]) h = Math.max(h, W[m]); } if (h < -1e8) h = H[k] - 4; } const r = R + h; water[k * 3] = dirs[k][0] * r - C[0]; water[k * 3 + 1] = dirs[k][1] * r - C[1]; water[k * 3 + 2] = dirs[k][2] * r - C[2]; }
  }
  return { center: C, pos, col, water };
}
/** 掘ったり盛ったりした地面の色 */
const GROUND: Record<string, number[]> = { soil: [128, 92, 60], sand: [216, 188, 132], clay: [170, 112, 80] };
export interface Grove { center: Vec3; /** [x, y, z, 大きさ, 種類, 色, 番号（飾りは −1）, 種を選ぶ乱数] の並び */ list: Float32Array }
export const STRIDE = 8, GRASS = 5, ROCK = 6, STONE = 7, FLINT = 8, BUSH = 9, HERB = 10, DRY = 11, GRASS_LEVEL = 18, SMALL_LEVEL = 17;
/** 草木と石の置き方の版。採った記録の番号に入れる。置き方を変えたら上げる */
export const NATURE_VERSION = 1;
/** 木と岩（約150 m 四方ごと）、草（約40 m 四方ごと）。場所は地球上の位置から決まるので、いつ来ても同じ所にある */
export function buildGrove(T: WorldTerrain, cl: Climate, f: number, level: number, nx: number, ny: number): Grove {
  const size = 2 / 2 ** level, s0 = -1 + nx * size, t0 = -1 + ny * size, d0 = faceToDir(f, s0 + size / 2, t0 + size / 2), C = d0.map(x => x * T.R) as Vec3, l: number[] = [], grass = level === GRASS_LEVEL;
  const w = T.riverDir(d0), c = T.grid.cellAt(w[0], w[1], w[2]), e0 = { precipMm: cl.precipMm[c], depthM: 0, fresh: false, coast: false, ice: false }, rock = [0x7b7b88, 0xb99a7c, 0x9c7066, 0x958099, 0xbaa87c][T.src.rock[c]];
  for (let q = 0; q < (grass ? 150 : 74); q++) {
    const d = faceToDir(f, s0 + size * hash(nx, ny, q + f * 97), t0 + size * hash(ny, nx + 7919, q + f * 31)), g = natural(T, d), h = g.r - T.R, e = T.edit?.at(d), up = g.r + (e?.h ?? 0), put = (size: number, kind: number, color: number, id = -1) => l.push(d[0] * up - C[0], d[1] * up - C[1], d[2] * up - C[2], size, kind, color, id, hash(q + 500, nx + f, ny)); if (g.water !== null || (e?.touched && (level === TREE_LEVEL || hash(q + 900, nx, ny) >= e.heal))) continue; // 掘ったり、ならしたりした所には、草木も石も無い。草は、日がたつともどる
    if (level === SMALL_LEVEL) { // 採集できる小さな物。量は今までの冒険と同じくらい
      // 31〜34：足したチャート。前からある物の番号は変えない
      if (q > 34) break; const v = hash(q + 300, nx, ny), size = 0.8 + 0.5 * hash(q, ny, nx);
      if (q < 5) { put(0.17 * size, STONE, 0xa4a4ac, q); continue; }
      if (q === 5) { if (v < (T.src.rock[c] === 4 || T.sample(d).bank < 40 ? 0.9 : 0.22)) put(0.17 * size, FLINT, 0x5b8fd6, q); continue; }
      if (q > 30) { if (v < (T.src.rock[c] === 4 || T.sample(d).bank < 40 ? 0.9 : 0.5)) put(0.24 * size, FLINT, 0x5b8fd6, q); continue; }
      const fl = floraAt({ ...e0, tempC: cl.tempC[c] - LAPSE * h, elevM: h } as CellEnv); if (!fl || h < 3 || g.slope > 0.7) continue; const forest = Math.min(1, fl.trees * 1.3);
      if (q < 22 ? v < (0.4 + forest) / 1.4 : v < 1 - 0.55 * forest) put(q < 13 ? size : q < 22 ? 0.6 * size : 0.75 * size, q < 13 ? BUSH : q < 22 ? HERB : DRY, 0xffffff, q);
      continue;
    }
    if (!grass && q >= 60) { if (hash(q, ny, nx) < 0.35 + g.slope) put(0.3 + 1.1 * hash(q, nx, ny) ** 3, ROCK, rock); continue; }
    const fl = floraAt({ ...e0, tempC: cl.tempC[c] - LAPSE * h, elevM: h } as CellEnv); if (!fl || h < 3 || g.slope > 0.7) continue;
    if (grass) { if (hash(q, nx, ny) < Math.min(0.9, fl.grass * 1.6)) put(0.2 + 0.22 * hash(q, ny, nx), GRASS, fl.grassColor); }
    else if (hash(q, nx, ny) < fl.trees * 1.3) put(0.75 + hash(q, ny, nx) * 0.7, fl.tree === 'palm' && hash(q + 700, ny, nx) < RAIN_BROAD ? TREE.broad : TREE[fl.tree], 0xffffff, fl.tree === 'cactus' ? -1 : q);
  }
  return { center: C, list: Float32Array.from(l) };
}
/** 川や湖の中なら、いちばん近い岸（水ぎわから少し離れた、ゆるやかな所）。陸や海なら、そのまま */
export function ashore(T: WorldTerrain, d: Vec3): Vec3 {
  const kind = T.sample(d).kind; if (kind !== 'river' && kind !== 'lake') return d;
  const l = Math.hypot(d[0], d[2]) || 1, E: Vec3 = [d[2] / l, 0, -d[0] / l], N: Vec3 = [-d[1] * d[0] / l, l, -d[1] * d[2] / l];
  for (let r = 10; r < (kind === 'lake' ? 1e6 : 5000); r *= 1.12) for (let a = 0; a < 16; a++) { const x = Math.cos(a * Math.PI / 8) * r / T.R, y = Math.sin(a * Math.PI / 8) * r / T.R, p = [0, 1, 2].map(i => d[i] + E[i] * x + N[i] * y), m = Math.hypot(...p), q = p.map(v => v / m) as Vec3, s = T.sample(q); if (s.kind === 'land' && s.bank > 8 && groundRadius(T, q).slope < 0.5) return q; }
  return d;
}
/** まわり100 m に、家や焚き火を作れる平らな地面がどのくらいあるか 0〜1 */
export function gentle(T: WorldTerrain, d: Vec3): number {
  const l = Math.hypot(d[0], d[2]) || 1, E: Vec3 = [d[2] / l, 0, -d[0] / l], N: Vec3 = [-d[1] * d[0] / l, l, -d[1] * d[2] / l]; let ok = 0, n = 0;
  for (let i = -4; i <= 4; i++) for (let j = -4; j <= 4; j++) { const p = [0, 1, 2].map(k => d[k] + (E[k] * i + N[k] * j) * 25 / T.R), m = Math.hypot(...p), q = groundRadius(T, p.map(v => v / m) as Vec3); n++; if (q.water === null && q.slope < 0.3) ok++; } return ok / n;
}
/** 足元：描いている地面と同じ高さ。遊ぶ人が変えた所は、その分を足す */
export function groundRadius(T: WorldTerrain, d: Vec3): { r: number; water: number | null; slope: number } {
  const g = natural(T, d), e = T.edit?.at(d), w = g.water === null ? T.rivers?.level(d) ?? T.pools?.level(d) ?? null : null, board = T.rivers?.any ? T.rivers.deck(d) : null; if (board !== null) return { r: T.R + board, water: null, slope: 0 }; if (!e) return w !== null && T.R + w > g.r ? { ...g, water: T.R + w } : g; const st = nodeSize(T.R, FINE) / SEG, r = g.r + e.h, near = T.sample(d, nodeSize(T.R, MAX_LEVEL) / SEG).water;
  return { r, slope: Math.hypot(g.gx + e.gx / st, g.gy + e.gy / st), water: near !== null && T.R + near > r ? T.R + near : w !== null && T.R + w > r ? T.R + w : null };
}
/** 変える前の地面の、格子の点の高さ */
export const latticeDir = (f: number, i: number, j: number) => faceToDir(f, -1 + i * 2 / GRID, -1 + j * 2 / GRID);
/** 変える前の地面：いちばん細かい格子の三角形の上の高さ */
export function natural(T: WorldTerrain, d: Vec3): { r: number; water: number | null; slope: number; gx: number; gy: number } {
  const p = dirToFace(d[0], d[1], d[2]), M = 2 ** MAX_LEVEL * SEG, x = (p.s + 1) / 2 * M, y = (p.t + 1) / 2 * M, i = Math.min(M - 1, Math.floor(x)), j = Math.min(M - 1, Math.floor(y)), u = x - i, v = y - j, st = nodeSize(T.R, MAX_LEVEL) / SEG;
  // 同じ格子の点を、動物や仲間が毎コマ何度も調べるので、覚えておく。safe：陸で、水ぎわから12 m より遠い
  const L = T.lattice, q = (a: number, b: number) => { const k = ((i + a) * (M + 1) + j + b) * 6 + p.f; let o = L.get(k); if (!o) { if (L.size > 50000) L.clear(); const s = T.sample(faceToDir(p.f, -1 + (i + a) * 2 / M, -1 + (j + b) * 2 / M), st); L.set(k, o = { h: s.height, safe: s.kind === 'land' && s.height > 1.5 && s.bank > 12 }); } return o; }, a0 = q(0, 0), d0 = q(1, 1), b0 = u >= v ? q(1, 0) : q(0, 1), A = a0.h, D = d0.h, B = b0.h, gx = u >= v ? B - A : D - B, gy = u >= v ? D - B : B - A, H = A + gx * u + gy * v;
  if (a0.safe && b0.safe && d0.safe) return { r: T.R + H, gx: gx / st, gy: gy / st, slope: Math.hypot(gx, gy) / st, water: null };
  const s = T.sample(d, st); return { r: T.R + H, gx: gx / st, gy: gy / st, slope: Math.hypot(gx, gy) / st, water: s.water !== null && s.water > H ? T.R + s.water : null };
}
