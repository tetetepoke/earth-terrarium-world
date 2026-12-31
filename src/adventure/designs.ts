// 設計図：自分で考えた建物と機械に、名前を付けて残す（画面を使わない）。材料・部品・動力・建てる時間も、ここで数える
import { ITEMS } from '@et/game/data';
import type { WorldStore } from '../world/store';
import { Camp } from './camp';
import { isUse, shell, validPlan, type Plan, type Use } from './hall';
import { bill, solve, validKara, type Kara } from './karakuri';
import { MACHINES, isMach } from './machines';
import { MORE_PARTS, PARTS } from './parts';

export interface Design { id: number; kind: 'hall' | 'kara'; name: string; at: number; plan?: Plan; use?: Use; kara?: Kara }
export const MAX_DESIGNS = 40, NAME = 16;
export const nameOf = (s: string, or: string) => [...s.replace(/[\u0000-\u001f<>&"'`]/g, '').trim()].slice(0, NAME).join('') || or;
export const validDesign = (v: unknown): v is Design => { const d = v as Design; return !!d && Number.isInteger(d.id) && d.id > 0 && Number.isFinite(d.at) && typeof d.name === 'string' && [...d.name].length >= 1 && [...d.name].length <= NAME && !/[<>&"'`\u0000-\u001f]/.test(d.name) && (d.kind === 'hall' ? validPlan(d.plan) && isUse(d.use) && d.kara === undefined : d.kind === 'kara' && validKara(d.kara) && d.kara.parts.length > 0 && d.plan === undefined); };
export interface Facts { need: [string, number][]; /** そのうち、機械の部品 */ parts: [string, number][]; /** 建てる時間 [分] */ min: number; /** 要る動力 [W] と、ちょうどよい回転 [回/分] */ watts: number; power: { name: string; watts: number; rpm: number }[] }
export function factsOf(d: Pick<Design, 'plan' | 'kara'>): Facts {
  const need = d.plan ? Camp.bill(d.plan) : bill(d.kara), power: Facts['power'] = [], own = new Set([...PARTS, ...MORE_PARTS]); const add = (mach: string | null | undefined, name?: string) => { if (isMach(mach)) power.push({ name: name ?? MACHINES[mach].name, watts: MACHINES[mach].watts, rpm: MACHINES[mach].rpm }); };
  for (const r of d.plan?.run ?? []) add(r.kara ? solve(r.kara, 1e6, 10).mach : r.mach, r.kara && '自分で組み立てた機械'); if (d.kara) add(solve(d.kara, 1e6, 10).mach); const l = Object.entries(need).filter(([i]) => ITEMS[i]); return { need: l, parts: l.filter(([i]) => own.has(i) && i !== 'board'), min: d.plan ? shell(d.plan).min : Math.max(10, (d.kara?.parts.length ?? 0) * 6), power, watts: power.reduce((a, p) => a + p.watts, 0) };
}
type Store = Pick<WorldStore, 'change' | 'designs'>;
/** 残す。同じ番号なら書きかえる。番号を返す（いっぱいなら 0） */
export async function saveDesign(s: Store, d: Omit<Design, 'id' | 'at'> & { id?: number }): Promise<number> { let id = 0; const ok = await s.change(h => { const l = [...(h.designs ?? [])], i = d.id ? l.findIndex(x => x.id === d.id) : -1; if (i < 0 && l.length >= MAX_DESIGNS) return false; id = i < 0 ? Math.max(0, ...l.map(x => x.id)) + 1 : l[i].id; const o = structuredClone({ ...d, id, name: nameOf(d.name, d.kind === 'hall' ? '建物' : '機械'), at: Date.now() }) as Design; if (!validDesign(o)) return false; if (i < 0) l.push(o); else l[i] = o; h.designs = l; return []; }); return ok ? id : 0; }
export const dropDesign = (s: Store, id: number) => s.change(h => { const l = h.designs ?? []; if (!l.some(d => d.id === id)) return false; h.designs = l.filter(d => d.id !== id); return []; });
export const renameDesign = (s: Store, id: number, name: string) => s.change(h => { const l = h.designs ?? []; if (!l.some(d => d.id === id)) return false; h.designs = l.map(d => d.id === id ? { ...d, name: nameOf(name, d.name) } : d); return []; });
