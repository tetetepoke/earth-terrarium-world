// 動物の飼育（画面を使わない）。えさ・人なれ・卵・逃げる・子が生まれる計算は、今までの冒険の livestock.ts をそのまま使う
import { BREED_GAME_SPEED, CAPTURE_LASSO_M, PEN, TRAP, capturable, dailyFodder, fodderFor, penDay, tameLabel, type PenEvent } from '@et/game/livestock';
import { ITEMS } from '@et/game/data';
import { speciesById, type SpeciesDef } from '@et/game/catalog';
import type { House } from './camp';
import type { Beast } from './beasts';
import { DAY_MS } from './nature';

/** 飼っている動物。sp：動物カタログのID、hunger：えさの無かった日数、gen：何世代目か */
export interface Kept { id: number; sp: string; tame: number; hunger: number; gen: number }
export { CAPTURE_LASSO_M, PEN, TRAP, capturable, fodderFor, tameLabel, BREED_GAME_SPEED };
/** 連れて歩ける頭数、わなが動物をとらえる広さ [m]、留守の間に進める日数 */
export const MAX_LED = 3, TRAP_R = 60, MAX_AWAY = 30, HOUR_MS = DAY_MS / 24, TRAP_HOURS = 48;
export const spOf = (k: Pick<Kept, 'sp'>) => speciesById(k.sp)!;
/** 捕まえられる様子か：弱っている、よろけている、または、しゃがんで気づかれずに近づいた */
export const catchable = (b: Beast, now: number, crouch: boolean) => b.mood !== 'dead' && capturable(b.sp) && (b.stunUntil > now || b.hp <= b.sp.hp * 0.6 || (crouch && !b.stalking && (b.mood === 'graze' || b.mood === 'wander')));
const animalsOf = (h: House) => (h.herd ?? []).map(k => ({ uid: k.id, sp: spOf(k), state: 'graze', x: 0, z: 0, timer: 0, kept: { pen: h.id as number | null, tame: k.tame, hunger: k.hunger, gen: k.gen } as { pen: number | null; tame: number; hunger: number; gen: number } | undefined }));
/** えさが何日分あるか */
export function fodderDays(h: House): number { const l = (h.herd ?? []).map(spOf); if (!l.length) return Infinity; const ok = new Set<string>(l.flatMap(fodderFor)); return Object.entries(h.items ?? {}).filter(([i]) => ok.has(i)).reduce((a, [, n]) => a + n, 0) / l.reduce((a, s) => a + dailyFodder(s), 0); }
/** この囲いの動物が食べる物 */
export const fodderOf = (h: House): string[] => [...new Set((h.herd ?? []).flatMap(k => fodderFor(spOf(k)) as string[]))];
export interface PenNews { type: PenEvent['type']; sp: SpeciesDef }
/** 囲いを1日進める */
export function oneDay(h: House, rnd: () => number, newId: () => number): PenNews[] {
  const pen = { id: h.id, x: 0, z: 0, items: Object.entries(h.items ?? {}) as never }, l = animalsOf(h);
  const ev = penDay([pen], l as never, rnd, sp => { const kid = { uid: newId(), sp, state: 'graze', x: 0, z: 0, timer: 0, kept: undefined }; l.push(kid as never); return kid as never; });
  h.herd = l.filter(a => a.kept?.pen === h.id).map(a => ({ id: a.uid, sp: a.sp.id, tame: a.kept!.tame, hunger: a.kept!.hunger, gen: a.kept!.gen })); h.items = Object.fromEntries((pen.items as [string, number][]).filter(([i, n]) => n > 0 && ITEMS[i])); return ev.map(e => ({ type: e.type, sp: speciesById(e.sp)! }));
}
/**
 * 囲いを今の時刻まで進める。遊んでいる間は1日ずつ（えさが無い日が続くと逃げる）。
 * 2日以上たっていたら留守だったとみなし、入れてあったえさの分だけ進める（留守の間は逃げない）
 */
export function keepPen(h: House, now: number, rnd: () => number, newId: () => number, calm = false): PenNews[] {
  if (!h.herd?.length || h.tick === undefined || now < h.tick) { h.tick = now; return []; } const days = Math.floor((now - h.tick) / DAY_MS); if (days < 1) return [];
  if (calm && fodderDays(h) < 1) { h.tick += days * DAY_MS; return []; } // 留守の間は、えさが切れても逃げずに待つ
  if (days === 1) { h.tick += DAY_MS; return oneDay(h, rnd, newId); } const out: PenNews[] = []; for (let i = 0; i < Math.min(days, MAX_AWAY) && fodderDays(h) >= 1; i++) out.push(...oneDay(h, rnd, newId).filter(e => e.type !== 'escaped')); h.tick = now; return out;
}
export interface Wild { key: string; sp: SpeciesDef }
/** わなを今の時刻まで進める。1時間ごとに、まわりの捕まえられる動物1頭あたり 4%（合わせて 40% まで）。かかった動物を返す */
export function setTrap(h: House, now: number, wild: () => Wild[], rnd: () => number): Wild | null {
  if (h.caught) { h.tick = now; return null; } if (h.tick === undefined || now < h.tick) { h.tick = now; return null; } const hours = Math.min(TRAP_HOURS, Math.floor((now - h.tick) / HOUR_MS)); if (hours < 1) return null; h.tick = hours === TRAP_HOURS ? now : h.tick + hours * HOUR_MS;
  const l = wild().filter(w => capturable(w.sp) && w.sp.massKg <= TRAP.maxKg); if (!l.length || rnd() >= 1 - (1 - Math.min(TRAP.maxHour, l.length * TRAP.perAnimalHour)) ** hours) return null; const w = l[Math.min(l.length - 1, Math.floor(rnd() * l.length))]; h.caught = w.sp.id; return w;
}
export const herdText = (l: Kept[]) => [...l.reduce((m, k) => m.set(spOf(k).name, (m.get(spOf(k).name) ?? 0) + 1), new Map<string, number>())].map(([n, c]) => c > 1 ? `${n}×${c}` : n).join('・');
