// 雨と雪（画面を使わない）。雨の割合・長さは、今までの冒険の weather.ts と同じ：年降水量 / 8000 mm（3〜30%）、平均3時間の、1時間ごとの連なり。
// どの土地も、時刻だけで天気が決まる（保存しない）。閉じている間の雨も、あとから同じように分かる
import { hashStr, mulberry } from '@et/game/rng';
export type Sky = 'clear' | 'rain' | 'snow';
/** 天気を決める区切り [時間]。気温がこれ以下なら雪になる [℃]。雨の間に下がる気温 [℃] */
const BLOCK = 240, STOP = 1 / 3; export const SNOW_C = 1, RAIN_COOL = 2;
/** 雨の中の火：減る速さ、1分あたりの消える割合、火のつく割合 */
export const FIRE_WET = 1.8, DOUSE = 0.002, IGNITE_WET = 0.12;
export const rainShare = (precipMm: number) => Math.max(0.03, Math.min(0.3, precipMm / 8000));
export class Weather {
  private memo = new Map<string, Uint8Array>();
  constructor(private precipMm: ArrayLike<number>, private seed: string | number) {}
  private block(cell: number, b: number) {
    const key = `${cell}/${b}`, old = this.memo.get(key); if (old) return old; if (this.memo.size > 400) this.memo.clear();
    const rnd = mulberry(hashStr(`${this.seed}:weather:${key}`)), f = rainShare(this.precipMm[cell]), start = f / (1 - f) * STOP, l = new Uint8Array(BLOCK); let on = rnd() < f; for (let i = 0; i < BLOCK; i++) { l[i] = +on; if (rnd() < (on ? STOP : start)) on = !on; } this.memo.set(key, l); return l;
  }
  /** min：遊びの分（現実の1秒）。camp.now() / 1000 */
  wet(cell: number, min: number): boolean { const h = Math.floor(min / 60), b = Math.floor(h / BLOCK); return !!this.block(cell, b)[h - b * BLOCK]; }
  at(cell: number, min: number, tempC: number): Sky { return !this.wet(cell, min) ? 'clear' : tempC <= SNOW_C ? 'snow' : 'rain'; }
  /** 今の天気が変わるまでの時間 [時間]。2日先まで */
  change(cell: number, min: number): number { const w = this.wet(cell, min); let n = 1; while (n < 48 && this.wet(cell, (Math.floor(min / 60) + n) * 60) === w) n++; return n; }
}
