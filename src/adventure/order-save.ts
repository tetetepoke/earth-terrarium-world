// 仲間への指示の記録の形と確かめ（最初の画面でも読むので、地形や3Dは読み込まない）
import { validDeal, type Deal } from './trade-save';
export type OrderKind = 'level' | 'dig' | 'fill' | 'canal' | 'river' | 'wood' | 'haul' | 'draw' | 'water' | 'fish' | 'mine' | 'scout' | 'trade' | 'smelt' | 'make' | 'run' | 'build';
const ALL: OrderKind[] = ['level', 'dig', 'fill', 'canal', 'river', 'wood', 'haul', 'draw', 'water', 'fish', 'mine', 'scout', 'trade', 'smelt', 'make', 'run', 'build'];
/** 運ぶ物の種類 */ export type Group = 'all' | 'earth' | 'wood' | 'stone' | 'food';
/** 1つの指示。どこまで進んだかは、地面・木・物置そのものから分かるので、途中で閉じても続きからできる */
export interface Order {
  id: number; kind: OrderKind; /** 範囲の中心、向き [度]、半分の幅と奥行き [m] */ lat: number; lon: number; rot: number; w: number; h: number;
  /** できあがりの高さ [m] */ level?: number; /** 頼まれている人（People の key） */ who: string[];
  /** 運ぶ先の物置。null なら現場に積む */ box: number | null; /** 運ぶ元。正は物置、負は指示の現場に積んだ山 */ from?: number; group?: Group;
  /** はじめの量（m³・本・個）と、木と荷物の済んだ数 */ total: number; done: number; state: 'on' | 'pause' | 'done'; made: number;
  /** 掘る鉱石・作る物・建てる物の名前 */ item?: string; /** 機械小屋の中に置く機械と、木の歯車の組の数 */ mach?: string; cogs?: number; /** 備蓄の目標のために、仲間が自分で始めた */ auto?: true;
  /** 隊商の行き先と、わたす物 */ deal?: Deal;
  /** 現場に積んである物と、1個にならない残り [L] */ pile: Record<string, number>; loose: Record<string, number>;
}
export const MAX_TEAM = 40, MAX_ORDERS = 20, MAX_HALF = 12, /** 水路の半分の長さ */ MAX_LONG = 32;
const n = (...l: unknown[]) => l.every(x => Number.isFinite(x)), count = (o: unknown, whole: boolean) => !!o && typeof o === 'object' && !Array.isArray(o) && Object.keys(o).length <= 80 && Object.entries(o).every(([k, v]) => /^[a-z][a-z0-9_]{0,40}$/.test(k) && Number.isFinite(v) && (v as number) >= 0 && (!whole || Number.isInteger(v)));
export function validOrder(p: unknown): p is Order {
  const o = p as Order; return !!o && Number.isInteger(o.id) && o.id > 0 && ALL.includes(o.kind) && n(o.lat, o.lon, o.rot, o.w, o.h, o.total, o.done, o.made) && Math.abs(o.lat) <= 90 && Math.abs(o.lon) <= 180 && o.w > 0 && o.w <= MAX_HALF && o.h > 0 && o.h <= (o.kind === 'canal' ? MAX_LONG : MAX_HALF) && o.total >= 0 && o.done >= 0 && (o.level === undefined || n(o.level))
    && Array.isArray(o.who) && o.who.length <= MAX_TEAM && o.who.every(k => typeof k === 'string' && k.length <= 40) && (o.box === null || Number.isInteger(o.box)) && (o.from === undefined || Number.isInteger(o.from)) && (o.group === undefined || ['all', 'earth', 'wood', 'stone', 'food'].includes(o.group)) && (o.item === undefined || (typeof o.item === 'string' && /^[a-z][a-z0-9_]{0,40}$/.test(o.item))) && (o.deal === undefined || validDeal(o.deal)) && (o.mach === undefined || ['grind', 'saw', 'pump', 'blow', 'forge'].includes(o.mach)) && (o.cogs === undefined || (Number.isInteger(o.cogs) && o.cogs >= 0 && o.cogs <= 3)) && (o.auto === undefined || o.auto === true) && ['on', 'pause', 'done'].includes(o.state) && count(o.pile, true) && count(o.loose, false);
}
/** 備蓄の目標。want：物の名前と、ためておきたい数。food：食べ物を何日分 */
export interface Goals { on: boolean; food: number; want: [string, number][]; /** 炉・水車・機械小屋を、自分たちで建てない */ still?: true; /** 住民は、はじめから全員「おまかせ」。この印の無い前の記録は、開いたときに自動運営を始める */ all?: true }
export const MAX_WANT = 24, freshGoals = (): Goals => ({ on: true, food: 3, want: [], all: true });
export const validGoals = (p: unknown): p is Goals => { const g = p as Goals; return !!g && typeof g.on === 'boolean' && n(g.food) && (g.still === undefined || g.still === true) && (g.all === undefined || g.all === true) && g.food >= 0 && g.food <= 60 && Array.isArray(g.want) && g.want.length <= MAX_WANT && g.want.every(w => Array.isArray(w) && w.length === 2 && typeof w[0] === 'string' && /^[a-z][a-z0-9_]{0,40}$/.test(w[0]) && Number.isInteger(w[1]) && w[1] >= 0 && w[1] <= 999); };
