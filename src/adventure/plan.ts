// 集落全体の計画の計算（画面も保存も使わない）。steward.ts が、遊びの3分ごとに1回だけ呼ぶ。住民の数がふえても、計算は1回
import { CROPS } from '@et/game/village';
import { foodKcal } from '@et/game/people';
import { plotKcal } from './soil';

/** 1人が1日に食べる量 [kcal]（people の stepNeeds と同じ） */ export const EAT = 2000;
/** 植えられる作物のうち、1面が1日にいちばん多くの食べ物を生む物。has：種があるか、近くで採れるか */
export function bestCrop(has: (kind: string) => boolean, land: (kind: string) => { tempC: number; suit: number; soil: number }): { kind: string; kcal: number } | null { let best: { kind: string; kcal: number } | null = null; for (const k of Object.keys(CROPS)) { if (!foodKcal(CROPS[k].seed) || !has(k)) continue; const q = land(k), v = plotKcal(k, q.tempC, q.suit, q.soil); if (v > 120 && v > (best?.kcal ?? 0)) best = { kind: k, kcal: v }; } return best; }
/** 村の畑の上限 */ export const MAX_PLOTS = 120;
/** その土地が、ずっと養えそうな人数。畑の上限まで作ったときの実りと、まわりの狩り・釣り・採集の分（長い試算で4〜6人分だったので5人とする）。kcal：1面が1日に生む量。作物が育たなければ 0 */
export const supports = (kcal: number) => 5 + Math.floor(MAX_PLOTS * kcal * 0.9 / (EAT * 0.95));
/** ほしい畑の数。mouths：今の人と、これから来る人。kcal：1面が1日に生む量。hands：働ける人。畑だけで8割をまかない、残りと不作の備えを、狩り・釣り・採集と蓄えで補う。1人で世話できるのは4面まで。rich：蓄えが十分で、ふやさなくてよい */
export function plotsFor(mouths: number, kcal: number, now: number, hands: number, rich = false): number { return rich ? now : Math.max(now, Math.min(MAX_PLOTS, hands * 4, Math.ceil(mouths * EAT * 0.95 / (kcal * 0.9)))); }
/** 住民の分より多く用意しておく寝る所。食べ物に余裕があるほど、多く */
export const spareFor = (pop: number, days: number, min: number) => days >= Math.max(3, min) ? Math.max(2, Math.min(6, Math.ceil(pop * 0.15))) : 2;
export interface Look { /** 手のあいている人 */ n: number; pop: number; days: number; min: number; aim: number; tight: boolean; /** 畑の仕事の数 */ work: number; /** 焼くと食べられる物の数 */ raw: number; pen: boolean; /** これから作る畑と家の数 */ due: number; /** 今ある材料で建てられるか */ ready: boolean; /** 足りない材料の数 */ lack: number; /** 畑が、ほしい数よりずっと少ないか */ bare?: boolean; /** 近くの食べ物（木の実・獲物・魚）が、採りつくされているか */ dry?: boolean }
/** 手のあいている人を、どの仕事に何人出すか */
export function teams(o: Look): { cook: number; farm: number; herd: number; food: number; build: number; mats: number } {
  const need = o.min > 0 && o.days < o.aim, /* 1回に3〜6つ焼けるので、前の半分の人数で足りる */ cook = o.raw && o.min ? Math.min(1 + Math.floor(o.pop / 12), Math.ceil(o.raw / 10)) : 0, farm = Math.min(Math.ceil(o.work / 4), Math.max(1, Math.ceil(o.pop / 3))), herd = o.pen && o.min ? 1 : 0, rest = Math.max(0, o.n - cook - farm - herd);
  const share = !need ? 0 : o.dry ? 0.1 : o.tight ? o.bare ? 0.5 : 0.7 : o.days < o.min ? 0.45 : 0.3; let food = Math.ceil(rest * share); const build = o.due && o.ready ? Math.max(1, Math.min(o.due, Math.ceil(rest * (o.tight && !o.bare ? 0.15 : 0.3)))) : 0, mats = o.lack ? Math.max(1, Math.min(Math.ceil(o.lack / 3), Math.ceil(rest * (o.dry ? 0.6 : o.tight && !o.bare ? 0.2 : 0.35)))) : 0;
  if (food + build + mats > rest) food = Math.max(rest > 1 ? 1 : 0, rest - build - mats) * (share ? 1 : 0); return { cook, farm, herd, food, build, mats };
}
