// 水車と機械（画面を使わない）。流れの速さ・深さ・落差から動力を決め、軸と歯車で伝え、機械を動かす。
// 動力 [W] と回転 [回/分] は物理の式から。機械の1時間の仕事の量は、実際の機械の電力の目安に合わせた概数
import { ITEMS, type ItemDef } from '@et/game/data';
import { DISHES, INGREDIENTS, cookNutrition, methodById } from '@et/game/cooking';
import type { Vec3 } from '@et/sim/cubesphere';
import { toDir } from '../world/geo';
import type { House } from './camp';
import { solved } from './karakuri';

const G = 9.81, RHO = 1000;
/** 水車の直径と幅 [m] */ export const WHEEL_D = 2.4, WHEEL_W = 1;
export type WheelKind = 'over' | 'breast' | 'under' | 'stream';
/** 木で作った水車の効率。よくできた19世紀の水車は、上掛けで約85%、下掛けで約75%とされる。はじめて作る木の水車なので、低めにした */
export const WHEELS: Record<WheelKind, { name: string; note: string; good: number }> = {
  over: { name: '上掛け水車', note: '落ちる水の重さで、上から回る。落差が大きい所で、いちばん力が出る', good: 0.65 }, breast: { name: '胸掛け水車', note: '水が軸の高さあたりに入り、重さで回る', good: 0.5 },
  under: { name: '下掛け水車', note: '小さな落差を、下の羽根で受ける', good: 0.35 }, stream: { name: '流し掛け水車', note: '流れの勢いだけで回る。落差が無いので、力は弱い', good: 0.25 }
};
export interface Flow { /** 流れの速さ [m/秒] */ speed: number; /** 深さ [m] */ depth: number; /** 水車の前と後ろの、水面の高さの差 [m] */ head: number; /** 川に流れている水の全部 [m³/秒]。これより多くは使えない */ most?: number }
export interface Power { kind: WheelKind; /** 水車を通る水 [m³/秒] */ q: number; watts: number; rpm: number }
/** 流れから、水車の動力を決める。落差があれば水の重さ（P＝ρgQHη）、無ければ水の勢い（P＝½ρQv²η） */
export function powerOf(f: Flow): Power {
  const dip = Math.min(0.5, Math.max(0, f.depth)), q = Math.min(1.2, dip * WHEEL_W * f.speed, f.most ?? Infinity), H = Math.min(WHEEL_D, Math.max(0, f.head)), kind: WheelKind = H >= 1.6 ? 'over' : H >= 0.6 ? 'breast' : H >= 0.15 ? 'under' : 'stream';
  const push = 0.5 * RHO * q * f.speed ** 2 * WHEELS.stream.good, fall = kind === 'stream' ? 0 : RHO * G * q * H * WHEELS[kind].good, watts = Math.max(push, fall), rim = watts < 5 ? 0 : fall > push ? Math.min(1.6, 0.6 + 0.5 * Math.sqrt(2 * G * H) * 0.45) : f.speed * 0.4;
  return { kind: fall > push ? kind : 'stream', q: Math.round(q * 1000) / 1000, watts: Math.round(watts), rpm: Math.round(rim * 60 / (Math.PI * WHEEL_D) * 10) / 10 };
}

