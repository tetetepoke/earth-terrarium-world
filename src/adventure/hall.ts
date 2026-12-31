// 自由に設計する建物（画面を使わない）。1 m のますの上に、床・壁・窓・扉・柱・屋根と、中に置く設備をならべる。
// 設備（炉・作業台・物置・機械の台など）は、建物の子になる、ふつうの建物。今までの仕事・当たり・動力の計算が、そのまま使える
import type { House, HouseKind } from './camp';
import { bill, validKara, type Kara } from './karakuri';
import { MACHINES, isMach } from './machines';

/** 壁の線：. なし、m 土壁、w 板壁、o 板の窓、s 石壁、t 石の窓、b れんが壁、c れんがの窓、d 扉 */ export const EDGES = '.mwostbcd';
export const FLOORS = '.ebs', ROOFS = '.tbr';
export type FixKind = Extract<HouseKind, 'furnace' | 'workbench' | 'storage' | 'bed' | 'mill' | 'shaft' | 'anvil' | 'potter' | 'loom' | 'stove' | 'mason'>;
/** 中の設備：種類、ますの位置、向き（0 手前、1 右、2 奥、3 左） */ export type Fix = [FixKind, number, number, 0 | 1 | 2 | 3];
/** 機械の台に置く機械。x・z はますの位置 */ export interface Rig { x: number; z: number; mach?: string; kara?: Kara; cogs?: number; fine?: number }
export interface Plan { /** 機械の台の中身 */ run?: Rig[]; w: number; d: number; floor: string; roof: string; /** 横の線：奥から手前へ (d+1) 本 × w */ h: string; /** たての線：奥から手前へ d 本 × (w+1) */ v: string; /** 柱：(d+1) × (w+1) の角 */ post: string; set: Fix[] }
export const MIN = 3, MAX = 10, MAX_SET = 14, /** 1段の高さ [m] */ TALL = 2.3;
type Cost = Record<string, number>;
export const WALL: Record<string, { name: string; icon: string; cost: Cost; min: number; open?: true; window?: true }> = {
  m: { name: '土壁', icon: '🟫', cost: { branch: 3, clay: 1, dry_grass: 1 }, min: 6 }, w: { name: '板壁', icon: '🪵', cost: { board: 1, cord: 1 }, min: 5 }, o: { name: '板壁の窓', icon: '🪟', cost: { board: 1, cord: 1 }, min: 6, window: true }, s: { name: '石壁', icon: '🪨', cost: { cut_stone: 3 }, min: 9 }, t: { name: '石壁の窓', icon: '🪟', cost: { cut_stone: 2 }, min: 9, window: true }, b: { name: 'れんが壁', icon: '🧱', cost: { brick: 4 }, min: 9 }, c: { name: 'れんが壁の窓', icon: '🪟', cost: { brick: 3 }, min: 9, window: true }, d: { name: '扉', icon: '🚪', cost: { board: 1, cord: 1 }, min: 8, open: true }
};
export const FLOOR: Record<string, { name: string; icon: string; cost: Cost; min: number }> = { e: { name: '土の床', icon: '🟤', cost: {}, min: 1 }, b: { name: '板の床', icon: '🟫', cost: { board: 1 }, min: 2 }, s: { name: '石の床', icon: '⬜', cost: { cut_stone: 1 }, min: 3 } };
export const ROOF: Record<string, { name: string; icon: string; cost: Cost; min: number }> = { t: { name: '草ぶき屋根', icon: '🌾', cost: { dry_grass: 2, branch: 1 }, min: 4 }, b: { name: '板屋根', icon: '🟫', cost: { board: 1 }, min: 4 }, r: { name: 'れんが屋根', icon: '🧱', cost: { brick: 2 }, min: 6 } };
export const POST = { name: '柱', icon: '🪵', cost: { log_short: 1 } as Cost, min: 5 };
/** 設備が使うますの広さ */ export const FIXES: Record<FixKind, { size: number; hot?: true; note: string }> = { workbench: { size: 1, note: '道具や部品を作る' }, storage: { size: 1, note: '材料と、できた物を入れる' }, furnace: { size: 1, hot: true, note: '焼く・とかす' }, anvil: { size: 1, note: '金属をたたく' }, potter: { size: 1, note: '粘土の形を作る' }, loom: { size: 1, note: '布を織る' }, stove: { size: 1, hot: true, note: '料理と保存食を作る' }, mason: { size: 1, note: '石を切る' }, mill: { size: 2, note: '水車で動く機械を置く' }, shaft: { size: 1, note: '水車からの回転を、中へ入れる' }, bed: { size: 1, note: '眠る' } };
export const FIX_KINDS = Object.keys(FIXES) as FixKind[];

