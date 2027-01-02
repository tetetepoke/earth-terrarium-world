// 【試作・ゲームには入れていない】集落を1日1回、まとめて進める計算。人口を、固定の上限ではなく、食べ物・水・家・土地・働き手で決める。docs/POPULATION.md の数字のもと
export interface Land { name: string; /** 1面が1日に生む食べ物 [kcal] */ plot: number; /** 歩いて世話できる広さに作れる畑の数 */ plots: number; /** 狩り・釣り・採集で1日に採れる食べ物 [kcal] */ wild: number; /** 水場まで [m] */ water: number; /** 1日に切ってよい木の数（もどる分） */ logs: number }
export interface Rules { /** 1歳になる日数 */ yearDays: number; /** 1人の女性が一生に産む数（暮らしに余裕があるとき） */ births: number; /** 1年に来る移住者の最大（空きと蓄えがあるとき） */ comers: number; /** 1人が一度に運べる水 [L] */ carry: number; /** 水路や水道で、水運びがいらないか */ piped?: boolean }
export const RULES: Rules = { yearDays: 6, births: 4.5, comers: 2, carry: 16 };
const EAT = 2000, WAKE = 15 * 60, WALK = 1.9, /** 1人が世話できる畑 */ CARE = 24, /** 家1人分の丸太 */ LOGS = 13;
/** 年齢ごとの、1年に亡くなる割合。子どもと老人で高い（ゲームの決まり。食べ物が足りないと上がる） */
export const fading = (age: number) => age < 1 ? 0.03 : age < 5 ? 0.008 : age < 50 ? 0.003 : Math.min(1, 0.004 * 1.11 ** (age - 50));
/** 食べる量・働ける量（大人＝1）。10歳までは働かない */
export const eats = (a: number) => a < 3 ? 0.5 : a < 12 ? 0.75 : 1; export const works = (a: number) => a < 10 ? 0 : a < 15 ? 0.25 : a < 60 ? 1 : a < 75 ? 0.4 : 0;
export class Settlement {
  /** 年齢ごとの人数 [女, 男] */ age = Array.from({ length: 101 }, () => [0, 0]); day = 0; stock: number; beds: number; farms: number; tight = ''; born = 0; died = 0; came = 0; starved = 0;
  constructor(readonly land: Land, readonly R: Rules, start: number, private rnd: () => number) { for (let i = 0; i < start; i++) this.age[18 + Math.floor(rnd() * 15)][i % 2]++; this.stock = start * EAT * 3; this.beds = start; this.farms = start; }
  get pop() { return this.age.reduce((a, x) => a + x[0] + x[1], 0); }
  private some(n: number, p: number) { if (n > 60) return Math.min(n, Math.max(0, Math.round(n * p + (this.rnd() + this.rnd() + this.rnd() - 1.5) * 2 * Math.sqrt(n * p * (1 - p))))); let k = 0; for (let i = 0; i < n; i++) if (this.rnd() < p) k++; return k; }
  step() {
    this.day++; const L = this.land, R = this.R, pop = this.pop; if (!pop) return; let need = 0, hands = 0; this.age.forEach((x, a) => { const n = x[0] + x[1]; need += n * eats(a) * EAT; hands += n * works(a); });
    // 働き手：水 → 食べ物 → 家 → 畑。余った人が、工房・建築・発明にまわる
    const haul = R.piped ? 0 : pop * 3 / R.carry * (L.water * 2 / WALK + 5) / WAKE; let free = hands - haul; const dry = free < 0; free = Math.max(0, free);
    const tend = Math.min(this.farms, free * CARE); free -= tend / CARE; const hunt = Math.min(free, L.wild / 9000), made = tend * L.plot + hunt * 9000; free -= hunt; this.stock = Math.min(this.stock + made - need, need * 30); const days = this.stock / need, hungry = this.stock < 0; if (hungry) { this.starved++; this.stock = 0; }
    const want = Math.min(L.plots, Math.ceil(need * 1.25 / Math.max(1, L.plot))); if (this.farms < want) { const n = Math.min(want - this.farms, Math.ceil(free / 2), 8); this.farms += n; free -= n * 0.3; } const logs = Math.min(L.logs, free * 6); if (this.beds < pop + 4) this.beds += Math.min(3, logs / LOGS);
    const most = (L.plots * L.plot + L.wild) / (need / pop * 1.1), room = days > 5 && this.beds > pop + 1 && pop < most; this.tight = room ? '' : dry ? '水運び' : pop >= most ? '土地の食べ物' : days <= 5 ? '食べ物の蓄え' : '家';
    // 1日分の生まれる・亡くなる・年をとる
    const y = 1 / R.yearDays; let kids = 0; if (room) for (let a = 18; a < 42; a++) kids += this.some(Math.min(this.age[a][0], this.age.slice(18).reduce((s, x) => s + x[1], 0)), R.births / 24 * y); for (let a = 0; a <= 100; a++) for (const k of [0, 1]) { const n = this.some(this.age[a][k], fading(a) * y * (hungry ? 4 : 1)); this.age[a][k] -= n; this.died += n; }
    for (let i = 0; i < kids; i++) this.age[0][+(this.rnd() < 0.5)]++; this.born += kids; if (room && this.some(1, R.comers * y)) { this.age[18 + Math.floor(this.rnd() * 20)][+(this.rnd() < 0.5)]++; this.came++; }
    if (this.day % R.yearDays === 0) { this.age.pop(); this.age.unshift([0, 0]); }
  }
}