// ---------- 機械 ----------
export type Mach = 'grind' | 'saw' | 'pump' | 'blow' | 'forge';
export interface Machine { name: string; icon: string; /** 作るのに要る物 */ need: Record<string, number>; /** 調子よく動く回転 [回/分] と、いちばん使える動力 [W] */ rpm: number; watts: number; /** 動きはじめる力。調子よく動くときの、ねじる力に対する割合 */ start: number; /** 1時間にできる回数 */ rate: number; note: string }
export const MACHINES: Record<Mach, Machine> = {
  grind: { name: '製粉機', icon: '🌾', need: { stone: 8, fitting: 1 }, rpm: 90, watts: 800, start: 0.2, rate: 30, note: '重なった石臼を回して、ドングリ・クリ・ヒユの実を粉にする' },
  saw: { name: '製材機', icon: '🪚', need: { iron_bar: 2, fitting: 2 }, rpm: 60, watts: 1500, start: 0.15, rate: 4, note: 'のこぎりを上下に動かして、丸太1本から板を5枚ひく' },
  pump: { name: '揚水ポンプ', icon: '💧', need: { board: 2, pulley: 2, rope: 2 }, rpm: 12, watts: 400, start: 0.1, rate: 40, note: '水をくみ上げて、まわり25 mの畑をしめらせる。空の入れ物にも水をくむ' },
  blow: { name: '送風機', icon: '🌬️', need: { hide: 4, board: 2 }, rpm: 18, watts: 500, start: 0.15, rate: 0, note: '近くの炉（7 m まで）に、休まず強い風を送る' },
  forge: { name: '鍛造機', icon: '⚒️', need: { iron_bar: 4, log: 1, stone: 4 }, rpm: 15, watts: 1200, start: 0.2, rate: 8, note: '重いハンマーを持ち上げて落とす。鉄のかたまりを、むだなくきたえる' }
};
export const isMach = (s: unknown): s is Mach => typeof s === 'string' && Object.prototype.hasOwnProperty.call(MACHINES, s);
/** 軸でつなげる長さ、送風とポンプがとどく広さ [m]、歯車1組の倍率、組めるいちばん多い数 */
export const LINK = 7, BLOW_R = 7, PUMP_R = 25, COG = 3, MAX_COGS = 3;
/** 1組ごとに残る力。木の歯車と、金属の歯車。軸1本ごとに残る力 */
export const TEETH = { gear: 0.9, metal_gear: 0.96 } as const, SHAFT = 0.97;
/** 粉にできる物 */ export const GRIST = ['acorn', 'chestnut', 'amaranth', 'hazelnut'];
/** 入れられる物 */ export const FEED: Record<Mach, string[]> = { grind: GRIST, saw: ['log'], pump: ['bark_container'], blow: [], forge: ['iron_bloom', 'charcoal'] };
/** 1つの機械に入れられる数 */ export const HOPPER = 60;

// 粉とパン。粉のエネルギーは、ひいた実より増えない
const I = ITEMS as Record<string, ItemDef>, FLOUR = 340;
I.flour ??= { ...ITEMS.walnut, id: 'flour', category: 'food', name: '粉', icon: '🥣', atlasId: '', massKg: 0.1, note: '石臼でひいた、木の実や種の粉（100 g）。焼くと消化しやすい', source: '水車の「製粉機」で、ドングリ・クリ・ヒユの実をひく', food: { kcal: FLOUR, protein: 7, fat: 5, carb: 66, vitC: 0, water: 0.01 } } as unknown as ItemDef;
for (const [id, name, icon, ingredients, note] of [['flatbread', '平焼きパン', '🫓', { flour: 2 }, '粉を水でこねて、熱い石の上でうすく焼いたパン'], ['berry_bread', '木の実パン', '🥯', { flour: 2, berries: 1 }, 'あまずっぱい実を入れて焼いたパン']] as [string, string, string, Record<string, number>, string][]) if (!I[id]) { const methods = ['stone_bake', 'grill']; I[id] = { ...ITEMS.cooked_meat, id, name, icon, note, atlasId: '', food: cookNutrition(Object.entries(ingredients).flatMap(([i, n]) => Array<string>(n).fill(i)) as never, methodById(methods[0])!) } as ItemDef; DISHES.push({ id, ingredients, methods } as never); }
if (!(INGREDIENTS as string[]).includes('flour')) (INGREDIENTS as string[]).push('flour');
/** 粉1つに要る数 */ export const gristFor = (i: string) => Math.max(1, Math.ceil(FLOUR / (ITEMS[i].food?.kcal ?? FLOUR) - 1e-9));