export const at = (s: string, i: number) => s[i] ?? '.', put = (s: string, i: number, c: string) => i < 0 || i >= s.length ? s : s.slice(0, i) + c + s.slice(i + 1);
export const blank = (w: number, d: number): Plan => ({ w, d, floor: '.'.repeat(w * d), roof: '.'.repeat(w * d), h: '.'.repeat(w * (d + 1)), v: '.'.repeat((w + 1) * d), post: '.'.repeat((w + 1) * (d + 1)), set: [] });
export function validPlan(p: unknown): p is Plan { const v = p as Plan, int = (n: unknown, a: number, b: number) => Number.isInteger(n) && (n as number) >= a && (n as number) <= b, str = (s: unknown, n: number, of: string) => typeof s === 'string' && s.length === n && [...s].every(c => of.includes(c)); return !!v && int(v.w, MIN, MAX) && int(v.d, MIN, MAX) && str(v.floor, v.w * v.d, FLOORS) && str(v.roof, v.w * v.d, ROOFS) && str(v.h, v.w * (v.d + 1), EDGES) && str(v.v, (v.w + 1) * v.d, EDGES) && str(v.post, (v.w + 1) * (v.d + 1), '.p') && Array.isArray(v.set) && v.set.length <= MAX_SET && (v.run === undefined || (Array.isArray(v.run) && v.run.length <= MAX_SET && v.run.every(r => !!r && int(r.x, 0, v.w - 1) && int(r.z, 0, v.d - 1) && (r.mach === undefined || isMach(r.mach)) && (r.kara === undefined || validKara(r.kara)) && [r.cogs, r.fine].every(n => n === undefined || int(n, 0, 3))))) && v.set.every(s => Array.isArray(s) && s.length === 4 && FIX_KINDS.includes(s[0]) && int(s[1], 0, v.w - 1) && int(s[2], 0, v.d - 1) && int(s[3], 0, 3)); }
/** ますの中心の、建物の中での位置 [m]。z は正面が正 */
export const cellAt = (p: Plan, i: number, j: number, size = 1): [number, number] => [i + size / 2 - p.w / 2, j + size / 2 - p.d / 2];
export const cellsOf = (f: Fix): [number, number][] => { const n = FIXES[f[0]].size, o: [number, number][] = []; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) o.push([f[1] + i, f[2] + j]); return o; };
/** その向きのとなりへ行く線：0 手前、1 右、2 奥、3 左 */
export function side(p: Plan, i: number, j: number, r: number): string { return r === 0 ? at(p.h, (j + 1) * p.w + i) : r === 2 ? at(p.h, j * p.w + i) : at(p.v, j * (p.w + 1) + i + (r === 1 ? 1 : 0)); }
export const STEP = [[0, 1], [1, 0], [0, -1], [-1, 0]] as const, pass = (c: string) => c === '.' || c === 'd';
/** 外から歩いて行けるます */
export function reach(p: Plan): Set<number> { const full = new Set(p.set.flatMap(f => cellsOf(f).map(([i, j]) => j * p.w + i))), seen = new Set<number>(), q: number[] = [], add = (k: number) => { if (!full.has(k) && !seen.has(k)) { seen.add(k); q.push(k); } }; for (let j = 0; j < p.d; j++) for (let i = 0; i < p.w; i++) for (let r = 0; r < 4; r++) { const a = i + STEP[r][0], b = j + STEP[r][1]; if ((a < 0 || b < 0 || a >= p.w || b >= p.d) && pass(side(p, i, j, r))) add(j * p.w + i); } while (q.length) { const k = q.pop()!, i = k % p.w, j = (k / p.w) | 0; for (let r = 0; r < 4; r++) { const a = i + STEP[r][0], b = j + STEP[r][1]; if (a >= 0 && b >= 0 && a < p.w && b < p.d && pass(side(p, i, j, r))) add(b * p.w + a); } } return seen; }
/** 壁・柱から遠すぎて、支えられない屋根のます */ export const SPAN = 2.3;
export function sagging(p: Plan): number[] {
  const hold: [number, number][] = []; for (let j = 0; j <= p.d; j++) for (let i = 0; i <= p.w; i++) { if (at(p.post, j * (p.w + 1) + i) === 'p') hold.push([i, j]); if (i < p.w && at(p.h, j * p.w + i) !== '.') hold.push([i, j], [i + 1, j]); if (j < p.d && at(p.v, j * (p.w + 1) + i) !== '.') hold.push([i, j], [i, j + 1]); }
  const out: number[] = []; for (let j = 0; j < p.d; j++) for (let i = 0; i < p.w; i++) if (at(p.roof, j * p.w + i) !== '.' && !hold.some(([a, b]) => Math.hypot(a - i - 0.5, b - j - 0.5) <= SPAN)) out.push(j * p.w + i); return out;
}
/** 建てられないわけ。建てられるなら null */
export function flaw(p: Plan): string | null {
  if (!/[^.]/.test(p.h + p.v + p.post + p.roof)) return '壁・柱・屋根のどれかを置きましょう'; const used = new Set<number>(); for (const f of p.set) for (const [i, j] of cellsOf(f)) { const k = j * p.w + i; if (i >= p.w || j >= p.d) return `「${FIXES[f[0]].note}」設備が、建物からはみ出しています`; if (used.has(k)) return '設備が重なっています'; used.add(k); } for (const f of p.set) if (FIXES[f[0]].size === 2 && (at(p.v, f[2] * (p.w + 1) + f[1] + 1) !== '.' || at(p.v, (f[2] + 1) * (p.w + 1) + f[1] + 1) !== '.' || at(p.h, (f[2] + 1) * p.w + f[1]) !== '.' || at(p.h, (f[2] + 1) * p.w + f[1] + 1) !== '.')) return '機械の台の中を、壁が横切っています';
  if (sagging(p).length) return `屋根が大きすぎて、支えられません。${SPAN.toFixed(0)} m おきに、柱か壁を置きましょう`; const go = reach(p); for (const f of p.set) if (!f || f[0] === 'shaft') continue; else if (!cellsOf(f).some(([i, j]) => [0, 1, 2, 3].some(r => { const a = i + STEP[r][0], b = j + STEP[r][1]; return pass(side(p, i, j, r)) && (a < 0 || b < 0 || a >= p.w || b >= p.d || go.has(b * p.w + a)); }))) return '歩いて行けない設備があります。扉か、通る所をあけましょう'; return null;
}
/** 気をつけること。建てることはできる */
export function hints(p: Plan): string[] { const o: string[] = [], hot = p.set.filter(f => FIXES[f[0]].hot); if (hot.some(f => at(p.floor, f[2] * p.w + f[1]) === 'b')) o.push('火を使う所の下は、土か石の床が安全です'); if (hot.length && !/[otcd]/.test(p.h + p.v) && !/\./.test(p.h)) o.push('火を使うなら、煙の出る窓がほしいです'); if (p.set.length && !/[^.]/.test(p.roof)) o.push('屋根が無いと、雨にぬれます'); return o; }
const sum = (o: Cost, c: Cost, n = 1) => { for (const [i, k] of Object.entries(c)) o[i] = (o[i] ?? 0) + k * n; };
const tally = (s: string) => { const c: Record<string, number> = {}; for (const x of s) if (x !== '.') c[x] = (c[x] ?? 0) + 1; return c; };
/** 建物そのものの材料と、建てる手間 [分]。設備は入らない */
export function shell(p: Plan): { need: Cost; min: number } { const need: Cost = {}; let min = 20; const all = (s: string, T: Record<string, { cost: Cost; min: number }>) => { for (const [c, n] of Object.entries(tally(s))) if (T[c]) { sum(need, T[c].cost, n); min += T[c].min * n; } }; all(p.h, WALL); all(p.v, WALL); all(p.floor, FLOOR); all(p.roof, ROOF); const n = tally(p.post).p ?? 0; if (n) sum(need, POST.cost, n); min += POST.min * n; return { need, min }; }
/** その機械の台に置く機械 */ export const rigOf = (p: Plan, f: Fix) => f[0] === 'mill' ? p.run?.find(r => r.x === f[1] && r.z === f[2]) : undefined;
/** 機械と歯車の材料 */ export function rigBill(r: Rig | undefined): Cost { const o: Cost = {}; if (!r) return o; sum(o, r.kara ? bill(r.kara) : isMach(r.mach) ? MACHINES[r.mach].need : {}); if (r.cogs) sum(o, { gear: r.cogs * 2 }); if (r.fine) sum(o, { metal_gear: r.fine * 2 }); return o; }
/** 設備ぜんぶの材料 */
export function gear(p: Plan, cost: (k: FixKind) => Cost): Cost { const o: Cost = {}; for (const f of p.set) { sum(o, cost(f[0])); sum(o, rigBill(rigOf(p, f))); } return o; }
/** 建てる段の数。1段ごとに、少しずつ形ができる */
export const stepsOf = (p: Plan) => Math.max(4, Math.min(20, Math.round(shell(p).min / 25)));

