// 動作の記録：遊んだ1分ごとの重さを残し、コピーやファイルで取り出せるようにする。アプリを閉じても残る。送信はしない
import { MODES, quality, type Mode } from './quality';
export interface Row { /** 測り終えた時刻 */ at: number; /** walk：歩く画面、globe：地球の画面 */ view: 'walk' | 'globe'; mode: Mode; /** 1秒に描いた回数の平均と、一番低いとき */ fps: number; low: number; /** 目標の回数に対する割合 [%] */ hit: number; /** 操作していなかった時間の割合 [%] */ calm: number; /** 1回の計算 [ms] */ ms: number; step: number; ratio: number; calls: number; tris: number; geo: number; tex: number; folk: number }
export type Now = Pick<Row, 'mode' | 'ms' | 'step' | 'ratio' | 'calls' | 'tris' | 'geo' | 'tex' | 'folk'>;
const KEY = 'etWorld.load.v1', MAX = 240, NUM = ['at', 'fps', 'low', 'hit', 'calm', 'ms', 'step', 'ratio', 'calls', 'tris', 'geo', 'tex', 'folk'] as const;
const good = (r: Row) => !!r && (r.view === 'walk' || r.view === 'globe') && r.mode in MODES && NUM.every(k => Number.isFinite(r[k]));
export class LoadLog {
  rows: Row[] = []; private sum: Record<string, { s: number; n: number; want: number; calm: number; low: number }> = {};
  constructor(private box: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null) { try { const v = JSON.parse(box?.getItem(KEY) ?? '[]') as Row[]; if (Array.isArray(v)) this.rows = v.filter(good).slice(-MAX); } catch { /* 読めない記録は捨てる */ } }
  /** s 秒に n 回描いた。rate：そのときの目標、cap：操作しているときの上限 */
  add(view: Row['view'], s: number, n: number, rate: number, cap: number, now: () => Now, at = Date.now()) {
    const o = this.sum[view] ??= { s: 0, n: 0, want: 0, calm: 0, low: Infinity }; o.s += s; o.n += n; o.want += rate * s; if (rate < cap) o.calm += s; else o.low = Math.min(o.low, n / s); if (o.s < 60) return;
    const r = (x: number, k = 10) => Math.round(x * k) / k; this.rows.push({ at, view, fps: r(o.n / o.s), low: r(o.low < Infinity ? o.low : o.n / o.s), hit: Math.min(100, Math.round(o.n / o.want * 100)), calm: Math.round(o.calm / o.s * 100), ...now() }); if (this.rows.length > MAX) this.rows.splice(0, this.rows.length - MAX);
    delete this.sum[view]; try { this.box?.setItem(KEY, JSON.stringify(this.rows)); } catch { /* 残せなくても、開いている間は見られる */ }
  }
  clear() { this.rows = []; this.sum = {}; try { this.box?.removeItem(KEY); } catch { /* 消せなくても、今は空 */ } }
  /** 1分ごとの表（タブ区切り）。先頭に、機種と設定を書く */
  text(about: string[]): string {
    const two = (n: number) => String(n).padStart(2, '0'), when = (t: number) => { const d = new Date(t); return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}:${two(d.getMinutes())}`; }, count = { walk: 0, globe: 0 };
    return ['EARTH TERRARIUM WORLD 動作の記録', ...about, '', ['時刻', '画面', '通算の分', '画質', '1秒に描いた回数', '最低', '目標に対する割合%', '操作なし%', '計算ms', '自動で下げた段', '細かさ', '描く命令', '三角形', '形', '絵', '人'].join('\t'), ...this.rows.map(r => [when(r.at), r.view === 'walk' ? '地上' : '地球', ++count[r.view], MODES[r.mode][0], r.fps, r.low, r.hit, r.calm, r.ms, r.step, r.ratio, r.calls, r.tris, r.geo, r.tex, r.folk].join('\t'))].join('\n');
  }
}
export const loads = new LoadLog(typeof localStorage === 'undefined' ? null : localStorage);
/** 今の設定と機種。個人の情報は入れない */
export const about = (): string[] => [`書き出し：${new Date().toLocaleString('ja-JP')}`, `機種：${navigator.userAgent}`, `画面：${innerWidth}×${innerHeight}・${devicePixelRatio}倍`, `画質：${MODES[quality.mode][0]}${Object.entries(quality.own).map(([k, v]) => `・${k}=${v}`).join('')}`];
/** ファイルとして渡す。iPhone では共有の画面（「ファイルに保存」など）、ほかでは保存する。やめたら false */
export async function giveFile(f: File): Promise<boolean> {
  try { if (navigator.canShare?.({ files: [f] }) && matchMedia('(pointer: coarse)').matches) { await navigator.share({ files: [f] }); return true; } } catch (e) { if ((e as Error).name === 'AbortError') return false; }
  const a = document.createElement('a'), url = URL.createObjectURL(f); a.href = url; a.download = f.name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 10000); return true;
}
