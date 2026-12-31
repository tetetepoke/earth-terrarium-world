// 画質と、描く回数の決まり。iPhone は「省電力」から始める。重いときは、画質と見える距離を自動で下げ、軽くなれば戻す
export type Mode = 'ultra' | 'save' | 'std' | 'high';
export interface Look {
  /** 1秒に描く回数の上限 */ fps: number; /** 操作していないときの上限（15秒たつと、この回数まで下げる） */ idle: number; /** 足元の影 */ shade: boolean; /** 画面の細かさ（1点を何倍で描くか） */ ratio: number; /** 見える距離 [m]（地平線までの距離に足す） */ reach: number; /** 地面の細かさ */ split: number;
  /** 木・低木・草を出す距離 [m] */ tree: number; small: number; grass: number; /** 一度に描く人の数と、動きを毎回計算する距離 [m] */ crowd: number; lively: number; /** 野生の動物の数 */ beasts: number;
  /** 沢を出す距離、水ぎわの石や葦を出す距離 [m] */ stream: number; bank: number; /** 建物・柵を出す距離 [m] */ build: number; /** 粒（火花・煙・しぶき・雨）の量 0〜1 */ bits: number; /** 残しておく地面の枚数 */ keep: number;
}
export const LOOKS: Record<Mode, Look> = {
  ultra: { fps: 20, idle: 10, shade: false, ratio: 1, reach: 9000, split: 1.1, tree: 130, small: 40, grass: 14, crowd: 8, lively: 8, beasts: 6, stream: 220, bank: 40, build: 180, bits: 0.2, keep: 200 },
  save: { fps: 30, idle: 12, shade: true, ratio: 1.25, reach: 16000, split: 1.2, tree: 190, small: 60, grass: 24, crowd: 12, lively: 12, beasts: 8, stream: 320, bank: 70, build: 260, bits: 0.45, keep: 260 },
  std: { fps: 30, idle: 15, shade: true, ratio: 1.6, reach: 32000, split: 1.4, tree: 280, small: 85, grass: 34, crowd: 16, lively: 18, beasts: 11, stream: 460, bank: 110, build: 450, bits: 0.75, keep: 420 },
  high: { fps: 60, idle: 30, shade: true, ratio: 2, reach: 60000, split: 1.6, tree: 380, small: 110, grass: 45, crowd: 20, lively: 26, beasts: 14, stream: 620, bank: 150, build: 900, bits: 1, keep: 700 },
};
export const MODES: Record<Mode, [string, string]> = { ultra: ['超省電力', '1秒に20回。影を止め、遠くをさらにひかえめにします。長く遊ぶときや、本体が熱いとき向け'], save: ['省電力', '1秒に30回。遠くと効果をひかえめにして、熱と電池をおさえます'], std: ['標準', '1秒に30回。きれいさと軽さのつり合いを取ります'], high: ['高画質', '1秒に60回。新しい機種やパソコン向け。熱くなりやすくなります'] };
const KEY = 'etWorld.quality.v1';
export const isPhone = (n: { userAgent: string; maxTouchPoints?: number } = navigator) => /iPhone|iPad|iPod|Android/i.test(n.userAgent) || (/Macintosh/.test(n.userAgent) && (n.maxTouchPoints ?? 0) > 1);
export const firstMode = (phone: boolean): Mode => phone ? 'save' : 'std';
export function readMode(): Mode { try { const v = localStorage.getItem(KEY); if (v && v in LOOKS) return v as Mode; } catch { /* 読めなければ、機種で決める */ } return typeof navigator === 'undefined' ? 'high' : firstMode(isPhone()); }