// ---------- 当たりと屋根 ----------
type Seg = [number, number, number, number, number];
const cut = new WeakMap<Plan, Seg[]>();
/** 壁と柱の線分。まっすぐ続く壁は1本にまとめる */
export function wallSegs(p: Plan): Seg[] {
  let o = cut.get(p); if (o) return o; o = []; const X = -p.w / 2, Z = -p.d / 2, run = (n: number, f: (i: number) => string, add: (a: number, b: number) => void) => { let s = -1; for (let i = 0; i <= n; i++) { const c = i < n ? f(i) : '.'; if (!pass(c)) { if (s < 0) s = i; } else if (s >= 0) { add(s, i); s = -1; } } };
  for (let j = 0; j <= p.d; j++) run(p.w, i => at(p.h, j * p.w + i), (a, b) => o!.push([X + a, Z + j, X + b, Z + j, 0.09])); for (let i = 0; i <= p.w; i++) run(p.d, j => at(p.v, j * (p.w + 1) + i), (a, b) => o!.push([X + i, Z + a, X + i, Z + b, 0.09]));
  for (let j = 0; j <= p.d; j++) for (let i = 0; i <= p.w; i++) { const x = X + i, z = Z + j; if (at(p.post, j * (p.w + 1) + i) === 'p' && !o.some(s => x >= Math.min(s[0], s[2]) && x <= Math.max(s[0], s[2]) && z >= Math.min(s[1], s[3]) && z <= Math.max(s[1], s[3]))) o.push([x - 0.02, z, x + 0.02, z, 0.1]); } cut.set(p, o); return o;
}
const doors = new WeakMap<Plan, [number, number][]>();
/** 人の道に使う点：扉の内と外、建物の四すみの外、歩けるますの中心 */
export function waysIn(p: Plan): [number, number][] { let o = doors.get(p); if (o) return o; o = []; const X = -p.w / 2, Z = -p.d / 2, go = reach(p); for (let j = 0; j <= p.d; j++) for (let i = 0; i < p.w; i++) if (at(p.h, j * p.w + i) === 'd') o.push([X + i + 0.5, Z + j - 0.6], [X + i + 0.5, Z + j + 0.6]); for (let j = 0; j < p.d; j++) for (let i = 0; i <= p.w; i++) if (at(p.v, j * (p.w + 1) + i) === 'd') o.push([X + i - 0.6, Z + j + 0.5], [X + i + 0.6, Z + j + 0.5]); for (const a of [-1, 1]) for (const b of [-1, 1]) o.push([a * (p.w / 2 + 0.6), b * (p.d / 2 + 0.6)]); if (p.set.length || o.length > 12) for (const k of go) { const i = k % p.w, j = (k / p.w) | 0; if ((i + j) % 2 === 0) o.push(cellAt(p, i, j)); } doors.set(p, o); return o; }
export const inside = (p: Plan, x: number, z: number, pad = 0) => Math.abs(x) < p.w / 2 + pad && Math.abs(z) < p.d / 2 + pad;
export const covered = (p: Plan, x: number, z: number) => inside(p, x, z) && at(p.roof, Math.floor(z + p.d / 2) * p.w + Math.floor(x + p.w / 2)) !== '.';

