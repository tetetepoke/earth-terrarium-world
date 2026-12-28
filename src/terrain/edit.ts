// 遊ぶ人が変えた地面。元の地形（WorldTerrain）は変えず、その上に「高さの差」を重ねる。
// 点は約60 cm おき（いちばん細かい地面の格子を、たて横4つに分けた所）。だから、変えた所と変えていない所の間に、すき間ができない
import { dirToFace, type Vec3 } from '@et/sim/cubesphere';

/** 変えた所を描く細かさ */ export const FINE = 20;
/** 1つの面の、点の数。約60 cm おき */ export const GRID = 2 ** FINE * 16;
/** まとめて保存する広さ（64×64点 ＝ 約38 m 四方）。いちばん細かい地面の1枚と同じ */ export const CHUNK = 64;
/** まとまりの数の上限（約0.6 km² ぶん） */ export const MAX_CHUNKS = 400;
/** 高さの差の限り [mm] */ export const DEEP = 20000, TALL = 20000;
const NONE = -32768;
/** 1まとまりの中身：[番号, 今の高さの差, いちばん深く掘った差] の並び [mm]。深く掘った差より上は、あとから入れた土 */
export interface Patch { key: string; cells: number[] }
const num = (f: number, x: number, y: number) => (f * 2 ** 20 + x) * 2 ** 20 + y;
export const chunkOf = (f: number, i: number, j: number) => `${f}/${i >> 6}/${j >> 6}`;
export const validCells = (c: unknown): c is number[] => { if (!Array.isArray(c) || !c.length || c.length % 3 || c.length > CHUNK * CHUNK * 3) return false; let at = -1; for (let k = 0; k < c.length; k += 3) { const [i, now, low] = [c[k], c[k + 1], c[k + 2]]; if (!Number.isInteger(i) || i <= at || i >= CHUNK * CHUNK || !Number.isInteger(now) || !Number.isInteger(low) || now > TALL || low > 0 || low < -DEEP || now < low) return false; at = i; } return true; };
export const validKey = (k: string) => { const m = /^([0-5])\/(\d{1,6})\/(\d{1,6})$/.exec(k); return !!m && +m[2] < 2 ** 18 && +m[3] < 2 ** 18; };

export class Edits {
  private m = new Map<number, { now: Int16Array; low: Int16Array }>(); private keys = new Set<string>(); private parts = [new Set<number>(), new Set<number>()];
  constructor(l: Iterable<Patch> = []) { for (const p of l) this.set(p); }
  get size() { return this.keys.size; }
  has(key: string) { return this.keys.has(key); }
  /** 1まとまりを入れ替える */
  set(p: Patch) {
    const [f, x, y] = p.key.split('/').map(Number), now = new Int16Array(CHUNK * CHUNK).fill(NONE), low = new Int16Array(CHUNK * CHUNK); this.keys.add(p.key);
    for (let k = 0; k < p.cells.length; k += 3) { const q = p.cells[k]; now[q] = p.cells[k + 1]; low[q] = p.cells[k + 2]; const i = x * CHUNK + q % CHUNK, j = y * CHUNK + (q / CHUNK | 0); for (const a of [i - 1, i]) for (const b of [j - 1, j]) if (a >= 0 && b >= 0) { this.parts[0].add(num(f, a >> 6, b >> 6)); this.parts[1].add(num(f, a >> 5, b >> 5)); } }
    this.m.set(num(f, x, y), { now, low });
  }
  patch(key: string): Patch { const [f, x, y] = key.split('/').map(Number), c = this.m.get(num(f, x, y)), cells: number[] = []; if (c) for (let q = 0; q < c.now.length; q++) if (c.now[q] !== NONE) cells.push(q, c.now[q], c.low[q]); return { key, cells }; }
  all(): Patch[] { return [...this.keys].map(k => this.patch(k)); }
  /** 変えた所をふくむ1枚か（level 18・19）。もっと細かく描く */
  split(f: number, level: number, x: number, y: number) { return level < FINE && level >= FINE - 2 && this.parts[level - FINE + 2].has(num(f, x, y)); }
  touched(f: number, i: number, j: number) { const c = this.m.get(num(f, i >> 6, j >> 6)); return !!c && c.now[(j & 63) * CHUNK + (i & 63)] !== NONE; }
  /** 今の高さの差 [mm] */ now(f: number, i: number, j: number) { const c = this.m.get(num(f, i >> 6, j >> 6)), v = c ? c.now[(j & 63) * CHUNK + (i & 63)] : NONE; return v === NONE ? 0 : v; }
  low(f: number, i: number, j: number) { const c = this.m.get(num(f, i >> 6, j >> 6)); return c ? c.low[(j & 63) * CHUNK + (i & 63)] : 0; }
  /** その向きでの高さの差 [m] と、格子1つぶんの傾き。変えていない所は null */
  at(d: Vec3): { h: number; gx: number; gy: number; touched: boolean } | null {
    if (!this.m.size) return null; const p = dirToFace(d[0], d[1], d[2]), x = (p.s + 1) / 2 * GRID, y = (p.t + 1) / 2 * GRID, i = Math.min(GRID - 1, Math.floor(x)), j = Math.min(GRID - 1, Math.floor(y)); if (!this.parts[1].has(num(p.f, i >> 5, j >> 5))) return null;
    const u = x - i, v = y - j, A = this.now(p.f, i, j), D = this.now(p.f, i + 1, j + 1), B = u >= v ? this.now(p.f, i + 1, j) : this.now(p.f, i, j + 1), gx = (u >= v ? B - A : D - B) / 1000, gy = (u >= v ? D - B : B - A) / 1000;
    return { h: A / 1000 + gx * u + gy * v, gx, gy, touched: this.touched(p.f, i, j) || this.touched(p.f, i + 1, j) || this.touched(p.f, i, j + 1) || this.touched(p.f, i + 1, j + 1) };
  }
}