export const cogsOf = (h: House) => (h.cogs ?? 0) + (h.fine ?? 0), ratioOf = (h: House) => COG ** cogsOf(h);
/** 機械の動き。watts：とどいた動力、rpm：歯車のあとの回転、pace：いちばん良いときに対する速さ 0〜1 */
export interface Run { watts: number; rpm: number; pace: number; why: string }
export function runOf(m: Machine, watts: number, rpm: number): Run {
  const out = { watts: Math.round(watts), rpm: Math.round(rpm * 10) / 10, pace: 0 }; if (watts < 5 || rpm <= 0) return { ...out, why: '動力が来ていません' };
  // ねじる力＝動力÷回転。歯車で速くするほど、ねじる力は弱くなる
  const have = watts / rpm, full = m.watts / m.rpm; if (have < full * m.start) return { ...out, why: '回す力が足りません。歯車を減らすか、もっと水の力が強い所へ' };
  const fast = Math.min(1, rpm / m.rpm), pace = Math.min(fast, watts / m.watts); if (rpm < m.rpm * 0.12) return { ...out, why: '回るのが遅すぎます。歯車を増やすと速くなります' };
  return { ...out, pace: Math.round(pace * 1000) / 1000, why: pace > 0.85 ? '調子よく動いています' : fast < watts / m.watts ? '力は余っています。歯車を増やすと、もっと速く動きます' : '動いています。水の力が強いほど、速くなります' };
}
/** この動力で、何がどれだけ動くか。歯車は、いちばんよく動く数を選ぶ。part：水が流れている時間の割合 */
export interface Outlook { mach: Mach; cogs: number; /** 1日にできる回数 */ day: number; pace: number }
export function outlook(watts: number, rpm: number, part = 1): Outlook[] {
  const l: Outlook[] = []; for (const [mach, m] of Object.entries(MACHINES) as [Mach, Machine][]) { let best: Outlook | null = null; for (let c = 0; c <= MAX_COGS; c++) { const r = runOf(m, watts * SHAFT * TEETH.gear ** c, rpm * COG ** c); if (r.pace > (best?.pace ?? 0)) best = { mach, cogs: c, pace: r.pace, day: m.rate * r.pace * 24 * part }; } if (best) l.push(best); } return l;
}
/** 1日にできる量の、短い言い方 */
export const dayText = (o: Outlook) => { const n = (v: number) => v >= 10 ? `${Math.round(v)}` : v >= 1 ? v.toFixed(1) : v >= 0.05 ? v.toFixed(2) : '0.05以下'; return o.mach === 'grind' ? `粉 約${n(o.day)}こ` : o.mach === 'saw' ? `板 約${n(o.day * 5)}枚` : o.mach === 'forge' ? `鉄 約${n(o.day)}回` : o.mach === 'pump' ? `水くみ 約${n(o.day)}回` : `強さ ${Math.round(o.pace * 100)}%`; };
/** 軸のつながり：水車から、中継の軸や機械を通って、7 m までずつ伸びる */
export interface Net { /** つながった元 */ from: Map<number, number>; wheel: Map<number, House>; run: Map<number, Run> }
const isPart = (h: House) => h.kind === 'waterwheel' || h.kind === 'shaft' || h.kind === 'mill';
export function network(all: House[], R: number): Net {
  const l = all.filter(isPart), at = new Map(l.map(h => [h.id, toDir(h) as Vec3])), gap = (a: House, b: House) => { const p = at.get(a.id)!, q = at.get(b.id)!; return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) * R; }, from = new Map<number, number>(), wheel = new Map<number, House>(), keep = new Map<number, number>(), run = new Map<number, Run>();
  // いちばん近い物から順につなぐ（木の枝のような形。輪にはならない）
  for (const w of l) if (w.kind === 'waterwheel') { wheel.set(w.id, w); keep.set(w.id, 1); }
  for (;;) { let best: [House, House] | null = null, m = LINK; for (const b of l) if (!wheel.has(b.id)) for (const a of l) if (wheel.has(a.id)) { const g = gap(a, b); if (g < m) { m = g; best = [a, b]; } } if (!best) break; const [a, b] = best; from.set(b.id, a.id); wheel.set(b.id, wheel.get(a.id)!); keep.set(b.id, keep.get(a.id)! * SHAFT); }
  // 水車の動力を、動いている機械で分ける。使いきれない分は、ほかの機械へ回る
  for (const w of l) if (w.kind === 'waterwheel') {
    const on = l.filter(h => h.kind === 'mill' && wheel.get(h.id) === w && isMach(h.mach)), busy = on.filter(h => ready(h)), n = new Map<number, number>(); let left = w.watts ?? 0, wait = [...busy]; const hope = (h: House) => h.kara ? Math.max(1, solved(h.kara, 1e6, w.rpm ?? 0).used) / keep.get(h.id)! : MACHINES[h.mach as Mach].watts / (keep.get(h.id)! * TEETH.gear ** (h.cogs ?? 0) * TEETH.metal_gear ** (h.fine ?? 0)); /* 伝える間に失う分も、もらう */ while (wait.length && left > 1) { const each = left / wait.length, sat = wait.filter(h => hope(h) <= each); if (!sat.length) { for (const h of wait) n.set(h.id, each); break; } for (const h of sat) { const need = hope(h); n.set(h.id, need); left -= need; } wait = wait.filter(h => !sat.includes(h)); }
    for (const h of on) { const m = MACHINES[h.mach as Mach], good = keep.get(h.id)! * TEETH.gear ** (h.cogs ?? 0) * TEETH.metal_gear ** (h.fine ?? 0), got = (n.get(h.id) ?? (w.watts ?? 0) / (busy.length + 1)) * good, K = h.kara && solved(h.kara, got, w.rpm ?? 0), r = K ? K.run && K.run.pace ? K.run : { watts: K.run?.watts ?? 0, rpm: K.run?.rpm ?? 0, pace: 0, why: K.why } : runOf(m, got, (w.rpm ?? 0) * ratioOf(h)); run.set(h.id, busy.includes(h) ? r : { ...r, pace: 0, why: r.pace ? '入れた物が無くなり、止まっています' : r.why }); }
  }
  return { from, wheel, run };
}
/** 動かす物があるか */
export function ready(h: House): boolean { const m = h.mach, i = h.items ?? {}; return m === 'blow' || m === 'pump' || (m === 'grind' ? GRIST.some(g => (i[g] ?? 0) >= gristFor(g)) : m === 'saw' ? (i.log ?? 0) > 0 : m === 'forge' ? (i.iron_bloom ?? 0) > 1 && (i.charcoal ?? 0) > 0 : false); }
/** 1回分の仕事。材料が無ければ null */
function once(m: Mach, i: Record<string, number>): Record<string, number> | null {
  if (m === 'grind') { const g = GRIST.find(x => (i[x] ?? 0) >= gristFor(x)); return g ? { [g]: -gristFor(g), flour: 1 } : null; } if (m === 'saw') return i.log > 0 ? { log: -1, board: 5 } : null; if (m === 'pump') return i.bark_container > 0 ? { bark_container: -1, water_bark: 1 } : null;
  if (m === 'forge') { const n = Math.min(8, i.iron_bloom ?? 0); return n > 1 && i.charcoal > 0 ? { iron_bloom: -n, charcoal: -1, iron_bar: Math.max(1, Math.floor(n * 0.95)) } : null; } return null;
}
/** 1つの機械を min 分進める。part は、1回分のとちゅう。できた数を返す */
export function work(h: House, r: Run | undefined, min: number): Record<string, number> {
  const made: Record<string, number> = {}; if (!isMach(h.mach) || !r?.pace || min <= 0) return made; const m = MACHINES[h.mach]; if (!m.rate) return made; let p = (h.part ?? 0) + min / 60 * m.rate * r.pace, items = { ...h.items };
  while (p >= 1) { const d = once(h.mach, items); if (!d) { p = 0; break; } p -= 1; for (const [i, n] of Object.entries(d)) { items[i] = (items[i] ?? 0) + n; if (!items[i]) delete items[i]; if (n > 0) made[i] = (made[i] ?? 0) + n; } } if (Object.keys(made).length) h.items = items; h.part = Math.round(p * 1000) / 1000; return made;
}
/** できる物。送風機は風だけ */ export const MAKES: Record<Mach, string | null> = { grind: 'flour', saw: 'board', pump: 'water_bark', blow: null, forge: 'iron_bar' };
/** 入っている材料から、これからできる数（できた物はふくまない） */
export function dueOf(h: House): number { const i = h.items ?? {}, m = h.mach; if (m === 'grind') return GRIST.reduce((a, g) => a + Math.floor((i[g] ?? 0) / gristFor(g)), 0); if (m === 'saw') return (i.log ?? 0) * 5; if (m === 'pump') return i.bark_container ?? 0; if (m !== 'forge') return 0; let n = i.iron_bloom ?? 0, c = i.charcoal ?? 0, a = 0; while (n > 1 && c > 0) { const k = Math.min(8, n); a += Math.max(1, Math.floor(k * 0.95)); n -= k; c--; } return a; }
/** 材料を入れたら、動く速さ 0〜1。水が止まっていれば 0 */
export function ableTo(all: House[], h: House, R: number): number { if (!isMach(h.mach)) return 0; const x = { ...h, items: { ...h.items, acorn: 60, log: 1, iron_bloom: 8, charcoal: 1 } }; return network(all.map(q => q.id === h.id ? x : q), R).run.get(h.id)?.pace ?? 0; }
/** その動力で、いちばん速く動く木の歯車の数。動かせなければ pace が 0 */
export function bestCogs(m: Mach, watts: number, rpm: number): { cogs: number; pace: number } { let best = { cogs: 0, pace: 0 }; for (let c = 0; c <= MAX_COGS; c++) { const r = runOf(MACHINES[m], watts * SHAFT * TEETH.gear ** c, rpm * COG ** c); if (r.pace > best.pace + 0.005) best = { cogs: c, pace: r.pace }; } return best; }
/** いちばん長く、さかのぼって進める時間 [分]（30日） */ const MAX_MIN = 30 * 1440;
/** 全部の機械を、今の時刻 [ms] まで進める。できた物があれば true */
export function runAll(all: House[], now: number, R: number): boolean {
  if (!all.some(h => h.kind === 'mill')) return false; let any = false; for (let k = 0; k < 40; k++) { // 材料が切れて動力の分け方が変わるので、少しずつ進める
    const net = network(all, R); let more = false; for (const h of all) if (h.kind === 'mill') { const t = h.tick ?? now; if (now < t) { h.tick = now; continue; } const min = Math.min(MAX_MIN, (now - t) / 1000), step = Math.max(60, MAX_MIN / 40, min / 40), d = Math.min(min, step); if (d < 0.5 && min < 0.5) continue; if (Object.keys(work(h, net.run.get(h.id), d)).length) any = true; h.tick = min - d > 0.5 ? now - (min - d) * 1000 : now; if (min - d > 0.5) more = true; } if (!more) break; }
  return any;
}
const near = (a: House | { lat: number; lon: number }, b: House, R: number) => { const p = toDir(a), q = toDir(b); return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) * R; };
/** その炉に、水車の風が来ているか */
export function blownBy(all: House[], f: House, R: number): boolean { const l = all.filter(h => h.kind === 'mill' && h.mach === 'blow' && near(f, h, R) < BLOW_R); if (!l.length) return false; const net = network(all, R); return l.some(h => (net.run.get(h.id)?.pace ?? 0) >= 0.3); }
/** 畑に、ポンプの水が来ているか */
export function pumpedAt(all: House[], f: { lat: number; lon: number }, R: number, net?: Net): boolean { const l = all.filter(h => h.kind === 'mill' && h.mach === 'pump' && near(f, h, R) < PUMP_R); if (!l.length) return false; const n = net ?? network(all, R); return l.some(h => (n.run.get(h.id)?.pace ?? 0) > 0.05); }