// ---------- 用途と、完成済みの型 ----------
export type Use = 'saw' | 'flour' | 'smith' | 'pottery' | 'weave' | 'kitchen' | 'stone' | 'store' | 'home' | 'free';
export const USES: Record<Use, { name: string; icon: string; want: FixKind[]; mach?: string; note: string }> = {
  saw: { name: '製材所', icon: '🪚', want: ['mill', 'workbench', 'storage'], mach: 'saw', note: '丸太から、板材と角材を作る' }, flour: { name: '製粉所', icon: '🌾', want: ['mill', 'storage'], mach: 'grind', note: '穀物や木の実を、粉にする' }, smith: { name: '鍛冶屋', icon: '⚒️', want: ['furnace', 'anvil', 'workbench', 'storage'], note: '金属の道具と部品を作る' }, pottery: { name: '陶器工房', icon: '🏺', want: ['potter', 'furnace', 'storage'], note: '粘土から、食器・つぼ・れんがを作る' }, weave: { name: '織物工房', icon: '🧵', want: ['loom', 'storage'], note: '植物の繊維や羊毛から、布と服を作る' }, kitchen: { name: '調理場', icon: '🍲', want: ['stove', 'storage'], note: '料理と、長持ちする保存食を作る' }, stone: { name: '石材工房', icon: '🪨', want: ['mason', 'storage'], note: '石を切って、建物の材料にする' }, store: { name: '倉庫', icon: '📦', want: ['storage'], note: '材料をしまう' }, home: { name: '家', icon: '🏠', want: ['bed'], note: '眠る所' }, free: { name: '建物', icon: '🏗️', want: [], note: '使い道を決めない' }
};
export const USE_KINDS = Object.keys(USES) as Use[];
/** 用途に足りない設備 */ export const lacking = (use: Use, have: string[]) => USES[use].want.filter(k => !have.includes(k));
/** まわりを壁で囲んだ箱。wall と window は壁の記号、奥と左右に窓、正面に扉 */
export function boxed(w: number, d: number, wall: string, win: string, floor: string, roof: string, set: Fix[], doorAt = Math.floor(w / 2), wide = 1): Plan {
  const p = blank(w, d); p.floor = floor.repeat(w * d); p.roof = roof.repeat(w * d); const h = [...p.h], v = [...p.v], q = [...p.post]; for (let i = 0; i < w; i++) { h[i] = i % 3 === 1 ? win : wall; h[d * w + i] = i >= doorAt && i < doorAt + wide ? 'd' : i % 3 === 0 && w > 4 ? win : wall; } for (let j = 0; j < d; j++) { v[j * (w + 1)] = j % 3 === 1 ? win : wall; v[j * (w + 1) + w] = j % 3 === 1 ? win : wall; } for (let j = 0; j <= d; j++) for (let i = 0; i <= w; i++) if ((i === 0 || i === w) && (j === 0 || j === d) || (i % 3 === 0 && j % 3 === 0 && i > 0 && j > 0 && i < w && j < d && !set.some(f => cellsOf(f).some(([a, b]) => FIXES[f[0]].size > 1 && a < i && i <= a + 1 && b < j && j <= b + 1 && i > f[1] && i < f[1] + 2 && j > f[2] && j < f[2] + 2)))) q[j * (w + 1) + i] = 'p';
  return { ...p, h: h.join(''), v: v.join(''), post: q.join(''), set };
}
export const READY: Record<Exclude<Use, 'free'>, Plan> = {
  saw: boxed(6, 5, 'w', 'o', 'e', 'b', [['mill', 0, 0, 0], ['workbench', 5, 1, 3], ['storage', 5, 3, 3], ['storage', 3, 0, 0]]), flour: boxed(5, 4, 'm', 'o', 'e', 't', [['mill', 0, 0, 0], ['storage', 4, 1, 3]], 3), smith: boxed(5, 5, 'm', 'o', 'e', 't', [['furnace', 0, 0, 0], ['anvil', 2, 1, 0], ['workbench', 4, 1, 3], ['storage', 4, 3, 3]]), pottery: boxed(5, 4, 'm', 'o', 'e', 't', [['potter', 1, 0, 0], ['furnace', 4, 0, 0], ['storage', 0, 2, 1]]), weave: boxed(4, 4, 'w', 'o', 'b', 't', [['loom', 1, 0, 0], ['storage', 3, 1, 3]]), kitchen: boxed(4, 4, 'm', 'o', 'e', 't', [['stove', 0, 0, 0], ['storage', 3, 0, 0]]), stone: boxed(4, 4, '.', '.', 'e', 't', [['mason', 1, 1, 0], ['storage', 3, 0, 0]]), store: boxed(4, 4, 'm', 'o', 'e', 't', [['storage', 0, 0, 0], ['storage', 1, 0, 0], ['storage', 2, 0, 0], ['storage', 3, 0, 0]]), home: boxed(4, 4, 'm', 'o', 'b', 't', [['bed', 0, 1, 0], ['bed', 3, 1, 0], ['storage', 1, 0, 0]])
};
export const isUse = (u: unknown): u is Use => USE_KINDS.includes(u as Use);
/** できあがっている建物か */ export const done = (h: House) => h.kind === 'hall' && !!h.plan && (h.stage ?? 0) >= stepsOf(h.plan);
