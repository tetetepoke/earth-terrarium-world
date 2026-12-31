// 生産ライン（画面を使わない）：元の材料から、工房・機械を通って、物置や建築現場まで。どこで止まっているかと、そのわけ
import { ITEMS } from '@et/game/data';
import type { House } from './camp';
import { MACHINES, isMach } from './machines';
import { pathOf, type Hop, type Place, type Step } from './planner';

/** 1つの物置に入る重さの目安 [kg]。こえても、持って来た物は入る（無くならない）。新しく作る・採る仕事だけが止まる */
export const ROOM = 12000;
export const massIn = (h: Pick<House, 'items'>) => Object.entries(h.items ?? {}).reduce((a, [i, n]) => a + (ITEMS[i]?.massKg ?? 0) * n, 0);
export const isFull = (h: Pick<House, 'items'>) => massIn(h) >= ROOM;
export const FULL_WHY = '物置がいっぱいです。物置を増やすか、中の物を使ってください';
/** 直すのに要る物。どこでも手に入る物だけ */ export const MEND: Record<string, number> = { log_short: 1, cord: 2 };

export type State = 'done' | 'go' | 'wait' | 'stop';
export interface Stage { icon: string; name: string; state: State }
export interface Line { item: string; /** 行き先 */ to: string; have: number; want: number; stages: Stage[]; state: State; why: string }
const DO: Record<string, [string, string]> = { wood: ['🪓', '伐採'], mine: ['⛏️', '採掘'], gather: ['🧺', '採集'], hunt: ['🏹', '狩り'], draw: ['🥣', '水くみ'], fish: ['🎣', '釣り'], smelt: ['🏺', '炉'], beat: ['⚒️', '鍛冶'], make: ['🔧', '加工'] }, DESK: Record<string, [string, string]> = { workbench: ['🪚', '木工'], potter: ['🏺', 'ろくろ'], loom: ['🧵', '織機'], stove: ['🍲', 'かまど'], mason: ['🪨', '石切り'], anvil: ['⚒️', '金床'] };
const short = (i: string) => (ITEMS[i]?.name ?? i).replace(/（.*）/, '');
/** say：自動運営が付けた、今のようす */
export function lineOf(item: string, have: number, want: number, to: string, icon: string, p: Place, step: Step | null, busy: (item: string, how: string) => boolean, say = '', full = false): Line {
  const path: Hop[] = pathOf(item, p), done = have >= want, at = step ? path.findIndex(h => h.item === step.item) : -1, lack = step?.do === 'lack' ? step.text : '', why = done ? '' : full ? FULL_WHY : lack || (say.startsWith('⚠️') ? say.replace(/^⚠️\s*/, '') : ''), live = !done && path.some(h => busy(h.item, h.how)), state: State = done ? 'done' : why ? 'stop' : live ? 'go' : 'wait';
  const stages = path.map((h, i): Stage => { const [ic, nm] = h.how === 'run' && isMach(h.mach) ? [MACHINES[h.mach].icon, MACHINES[h.mach].name] : h.st ? DESK[h.st] ?? DO.make : DO[h.how] ?? DO.make; return { icon: ic, name: `${nm}・${short(h.item)}`, state: done ? 'done' : busy(h.item, h.how) ? 'go' : why && (i === at || (at < 0 && i === path.length - 1)) ? 'stop' : at >= 0 && i < at ? 'done' : 'wait' }; });
  stages.push({ icon, name: to, state: done ? 'done' : full ? 'stop' : 'wait' }); return { item, to, have, want, stages, state, why: why || (state === 'wait' ? say || '順番を待っています' : state === 'go' ? say : '') };
}
