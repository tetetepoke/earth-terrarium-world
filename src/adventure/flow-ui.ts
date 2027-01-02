// 時間の操作の画面：選ぶ画面・進んでいる間の帯・描かない早送りの静かな画面・結果
import { $, esc, hideSheet, sheet, toast } from '../shell/ui';
import { RATES, type Rate, type TimeFlow, type Trip } from './time-flow';
export interface FlowDesk {
  flow: TimeFlow; root: HTMLElement; /** 村の名前。無ければ null */ village(): string | null; /** 今はできないわけ */ why(): string | null; time(): string; /** 集落ができて何日目か */ day(): number; pop(): number; food(): number;
  closed(): boolean; /** 困っていることの、くわしいわけ */ tips(): string[]; report(): (() => void) | null; /** 描くのを止める・もどす */ still(on: boolean): void; oops(e: unknown): void;
}
const SPANS: [string, number, boolean, string][] = [['1日後まで', 1, false, '1日'], ['10日後まで', 10, false, '10日'], ['30日後まで', 30, false, '30日'], ['次のできごとまで', 30, true, '']];
const num = (n: number) => n < 10 ? n.toFixed(1) : `${Math.round(n)}`;
export class FlowUi {
  private bar: HTMLElement; private cover: HTMLElement; private last = ''; private lock: { release(): Promise<void> } | null = null; private start = 0; private days = 0;
  constructor(private h: FlowDesk) {
    this.bar = document.createElement('div'); this.bar.className = 'flowbar'; this.bar.hidden = true; this.bar.innerHTML = '<p role="status"></p><button data-a="flowpause">⏸ 止める</button><button class="go" data-a="flowback" data-key="A">ふつうにもどす</button>';
    this.cover = document.createElement('div'); this.cover.className = 'flowskip'; this.cover.hidden = true; h.root.append(this.bar, this.cover);
    $<HTMLButtonElement>('[data-a=flowpause]', this.bar).onclick = () => h.flow.pause(); $<HTMLButtonElement>('[data-a=flowback]', this.bar).onclick = () => h.flow.play(); this.show();
  }
  /** 時間の操作を選ぶ */
  open() {
    const F = this.h.flow, m = F.mode, v = this.h.village(), why = this.h.why(), btn = (k: string, t: string, on: boolean) => `<button data-rate="${k}" aria-pressed="${on}" ${why && k !== 'play' && k !== 'pause' ? 'disabled' : ''}>${t}</button>`;
    const box = sheet('時間', `<p class="lead">${v ? `${esc(v)}ができて${this.h.day()}日目・` : ''}${this.h.time()}</p>${why ? `<p class="warn">⚠️ ${esc(why)}</p>` : ''}<h3>時間の速さ</h3><div class="ways">${btn('pause', '⏸ 止める', m === 'pause')}${btn('play', '▶ ふつう', m === 'play')}${RATES.map(r => btn(`${r}`, `⏩ ${r}倍`, m === 'fast' && F.rate === r)).join('')}</div><p class="fine">ふつうは、1秒が遊びの1分です。止めている間は、アプリを閉じても進みません。早送りの間は、あなたは休んでいます。歩き出すと、ふつうの速さにもどります。</p>
      <h3>先へ進める</h3><p>景色を描かずに、時間だけを進めます。</p>${SPANS.map(([t], i) => `<button class="${i ? 'btn' : 'go'} wide" data-span="${i}" ${why ? 'disabled' : ''}>⏭ ${t}</button>`).join('')}<p class="fine">${v ? `${esc(v)}の人たちは、いつもと同じ計算で暮らし、働きます。食べ物も材料も、同じだけ減ります。` : ''}食べ物が足りない・だれかが弱っている・あなたが危ないときは、途中で止まります。「次のできごとまで」は、旅人が着いたときや、初めての物ができたときにも止まります（長くて30日）。</p>`);
    box.querySelectorAll<HTMLButtonElement>('[data-rate]').forEach(b => b.onclick = () => { const k = b.dataset.rate!; hideSheet(); if (k === 'pause') F.pause(); else if (k === 'play') F.play(); else F.fast(+k as Rate); });
    box.querySelectorAll<HTMLButtonElement>('[data-span]').forEach(b => b.onclick = () => { const s = SPANS[+b.dataset.span!]; hideSheet(); void this.skip(s[1], s[2]); });
  }
  /** 帯を、今のようすに直す。1秒に何回呼んでも、変わったときだけ書く */
  show() {
    const F = this.h.flow, on = F.mode === 'pause' || F.mode === 'fast', t = F.mode === 'pause' ? '⏸ 時間を止めています' : F.mode === 'fast' ? `${F.sleeping ? '💤' : '⏩'} ${F.rate}倍・${this.h.time()}` : ''; if (this.bar.hidden === on) { this.bar.hidden = !on; this.h.root.classList.toggle('flowing', on); } if (t === this.last) return; this.last = t; $('p', this.bar).textContent = t; $('[data-a=flowpause]', this.bar).hidden = F.mode === 'pause'; const b = $('[data-a=flowback]', this.bar), w = F.mode === 'pause' ? '▶ 動かす' : '▶ ふつう'; if (b.textContent !== w) b.textContent = w;
  }
  /** 自動でもどったとき */
  changed(why: string) { this.show(); if (why && this.h.flow.mode === 'play' && !this.h.closed()) toast(`▶ ${why}。ふつうの速さにもどしました`); }
  async skip(days: number, events: boolean) {
    const c = this.cover, F = this.h.flow; this.days = days; this.start = performance.now(); let drew = 0; c.innerHTML = `<section role="status"><h2>⏭ 時間を進めています</h2><p class="big"></p><div class="bar"><i></i></div><dl class="grid"><div><dt>👥 人口</dt><dd></dd></div><div><dt>🍖 食べ物</dt><dd></dd></div></dl><ul class="notes"></ul><p class="fine">熱くならないように、休みながら計算しています。</p><button class="go wide" data-a="flowstop" data-key="A">ここで止める</button></section>`; c.hidden = false; $<HTMLButtonElement>('button', c).onclick = () => F.play();
    const draw = (now = false) => { const t = performance.now(); if (!now && t - drew < 500) return; drew = t; const x = F.trip(), put = (e: Element, s: string) => { if (e.textContent !== s) e.textContent = s; }; put($('.big', c), `${x.days.toFixed(1)}日 進みました（今は ${this.h.time()}）`); $('.bar i', c).style.width = `${Math.min(100, x.days / this.days * 100).toFixed(1)}%`; const d = c.querySelectorAll('dd'); put(d[0], `${1 + this.h.pop()}人`); put(d[1], this.h.pop() ? `${num(this.h.food())}日分` : '—'); const l = [...x.first.slice(-4).map(s => `初めての${s}`), ...x.notes.slice(-3)], u = $('ul', c), h = l.map(s => `<li>${esc(s)}</li>`).join(''); if (u.innerHTML !== h) u.innerHTML = h; };
    draw(true); this.h.still(true); try { this.lock = await (navigator as unknown as { wakeLock?: { request(k: 'screen'): Promise<{ release(): Promise<void> }> } }).wakeLock?.request('screen') ?? null; } catch { /* 使えなければ、画面が消えたときに止まる */ }
    let r: Trip | null = null; try { r = await F.skip(days, events, () => draw()); } catch (e) { this.h.oops(e); } finally { this.h.still(false); c.hidden = true; c.innerHTML = ''; void this.lock?.release().catch(() => {}); this.lock = null; }
    if (r && !this.h.closed()) this.result(r);
  }
  private result(r: Trip) {
    const more = this.h.report(), d = r.food[1] - r.food[0], l = (h: string, x: string[]) => x.length ? `<h3>${h}</h3><ul class="notes">${x.map(s => `<li>${esc(s)}</li>`).join('')}</ul>` : '';
    const box = sheet('時間を進めました', `<p class="lead">${r.days < 0.95 ? `約${Math.max(1, Math.round(r.days * 24))}時間` : `約${Math.round(r.days * 10) / 10}日`}（今は ${this.h.time()}）</p>${r.why ? `<p class="warn">⏹ ${esc(r.why)}</p>` : ''}${r.why && !/旅人|初めて|ここで止め/.test(r.why) ? this.h.tips().map(t => `<p class="fine">${esc(t)}</p>`).join('') : ''}${this.h.pop() ? `<dl class="grid"><div><dt>👥 人口</dt><dd>${1 + r.pop[0]} → ${1 + r.pop[1]}人</dd></div><div><dt>🍖 食べ物</dt><dd>${num(r.food[1])}日分<small>（${d < 0 ? '−' : '+'}${num(Math.abs(d))}）</small></dd></div></dl>` : ''}${l('✨ 初めてできた物', r.first)}${l('📜 できごと', r.notes)}${more ? '<button class="go wide" data-more>📜 くわしい報告</button>' : ''}<button class="btn wide" data-again>⏱ もっと進める</button>`);
    if (more) $<HTMLButtonElement>('[data-more]', box).onclick = more; $<HTMLButtonElement>('[data-again]', box).onclick = () => this.open();
  }
  /** 描かない早送りにかかった実時間 [秒]（確認用） */ get took() { return (performance.now() - this.start) / 1000; }
}