/** 重さに合わせた段。0：設定どおり、4：いちばん軽い */
export const STEPS = 4;
/** 画質の設定から、自分で変えた所。無い所は、画質の設定どおり */
export interface Own { fps?: number; shade?: boolean; /** 見える距離：0.6 短い、1.4 長い */ far?: number }
export const OWN: { key: keyof Own; name: string; ways: [string, number | boolean | undefined][] }[] = [
  { key: 'fps', name: '描く回数の上限', ways: [['おまかせ', undefined], ['20回', 20], ['30回', 30], ['60回', 60]] },
  { key: 'shade', name: '影', ways: [['おまかせ', undefined], ['あり', true], ['なし', false]] },
  { key: 'far', name: '見える距離', ways: [['おまかせ', undefined], ['短い', 0.6], ['長い', 1.4]] },
];
export function validOwn(v: unknown): Own { const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>, r: Record<string, unknown> = {}; for (const { key, ways } of OWN) if (o[key] !== undefined && ways.some(w => w[1] === o[key])) r[key] = o[key]; return r as Own; }
const RATIO = [1, 0.88, 0.76, 0.66, 0.58], FAR = [1, 0.85, 0.7, 0.58, 0.48];
export function lookFor(mode: Mode, step: number, dpr: number, own: Own = {}): Look {
  const L = LOOKS[mode], k = Math.max(0, Math.min(STEPS, Math.round(step))), f = FAR[k] * (own.far ?? 1), fps = own.fps ?? L.fps, r = (x: number) => Math.round(x * f); return { ...L, fps, idle: Math.min(fps, L.idle), shade: own.shade ?? L.shade, ratio: Math.max(0.75, Math.round(Math.min(dpr, L.ratio) * RATIO[k] * 100) / 100), reach: r(L.reach), split: Math.max(1, L.split - k * 0.05), tree: r(L.tree), small: r(L.small), grass: r(L.grass), crowd: Math.max(6, r(L.crowd)), lively: r(L.lively), beasts: Math.max(5, r(L.beasts)), stream: Math.max(200, r(L.stream)), bank: r(L.bank), build: Math.max(140, r(L.build)), bits: Math.min(1, L.bits * f), keep: Math.max(200, r(L.keep)) };
}
/** 描く時を決め、重さを見て段を上げ下げする。t は [ms] */
export class Pace {
  step = 0; fps = 0; /** 操作していないとき、cap より低い回数にする。0：下げない */ private low1 = 0; private due = 0; private last = 0; private slow = 0; private easy = 0; private hold = 0; private n = 0; private from = 0;
  /** 測り終えた1.5秒ごとに呼ぶ（記録に使う） */ seen: ((s: number, n: number, rate: number) => void) | null = null;
  constructor(public cap: number) {}
  /** 今の、1秒に描く回数 */ get rate() { return this.low1 ? Math.min(this.low1, this.cap) : this.cap; }
  /** 操作していない間の回数にする（0：元に戻す）。測り直しになるので、変わったときだけ */
  calm(fps: number) { if (fps === this.low1) return; this.low1 = fps; this.rest(); this.due = 0; }
  /** 今回の呼び出しで描くか。画面の書きかえは 1/60 秒ごとなので、少し早くても描く */
  due1(t: number): boolean { const gap = 1000 / this.rate; if (t < this.due - 4 && this.due - t < gap * 2) return false; this.due = Math.max(this.due + gap, t + gap * 0.5); if (this.due - t > gap * 1.5) this.due = t + gap; return true; }
  /** 止まっていたあと（別のアプリから戻った、画面を閉じた）は、測り直す */ rest() { this.last = 0; this.n = 0; this.slow = this.easy = 0; }
  /** 描いた回ごとに呼ぶ。work：計算にかかった時間 [ms]。段が変わったら true */
  drew(t: number, work: number): boolean {
    if (!this.last || t - this.last > 1000) { this.last = this.from = t; this.n = 0; return false; } this.last = t; this.n++; this.busy += (work - this.busy) * 0.05; if (t - this.from < 1500) return false;
    const s = (t - this.from) / 1000; this.fps = this.n / s; this.seen?.(s, this.n, this.rate); this.from = t; this.n = 0; const k = this.fps / this.rate; if (k < 0.85) { this.slow++; this.easy = 0; } else { this.slow = 0; this.easy = k > 0.95 && !this.low1 && this.busy < 1000 / this.cap * 0.5 ? this.easy + 1 : 0; }
    if (this.slow >= 2 && this.step < STEPS) { this.step++; this.slow = 0; this.hold = Math.min(16, Math.max(2, this.hold * 2)); return true; } // 上げて、またすぐ下がったら、次に上げるまでを長くする
    if (this.easy >= 20 * Math.max(1, this.hold) && this.step > 0) { this.step--; this.easy = 0; return true; } return false;
  }
  /** 1回の計算にかかる時間のならし [ms] */ busy = 0;
}
const OWNKEY = 'etWorld.quality.own.v1';
export function readOwn(): Own { try { return validOwn(JSON.parse(localStorage.getItem(OWNKEY) ?? 'null')); } catch { return {}; } }
class Quality {
  mode: Mode = readMode(); own: Own = readOwn(); /** 歩く画面と、地球の画面 */ readonly pace = new Pace(30); readonly globe = new Pace(30); private subs = new Set<() => void>(); private memo: Look | null = null;
  constructor() { this.fit(); }
  private fit() { this.memo = null; this.pace.cap = this.globe.cap = this.own.fps ?? LOOKS[this.mode].fps; }
  private dpr() { return typeof devicePixelRatio === 'number' ? devicePixelRatio : 1; }
  get look(): Look { return this.memo ??= lookFor(this.mode, this.pace.step, this.dpr(), this.own); }
  /** 地球の画面の画質 */ get globeLook(): Look { return lookFor(this.mode, this.globe.step, this.dpr(), this.own); }
  set(m: Mode) { this.mode = m; try { localStorage.setItem(KEY, m); } catch { /* 残せなくても、今は変わる */ } this.again(); }
  /** 画質の設定の一部を、自分で変える */
  tune(o: Own) { this.own = validOwn({ ...this.own, ...o }); try { localStorage.setItem(OWNKEY, JSON.stringify(this.own)); } catch { /* 残せなくても、今は変わる */ } this.again(); }
  private again() { for (const p of [this.pace, this.globe]) { p.step = 0; p.calm(0); p.rest(); } this.fit(); this.changed(); }
  changed() { this.memo = null; for (const f of [...this.subs]) f(); }
  on(f: () => void) { this.subs.add(f); return () => { this.subs.delete(f); }; }
}
export const quality = new Quality();
