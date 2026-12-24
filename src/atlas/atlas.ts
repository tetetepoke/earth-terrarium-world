// 「図鑑」の画面。観察図鑑（登録済みの物をすべて見られる）は既存の AtlasApp、冒険図鑑（見つけた物の記録）は今までの冒険のセーブを読むだけ
import { AtlasApp } from '@et/atlas/atlas-app';
import { entryById } from '@et/atlas/entries';
import { Atlas } from '@et/game/atlas';
import { PouchStage } from '@et/game/pouch-stage';
import { ZCATS, zukanEntries, type ZCat, type ZEntry } from '@et/game/zukan';
import '@et/game/cooking'; // 料理の栄養を読み込む
import { $, esc } from '../shell/ui';
import { parseOldGame, readRaw } from '../world/old-game';
import type { EarthScreen } from '../earth/earth';

export class AtlasScreen {
  readonly app: AtlasApp;
  book: 'watch' | 'found' = 'watch';
  private leaving = false;
  private cat: ZCat = 'animal';
  private stage: PouchStage | null = null;
  private models = new Atlas('./play/atlas/');
  private ready: Promise<void> | null = null;
  private raf = 0;
  private token = 0;

  constructor(private root: HTMLElement, earth: EarthScreen, go: { earth(): void; here(): void }) {
    this.app = new AtlasApp({
      root: $('#atlasHost'),
      planet: () => { const e = earth.earth; return e && { cells: e.cells, centers: e.grid.center, env: c => e.env(c), air: e.air }; },
      show: h => { if (earth.view) { earth.view.showClouds = !h; earth.view.setHabitat(h); } },
      land: c => { go.earth(); earth.landCell(c); }, leave: () => earth.look(), openHere: () => go.here(),
      look: c => { go.earth(); earth.look(c); },
      // 図鑑の中で「場所を見る」などを押すと図鑑が閉じる → 地球の画面へ
      pause: on => { if (!on && !this.leaving) go.earth(); }
    });
    root.innerHTML = `<div class="seg" role="tablist" aria-label="図鑑の種類"><button role="tab" data-b="watch">観察図鑑</button><button role="tab" data-b="found">冒険図鑑</button></div><div id="found" hidden></div>`;
    root.querySelectorAll<HTMLElement>('[data-b]').forEach(b => b.onclick = () => { this.book = b.dataset.b as 'watch' | 'found'; this.show(); });
  }
  show(o: Parameters<AtlasApp['open']>[0] = {}) {
    if (o.id || o.here) this.book = 'watch';
    this.root.querySelectorAll<HTMLElement>('[data-b]').forEach(b => b.setAttribute('aria-selected', String(b.dataset.b === this.book)));
    const f = $('#found', this.root); f.hidden = this.book !== 'found';
    this.stop();
    if (this.book === 'watch') this.app.open(o); else { this.closeApp(); void this.renderFound(); }
  }
  hide() { this.stop(); this.closeApp(); }
  private closeApp() { if (!this.app.isOpen) return; this.leaving = true; this.app.close(); this.leaving = false; }
  private stop() { this.token++; cancelAnimationFrame(this.raf); this.stage?.clear(); }

  private async renderFound() {
    const box = $('#found', this.root), old = parseOldGame(readRaw()), my = this.token;
    if (!old || !old.discovered.size) { box.innerHTML = `<div class="empty"><h2>まだ記録がありません</h2><p>冒険で見つけた動物や、作った料理・道具がここに並びます。いまは「今までの冒険」で見つけた物を表示します。</p></div>`; return; }
    this.ready ??= this.models.load().catch(e => { this.ready = null; throw e; });
    try { await this.ready; } catch { if (my === this.token) box.innerHTML = '<div class="empty"><h2>図鑑を読み込めませんでした</h2><p>通信を確かめて、もう一度開いてください。</p></div>'; return; }
    if (my !== this.token) return;
    const all = zukanEntries().filter(e => old.discovered.has(e.atlasId)), list = all.filter(e => e.cat === this.cat);
    box.innerHTML = `<div class="cats">${ZCATS.map(c => `<button data-c="${c.id}" aria-pressed="${c.id === this.cat}">${c.name}</button>`).join('')}</div><div class="cards">${list.map(e => `<button data-id="${e.atlasId}"><img alt="" width="96" height="96"><b>${esc(e.name)}</b></button>`).join('') || '<p class="none">この分類では、まだ何も見つけていません。</p>'}</div>`;
    box.querySelectorAll<HTMLElement>('[data-c]').forEach(b => b.onclick = () => { this.cat = b.dataset.c as ZCat; this.stop(); void this.renderFound(); });
    const stage = this.stage ??= new PouchStage(this.models);
    for (const b of box.querySelectorAll<HTMLElement>('[data-id]')) {
      const e = list.find(x => x.atlasId === b.dataset.id)!; b.onclick = () => this.detail(e);
      try { const i = await stage.icon(e.atlasId); if (my !== this.token) return; $<HTMLImageElement>('img', b).src = i.url; } catch (x) { console.warn('絵を描けませんでした', e.atlasId, x); }
    }
  }
  private detail(e: ZEntry) {
    this.stop(); const my = this.token, box = $('#found', this.root), s = this.stage!;
    const row = (k: string, v?: string) => v ? `<dt>${k}</dt><dd>${esc(v)}</dd>` : '';
    box.innerHTML = `<div class="one"><div class="model"><button class="round" data-back aria-label="一覧にもどる">←</button><small hidden>仮の姿</small></div><div class="text"><h2>${esc(e.name)}</h2><dl>${row('見つかる所', e.habitat)}${row('特ちょう', e.features)}${row('使い道', e.uses)}${row('栄養', e.nutrition)}</dl></div></div>`;
    $('[data-back]', box).onclick = () => { this.stop(); void this.renderFound(); };
    const m = $('.model', box); m.prepend(s.canvas); s.canvas.style.cssText += ';width:100%;height:100%;display:block';
    void s.show(e.atlasId).then(() => { if (my === this.token) $('small', m).hidden = !!s.entry(e.atlasId)?.model; });
    let last = performance.now(), size = '';
    const loop = (t: number) => { if (my !== this.token) return; this.raf = requestAnimationFrame(loop); const z = `${m.clientWidth}x${m.clientHeight}`; if (z !== size) { size = z; s.resize(m.clientWidth, m.clientHeight); } s.frame(Math.min(0.1, (t - last) / 1000)); last = t; };
    this.raf = requestAnimationFrame(loop);
  }
  names(cell: number, n: number) { return [...new Set(this.app.fauna.at(cell).map(a => entryById(a.id)?.name).filter((x): x is string => !!x))].slice(0, n); }
}
