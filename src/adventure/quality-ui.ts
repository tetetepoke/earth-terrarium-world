// 画質の設定と、動作の記録（見る・コピー・ファイルに保存）。歩く画面の「今いる所」と、地球の「くわしく」の両方で使う
import './walk.css';
import { esc, toast } from '../shell/ui';
import { MODES, OWN, quality, type Mode, type Own } from './quality';
import { about, giveFile, loads } from './load-log';
/** 今の重さ [名前, 値] */ export type Live = () => [string, string][];
const note = () => `${MODES[quality.mode][1]}。重くなると、見える距離と細かさを自動で下げます。操作していない間は、描く回数も下げます。`;
const last = () => { const l = loads.rows; if (!l.length) return '<p class="fine">1分遊ぶと、ここに記録が出ます。</p>'; const n = { walk: 0, globe: 0 }, all = l.map(r => ({ r, k: ++n[r.view] })), pick = all.filter(({ r, k }, i) => k === 1 || k % 10 === 0 || i >= all.length - 3); return `<dl class="data">${pick.map(({ r, k }) => `<dt>${r.view === 'walk' ? '地上' : '地球'} ${k}分</dt><dd>平均 ${r.fps.toFixed(0)}・最低 ${r.low.toFixed(0)}・目標の${r.hit}%・${r.ms.toFixed(1)} ミリ秒${r.step ? `・${r.step} 段` : ''}</dd>`).join('')}</dl>`; };
const rows = (live: Live) => `<dl class="data">${live().map(([k, v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`).join('')}</dl>`;
export const qualityPanel = (live: Live) => `<h3>画質</h3><div class="ways" role="group" aria-label="画質">${(Object.keys(MODES) as Mode[]).map(k => `<button data-q="${k}" aria-pressed="${quality.mode === k}">${MODES[k][0]}</button>`).join('')}</div><p class="fine" data-note>${note()}</p>
  <details><summary>画質をこまかく決める ▾</summary>${OWN.map(o => `<p class="own">${o.name}</p><div class="ways">${o.ways.map(([t, v], i) => `<button data-own="${o.key}:${i}" aria-pressed="${quality.own[o.key] === v}">${t}</button>`).join('')}</div>`).join('')}</details>
  <details><summary>動作の記録を見る ▾</summary>${rows(live)}<div data-log>${last()}</div><div class="pair"><button data-log-copy>コピー</button><button data-log-save>ファイルに保存</button></div><button class="btn wide" data-log-clear>記録を消して、測り直す</button><p class="fine">記録はこの端末の中だけに残ります。送信はしません。</p></details>`;
export function wireQuality(box: HTMLElement, live: Live) {
  const all = (q: string) => box.querySelectorAll<HTMLElement>(q), show = () => { box.querySelector('[data-note]')!.textContent = note(); all('[data-q]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.q === quality.mode))); all('[data-own]').forEach(b => { const [k, i] = b.dataset.own!.split(':'), o = OWN.find(x => x.key === k)!; b.setAttribute('aria-pressed', String(quality.own[o.key] === o.ways[+i][1])); }); };
  all('[data-q]').forEach(b => b.onclick = () => { quality.set(b.dataset.q as Mode); show(); });
  all('[data-own]').forEach(b => b.onclick = () => { const [k, i] = b.dataset.own!.split(':'), o = OWN.find(x => x.key === k)!; quality.tune({ [k]: o.ways[+i][1] } as Own); show(); });
  const text = () => loads.text([...about(), ...live().map(([k, v]) => `今の${k}：${v}`)]), on = (q: string, f: () => void) => { box.querySelector<HTMLElement>(q)!.onclick = f; };
  on('[data-log-copy]', () => { void (navigator.clipboard?.writeText(text()) ?? Promise.reject()).then(() => toast('記録をコピーしました'), () => toast('コピーできませんでした。「ファイルに保存」を使ってください')); });
  on('[data-log-save]', () => { const d = new Date(), two = (n: number) => String(n).padStart(2, '0'); void giveFile(new File([text()], `earth-terrarium-log-${d.getFullYear()}${two(d.getMonth() + 1)}${two(d.getDate())}-${two(d.getHours())}${two(d.getMinutes())}.txt`, { type: 'text/plain' })).then(ok => { if (ok) toast('記録を渡しました'); }); });
  on('[data-log-clear]', () => { loads.clear(); box.querySelector('[data-log]')!.innerHTML = last(); toast('記録を消しました。ここから測り直します'); });
}
