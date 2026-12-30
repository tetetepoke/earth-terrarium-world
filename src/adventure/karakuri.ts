// 自由な機械の組み立て（画面を使わない）。板の上に部品を置き、回転の向き・速さ・ねじる力・動力が、部品から部品へ伝わるのを計算する。
// 決まり：歯車は、歯がちょうどかみ合う間隔だけで回る。同じ中心の部品は、軸を通すと一緒に回る。ベルトとロープは滑車どうし。
// クランクは回転を往復に変える。つじつまの合わない組み方（輪になった歯車など）は、かんで止まる
import { MACHINES, runOf, type Mach, type Run } from './machines';

export type Kind = 'source' | 'gear1' | 'gear2' | 'gear3' | 'pulley1' | 'pulley2' | 'pulley3' | 'axle' | 'crank' | 'wheel' | 'stone' | 'saw' | 'hammer' | 'piston' | 'load';
/** 部品：種類、横、縦、面（0 奥・1 手前） */ export type Part = [Kind, number, number, 0 | 1];
/** つなぐ物：ベルト・ロープ、部品の番号2つ、たすきがけ */ export type Link = ['belt' | 'rope', number, number, 0 | 1];
export interface Kara { parts: Part[]; links: Link[]; /** ピストンの使い道 */ use?: 'blow' | 'pump' }
export const W = 16, H = 12, MAX_PARTS = 24, MAX_LINKS = 10, /** クランクの棒がとどく長さ */ ROD = 6;
export interface Def { name: string; icon: string; r: number; /** 回る物か、往復する物か、つるす物か */ way: 'turn' | 'slide' | 'hang' | 'axle'; cost: Record<string, number>; teeth?: number; pull?: number; mach?: Mach; note: string }
export const DEFS: Record<Kind, Def> = {
  source: { name: '水車の軸', icon: '🎡', r: 1, way: 'turn', cost: {}, note: '水車から来る力。軸を通して、ほかの部品へ伝える' },
  axle: { name: '回転軸', icon: '➖', r: 0.3, way: 'axle', cost: { axle: 1 }, note: '同じ中心にある、奥と手前の部品を、一緒に回す' },
  gear1: { name: '歯車・小', icon: '⚙️', r: 1, way: 'turn', teeth: 8, cost: { gear: 1 }, note: '8枚の歯。かみ合う相手と、逆に回る' }, gear2: { name: '歯車・中', icon: '⚙️', r: 2, way: 'turn', teeth: 16, cost: { gear: 2 }, note: '16枚の歯' }, gear3: { name: '歯車・大', icon: '⚙️', r: 3, way: 'turn', teeth: 24, cost: { gear: 3 }, note: '24枚の歯。小さい歯車を回すと、3倍速くなる' },
  pulley1: { name: '滑車・小', icon: '⭕', r: 0.9, way: 'turn', pull: 1, cost: { pulley: 1 }, note: 'ベルトやロープをかける輪' }, pulley2: { name: '滑車・中', icon: '⭕', r: 1.8, way: 'turn', pull: 2, cost: { pulley: 2 }, note: '小の2倍の大きさ' }, pulley3: { name: '滑車・大', icon: '⭕', r: 2.7, way: 'turn', pull: 3, cost: { pulley: 3 }, note: '小の3倍の大きさ' },
  crank: { name: 'クランク', icon: '🔧', r: 0.9, way: 'turn', cost: { crank: 1 }, note: '回る動きを、行ったり来たりの動きに変える。まっすぐ先の部品と棒でつながる' },
  wheel: { name: '車輪', icon: '🛞', r: 2, way: 'turn', cost: { wheel: 1 }, note: '回して走る輪。速さが分かる' }, stone: { name: '石臼', icon: '🌾', r: 2, way: 'turn', mach: 'grind', cost: { stone: 8, fitting: 1 }, note: '1分に90回転くらいで、よく粉になる' },
  saw: { name: 'のこぎり', icon: '🪚', r: 1, way: 'slide', mach: 'saw', cost: { iron_bar: 2, fitting: 2 }, note: 'クランクで動かす。1分に60往復くらいがよい' }, hammer: { name: '大きな槌', icon: '⚒️', r: 1, way: 'slide', mach: 'forge', cost: { iron_bar: 4, log: 1, stone: 4 }, note: 'クランクで動かす。重いので、ゆっくり強く' },
  piston: { name: 'ピストン', icon: '🌬️', r: 1, way: 'slide', mach: 'blow', cost: { piston: 1 }, note: 'クランクで動かす。炉に風を送るか、水をくみ上げる' }, load: { name: '荷物', icon: '📦', r: 1, way: 'hang', cost: { rope: 1 }, note: 'ロープで滑車につるす。重さ120 kg。回すと、持ち上がる' }
};
export const KINDS = Object.keys(DEFS) as Kind[]; export const isGear = (k: Kind) => !!DEFS[k].teeth, isPulley = (k: Kind) => !!DEFS[k].pull;
/** 仕事をする部品。1つの機械に1つだけ */ export const WORKER = (k: Kind) => !!DEFS[k].mach;
const dist = (a: Part, b: Part) => Math.hypot(a[1] - b[1], a[2] - b[2]), same = (a: Part, b: Part) => a[1] === b[1] && a[2] === b[2];
export const meshes = (a: Part, b: Part) => isGear(a[0]) && isGear(b[0]) && a[3] === b[3] && Math.abs(dist(a, b) - DEFS[a[0]].r - DEFS[b[0]].r) < 0.02;
/** そこに置けないわけ。置けるなら null */
export function clash(k: Kara, p: Part, skip = -1): string | null {
  const d = DEFS[p[0]]; if (p[1] < d.r - 0.01 || p[1] > W - d.r + 0.01 || p[2] < d.r - 0.01 || p[2] > H - d.r + 0.01) return '板からはみ出します'; for (let i = 0; i < k.parts.length; i++) { if (i === skip) continue; const q = k.parts[i]; if (p[0] === 'axle' || q[0] === 'axle') { if (p[0] === q[0] && same(p, q)) return 'もう軸があります'; continue; } if (p[0] === 'source' && q[0] === 'source') return '水車の軸は1つだけです'; if (WORKER(p[0]) && WORKER(q[0])) return '仕事をする部品は、1つの機械に1つだけです'; if (p[3] === q[3] && dist(p, q) < d.r + DEFS[q[0]].r - 0.01) return `「${DEFS[q[0]].name}」とぶつかります`; } return null;
}
/** 部品のつながりがあるか（置く所の手助けに使う） */
function joins(k: Kara, p: Part, q: Part): boolean { if (same(p, q)) return p[0] === 'axle' ? DEFS[q[0]].way === 'turn' : q[0] === 'axle' ? DEFS[p[0]].way === 'turn' : DEFS[p[0]].way === 'turn' && DEFS[q[0]].way === 'turn' && p[3] !== q[3]; if (meshes(p, q)) return true; const slide = DEFS[p[0]].way === 'slide' ? p : DEFS[q[0]].way === 'slide' ? q : null, o = slide === p ? q : p; void k; return !!slide && o[0] === 'crank' && inLine(o, slide); }
const inLine = (c: Part, s: Part) => (c[1] === s[1] || c[2] === s[2]) && dist(c, s) >= 2 && dist(c, s) <= ROD;
/** 選んでいる部品 near につながる、いちばんよい置き場所。無ければ、近い空き。板がいっぱいなら null */
export function spotFor(k: Kara, kind: Kind, near: number): Part | null {
  const q = k.parts[near], c = q ?? (['gear1', 7, 6, 0] as Part); let best: Part | null = null, m = Infinity; for (const z of [0, 1] as const) for (let x = 0; x <= W; x++) for (let y = 0; y <= H; y++) { const p: Part = [kind, x, y, z]; const d = dist(p, c), s = d + (z !== c[3] ? 0.4 : 0) + (q && joins(k, p, q) ? (same(p, q) && kind !== 'axle' && q[0] !== 'axle' ? 5 : 0) + (x > c[1] ? 0 : 0.3) : 60) + (kind === 'load' && y <= c[2] ? 20 : 0) + (isPulley(kind) && q && isPulley(q[0]) && d < 5 ? 8 : 0); if (s < m && !clash(k, p)) { m = s; best = p; } } return best;
}
/** 作るのに要る物 */
export function bill(k: Kara | undefined): Record<string, number> { const o: Record<string, number> = {}; if (!k) return o; const add = (c: Record<string, number>) => { for (const [i, n] of Object.entries(c)) o[i] = (o[i] ?? 0) + n; }; for (const p of k.parts) add(DEFS[p[0]].cost); for (const l of k.links) add(l[0] === 'belt' ? { belt: 1 } : { rope: 1 }); return o; }

// ---------- 伝わり方 ----------
/** 1組ごとに残る力。伝えられるねじる力の限り [N·m]（小さい滑車の側で） */
export const KEEP = { gear: 0.94, belt: 0.92, rope: 0.85, rod: 0.9 } as const, GRIP = { belt: 520, rope: 130 } as const;
const TWIST = 60 / (2 * Math.PI), LOAD = 120 * 9.81, /** 巻き取る胴の半径 [m]：小の滑車が0.15 m */ DRUM = 0.15, ROLL = 0.45;
export type State = 'turn' | 'still' | 'jam' | 'slip' | 'heavy' | 'loose';
/** 部品1つのようす。rpm：正は右回り。twist [N·m]、watts：そこを通る力 */
export interface Move { rpm: number; twist: number; watts: number; state: State; /** 力をくれる部品と、受けとる部品 */ from: number; via: number }
export interface Result { moves: Move[]; links: ('ok' | 'slip' | 'bad' | 'still')[]; /** 仕事をする部品の番号と、機械としての動き */ work: number; mach: Mach | null; run: Run | null; ok: boolean; why: string; /** 往復する部品と、動かすクランク */ rods: [number, number][]; /** 荷物の上がる速さ・車輪の走る速さ [m/秒] */ lift: number; roll: number; used: number }
interface Edge { a: number; b: number; k: number; keep: number; link: number; grip?: number }
export function solve(k: Kara, watts: number, rpm: number): Result {
  const P = k.parts, n = P.length, body = P.map((_, i) => i), root = (i: number): number => body[i] === i ? i : body[i] = root(body[i]), out: Result = { moves: P.map(() => ({ rpm: 0, twist: 0, watts: 0, state: 'still', from: -1, via: -1 })), links: k.links.map(() => 'still'), work: P.findIndex(p => WORKER(p[0])), mach: null, run: null, ok: false, why: '', rods: [], lift: 0, roll: 0, used: 0 }, name = (i: number) => DEFS[P[i][0]].name; if (out.work >= 0) { const m = DEFS[P[out.work][0]].mach!; out.mach = m === 'blow' && k.use === 'pump' ? 'pump' : m; }
  for (let i = 0; i < n; i++) if (P[i][0] === 'axle') for (let j = 0; j < n; j++) if (j !== i && same(P[i], P[j]) && DEFS[P[j][0]].way === 'turn') body[root(j)] = root(i);
  const src = P.findIndex(p => p[0] === 'source'), edges: Edge[] = [], hang: [number, number, number][] = [];
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) if (meshes(P[i], P[j])) edges.push({ a: i, b: j, k: -DEFS[P[i][0]].teeth! / DEFS[P[j][0]].teeth!, keep: KEEP.gear, link: -1 });
  k.links.forEach((l, i) => { const a = P[l[1]], b = P[l[2]]; if (!a || !b) return void (out.links[i] = 'bad'); if (isPulley(a[0]) && isPulley(b[0]) && a[3] === b[3]) edges.push({ a: l[1], b: l[2], k: DEFS[a[0]].pull! / DEFS[b[0]].pull! * (l[3] ? -1 : 1), keep: KEEP[l[0]], link: i, grip: GRIP[l[0]] }); else if (l[0] === 'rope' && (isPulley(a[0]) && b[0] === 'load' || a[0] === 'load' && isPulley(b[0]))) { const [d, w] = b[0] === 'load' ? [l[1], l[2]] : [l[2], l[1]]; if (P[w][2] > P[d][2]) hang.push([d, w, i]); else out.links[i] = 'bad'; } else out.links[i] = 'bad'; });
  P.forEach((p, j) => { if (DEFS[p[0]].way !== 'slide') return; let b = -1, m = Infinity; P.forEach((c, i) => { if (c[0] === 'crank' && inLine(c, p) && dist(c, p) < m) { m = dist(c, p); b = i; } }); if (b >= 0) out.rods.push([b, j]); });
  if (src < 0) return { ...out, why: '「水車の軸」を置くと、力が来ます' }; if (watts < 5 || rpm <= 0) return { ...out, why: '水車の力が来ていません' };
  const cut = new Set<number>(); for (let round = 0; ; round++) {
    // 回る向きと速さを、源から順に広げる
    const w = new Map<number, number>([[root(src), rpm]]), up = new Map<number, Edge & { dir: 1 | -1 }>(), order = [root(src)]; let bad: Edge | null = null;
    for (let q = 0; q < order.length && !bad; q++) for (const e of edges) { if (cut.has(e.link) && e.link >= 0) continue; const A = root(e.a), B = root(e.b), at = order[q]; if (A !== at && B !== at) continue; if (A === B) { bad = e; break; } const to = A === at ? B : A, v = A === at ? w.get(at)! * e.k : w.get(at)! / e.k, old = w.get(to); if (old === undefined) { w.set(to, v); up.set(to, { ...e, dir: A === at ? 1 : -1 }); order.push(to); } else if (Math.abs(old - v) > Math.abs(old) * 0.01) { bad = e; break; } }
    if (bad) { for (let i = 0; i < n; i++) if (w.has(root(i))) out.moves[i].state = 'jam'; for (const [, s] of out.rods) if (out.moves[out.rods.find(r => r[1] === s)![0]].state === 'jam') out.moves[s].state = 'jam'; if (bad.link >= 0) out.links[bad.link] = 'bad'; const g = bad.link < 0; return { ...out, why: g ? `「${name(bad.a)}」と「${name(bad.b)}」が、たがいに逆へ回そうとして、かんで止まりました。輪になった所を1つ外してみましょう` : 'ベルトと歯車で、回る速さか向きが食いちがい、止まりました。どちらかを外してみましょう' }; }
    // 要る力を、先の方から集める
    const need = new Map<number, number>(), add = (b: number, x: number) => need.set(b, (need.get(b) ?? 0) + x), ends: { i: number; body: number; want: number; rpm: number }[] = [], speed = (i: number) => Math.abs(w.get(root(i)) ?? 0);
    for (let i = 0; i < n; i++) { const m = i === out.work ? MACHINES[out.mach!] : null, rod = out.rods.find(r => r[1] === i), d = P[i][0], v = rod ? speed(rod[0]) : speed(i); if (m && (DEFS[d].way === 'turn' || rod) && v > 0) ends.push({ i, body: root(rod ? rod[0] : i), want: m.watts * Math.min(1, v / m.rpm) / (rod ? KEEP.rod : 1), rpm: v }); else if (d === 'wheel' && v > 0) ends.push({ i, body: root(i), want: 6 * v, rpm: v }); } for (const [d, l] of hang) { const v = speed(d); if (v > 0) ends.push({ i: l, body: root(d), want: LOAD * DRUM * DEFS[P[d][0]].pull! * v / TWIST, rpm: v }); }
    for (const e of ends) add(e.body, e.want); for (let q = order.length - 1; q > 0; q--) { const e = up.get(order[q])!, x = need.get(order[q]) ?? 0; if (x) add(root(e.dir > 0 ? e.a : e.b), x / e.keep); }
    const total = need.get(root(src)) ?? 0, part = total ? Math.min(1, watts / total) : 1;
    // ベルトとロープは、強く引くとすべる
    let slip = -1; for (const [b, e] of up) if (e.grip && (need.get(b) ?? 0) * part / Math.max(0.01, Math.abs(w.get(b)!)) * TWIST > e.grip * DEFS[P[e.dir > 0 ? e.b : e.a][0]].pull!) { slip = e.link; break; } if (slip >= 0 && round < MAX_LINKS + 1) { cut.add(slip); continue; }
    // 重さに負けたら、つながっている所が全部止まる
    let heavy = -1; for (const e of ends) { if (e.i === out.work) continue; if (P[e.i][0] === 'load' && part < 0.999) heavy = e.i; } if (out.work >= 0) { const e = ends.find(x => x.i === out.work); if (e) { const M = MACHINES[out.mach!], got = e.want * part * (DEFS[P[e.i][0]].way === 'slide' ? KEEP.rod : 1), r = runOf(M, got, e.rpm), fast = e.rpm > M.rpm * 4; out.run = fast ? { ...r, pace: 0, why: '速すぎて、はねてしまい、仕事になりません。歯車で遅くしましょう' } : r; if (!r.pace && got / e.rpm < M.watts / M.rpm * M.start) heavy = e.i; } }
    const move = heavy < 0; for (let i = 0; i < n; i++) { const b = root(i), v = w.get(b), o = out.moves[i]; if (v === undefined) { if (DEFS[P[i][0]].way === 'turn') o.state = 'loose'; continue; } const f = (need.get(b) ?? 0) * part; o.state = move ? 'turn' : 'heavy'; o.rpm = move ? Math.round(v * 10) / 10 : 0; o.watts = Math.round(f); o.twist = Math.round(f / Math.abs(v) * TWIST * 10) / 10; const e = up.get(b); o.from = e ? e.dir > 0 ? e.a : e.b : -1; o.via = e ? e.dir > 0 ? e.b : e.a : src; }
    for (const [c, s] of out.rods) out.moves[s] = { ...out.moves[c], from: c, state: out.moves[c].state === 'loose' ? 'still' : out.moves[c].state }; for (const [d, l, i] of hang) { out.moves[l] = { ...out.moves[d], from: d, state: out.moves[d].state === 'loose' ? 'still' : out.moves[d].state }; if (out.links[i] !== 'bad') out.links[i] = out.moves[d].rpm ? 'ok' : 'still'; if (out.moves[d].rpm) out.lift = Math.round(Math.abs(out.moves[d].rpm) / TWIST * DRUM * DEFS[P[d][0]].pull! * 100) / 100; }
    for (const e of edges) if (e.link >= 0) out.links[e.link] = cut.has(e.link) ? 'slip' : w.has(root(e.a)) && move ? 'ok' : 'still'; const wh = P.findIndex((p, i) => p[0] === 'wheel' && out.moves[i].rpm); if (wh >= 0) out.roll = Math.round(Math.abs(out.moves[wh].rpm) / TWIST * ROLL * 100) / 100; out.used = move ? Math.round(total * part) : 0;
    const link = out.work >= 0 && DEFS[P[out.work][0]].way === 'slide' && !out.rods.some(r => r[1] === out.work), bad2 = out.links.indexOf('bad');
    if (heavy >= 0) { out.run = out.run && { ...out.run, pace: 0 }; out.why = `「${name(heavy)}」が重くて、回りません。歯車を大きい方へかみ合わせて遅くすると、力が強くなります`; } else if (cut.size) out.why = `${k.links[[...cut][0]][0] === 'belt' ? 'ベルト' : 'ロープ'}がすべっています。歯車にするか、手前で速く回して、ねじる力を小さくしましょう`; else if (bad2 >= 0) out.why = k.links[bad2][0] === 'rope' ? 'ロープは、同じ面の滑車どうしか、滑車とその下の荷物につなぎます' : 'ベルトは、同じ面の滑車どうしにかけます'; else if (link) out.why = `「${name(out.work)}」が動いていません。たてか横にまっすぐならんだ所に、クランクを置きましょう`; else if (order.length === 1 && n > 1 && !P.some((p, i) => p[0] !== 'axle' && i !== src && root(i) === root(src))) out.why = P.some((p, i) => p[0] === 'axle' && same(p, P[src]) && i !== src) ? '軸に、歯車や滑車を重ねましょう。面を「奥」と「手前」で変えると、重ねられます' : '水車の軸から、力が出ていません。中心に「回転軸」を通して、もう片方の面に歯車を重ねましょう'; else if (out.work >= 0) out.why = out.run ? out.run.why : `「${name(out.work)}」まで、力がとどいていません`; else if (out.lift) out.why = `荷物が、1秒に${out.lift} m 上がります`; else if (out.roll) out.why = `車輪が、1秒に${out.roll} m 走る速さで回っています`; else out.why = '回っています。先に、石臼やのこぎりを付けると、仕事をします';
    out.ok = move && !cut.size && bad2 < 0 && (out.work < 0 ? out.moves.some((m, i) => m.rpm !== 0 && i !== src) : (out.run?.pace ?? 0) > 0); return out;
  }
}
/** 絵のための、それぞれの部品の角度 [ラジアン、右回りが正]。歯車は、歯と歯がかみ合う */
export function angles(k: Kara, r: Result, turn: number): number[] {
  const memo = new Map<number, number>(), P = k.parts, body = (via: number): number => { const old = memo.get(via); if (old !== undefined) return old; memo.set(via, 0); const f = r.moves[via].from; let a = turn; if (f >= 0) { const A = P[f], B = P[via], t = body(r.moves[f].via); if (isGear(A[0]) && isGear(B[0])) { const x = Math.atan2(B[2] - A[2], B[1] - A[1]), n = DEFS[B[0]].teeth!; a = x + Math.PI - Math.PI / n + (x - t) * DEFS[A[0]].teeth! / n; } else { const l = k.links.find(q => (q[1] === f && q[2] === via) || (q[2] === f && q[1] === via)); a = t * (DEFS[A[0]].pull ?? 1) / (DEFS[B[0]].pull ?? 1) * (l?.[3] ? -1 : 1); } } memo.set(via, a); return a; };
  return P.map((_, i) => r.moves[i].via >= 0 ? body(r.moves[i].via) : 0);
}
const cache = new WeakMap<Kara, Map<string, Result>>();
/** 同じ組み立て・同じ力なら、前の計算を使う */
export function solved(k: Kara, watts: number, rpm: number): Result { let m = cache.get(k); if (!m) cache.set(k, m = new Map()); const key = `${Math.round(watts)}/${Math.round(rpm * 10)}`; let r = m.get(key); if (!r) { if (m.size > 40) m.clear(); m.set(key, r = solve(k, watts, rpm)); } return r; }
/** 記録の形 */
export function validKara(v: unknown): v is Kara { const k = v as Kara, int = (x: unknown, a: number, b: number) => Number.isInteger(x) && (x as number) >= a && (x as number) <= b; return !!k && Array.isArray(k.parts) && k.parts.length <= MAX_PARTS && k.parts.every(p => Array.isArray(p) && p.length === 4 && Object.prototype.hasOwnProperty.call(DEFS, p[0]) && int(p[1], 0, W) && int(p[2], 0, H) && int(p[3], 0, 1)) && Array.isArray(k.links) && k.links.length <= MAX_LINKS && k.links.every(l => Array.isArray(l) && l.length === 4 && (l[0] === 'belt' || l[0] === 'rope') && int(l[1], 0, k.parts.length - 1) && int(l[2], 0, k.parts.length - 1) && l[1] !== l[2] && int(l[3], 0, 1)) && (k.use === undefined || k.use === 'blow' || k.use === 'pump'); }
/** 部品を1つ外す。つながっていたベルトとロープも外れる */
export function without(k: Kara, i: number): Kara { return { ...k, parts: k.parts.filter((_, j) => j !== i), links: k.links.filter(l => l[1] !== i && l[2] !== i).map(l => [l[0], l[1] - +(l[1] > i), l[2] - +(l[2] > i), l[3]] as Link) }; }
/** お手本。ここから変えて遊べる */
export const SAMPLES: { name: string; note: string; k: Kara }[] = [
  { name: '粉ひき', note: '大きい歯車から小さい歯車へ2回。9倍速くなる', k: { parts: [['source', 3, 6, 1], ['axle', 3, 6, 0], ['gear3', 3, 6, 0], ['gear1', 7, 6, 0], ['axle', 7, 6, 0], ['gear3', 7, 6, 1], ['gear1', 11, 6, 1], ['axle', 11, 6, 0], ['stone', 11, 6, 0]], links: [] } },
  { name: '送風機', note: '滑車とベルトで遠くへ伝え、クランクでピストンを押す', k: { parts: [['source', 3, 6, 1], ['axle', 3, 6, 0], ['pulley3', 3, 6, 0], ['pulley2', 9, 6, 0], ['axle', 9, 6, 0], ['crank', 9, 6, 1], ['piston', 13, 6, 1]], links: [['belt', 2, 3, 0]] } },
  { name: '荷上げ', note: '小さい歯車で大きい歯車を回し、力を強くしてつり上げる', k: { parts: [['source', 3, 5, 1], ['axle', 3, 5, 0], ['gear1', 3, 5, 0], ['gear3', 7, 5, 0], ['axle', 7, 5, 0], ['pulley1', 7, 5, 1], ['load', 7, 10, 1]], links: [['rope', 5, 6, 0]] } }
];
