// 「図鑑」の画面。観察図鑑は登録済みの物をすべて見られる（動物・食べ物は既存の AtlasApp）。冒険図鑑は自分が見つけた物の記録
import { LOOKS, Pace, quality } from '../adventure/quality';
import { AtlasApp } from '@et/atlas/atlas-app';
import { entryById } from '@et/atlas/entries';
import { spread } from '@et/atlas/habitat';
import { Atlas } from '@et/game/atlas';
import { PouchStage } from '@et/game/pouch-stage';
import { $, esc } from '../shell/ui';
import { canonical } from '../world/ids';
import { parseOldGame, readRaw } from '../world/old-game';
import type { GeoPos } from '../world/geo';
import type { WorldStore } from '../world/store';
import type { EarthScreen } from '../earth/earth';
import { allItems, cellsOf, type Cat, type Item } from './items';

const KINDS: [Cat, string][] = [['animal', '動物'], ['food', '食べ物'], ['plant', '植物'], ['mineral', '鉱物'], ['metal', '金属'], ['element', '元素'], ['craft', '道具']];
const viaApp = (c: Cat): c is 'animal' | 'food' => c === 'animal' || c === 'food';

export class AtlasScreen {
  readonly app: AtlasApp;
  book: 'watch' | 'found' = 'watch';
  private cat: Cat = 'animal';
  private leaving = false;
  private items = allItems();
  private stage: PouchStage | null = null;
  private models = new Atlas('./play/atlas/');
  private ready: Promise<void> | null = null;
  private raf = 0;
  private token = 0;

  constructor(private root: HTMLElement, private earth: EarthScreen, private store: WorldStore, private go: { earth(): void; here(): void; visit(p: GeoPos): void }) {
    this.app = new AtlasApp({
      root: $('#atlasHost'),
      planet: () => { const e = earth.earth; return e && { cells: e.cells, centers: e.grid.center, env: c => e.env(c), air: e.air }; },
      show: h => { earth.endShowing(); if (earth.view) { earth.view.showClouds = !h; earth.view.setHabitat(h); } },
      land: c => { go.earth(); earth.landCell(c); }, leave: () => earth.look(), openHere: () => go.here(),
      look: c => { go.earth(); earth.look(c); },
      // 図鑑の中で「場所を見る」などを押すと図鑑が閉じる → 地球の画面へ
      pause: on => { if (!on && !this.leaving) go.earth(); }
    });
    root.innerHTML = `<div class="seg" role="tablist" aria-label="図鑑の種類"><button role="tab" data-b="watch">観察図鑑</button><button role="tab" data-b="found">冒険図鑑</button></div>
      <div class="kinds" role="group" aria-label="分類">${KINDS.map(([c, n]) => `<button data-k="${c}">${n}</button>`).join('')}</div><div id="found" hidden></div>`;
    root.querySelectorAll<HTMLElement>('[data-b]').forEach(b => b.onclick = () => { this.book = b.dataset.b as 'watch' | 'found'; this.show(); });
    root.querySelectorAll<HTMLElement>('[data-k]').forEach(b => b.onclick = () => { this.cat = b.dataset.k as Cat; this.show(); });
  }
  show(o: Parameters<AtlasApp['open']>[0] = {}) {
    if (o.id) { this.book = 'watch'; this.cat = entryById(o.id)?.kind ?? 'animal'; }
    if (o.here) { this.book = 'watch'; if (!viaApp(this.cat)) this.cat = 'animal'; }
    this.stop();
    const app = this.book === 'watch' && viaApp(this.cat);
    this.root.querySelectorAll<HTMLElement>('[data-b]').forEach(b => b.setAttribute('aria-selected', String(b.dataset.b === this.book)));
    this.root.querySelectorAll<HTMLElement>('[data-k]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.k === this.cat)));
    $('#found', this.root).hidden = app;
    if (app) { if (!o.id) $(`#atlasHost [data-tab=${this.cat}]`).click(); this.app.open(o); } else { this.closeApp(); void this.list(); }
  }
  hide() { this.stop(); this.closeApp(); }
  private closeApp() { if (!this.app.isOpen) return; this.leaving = true; this.app.close(); this.leaving = false; }
  private stop() { this.token++; cancelAnimationFrame(this.raf); this.stage?.clear(); }

  /** 見つけた物の番号。今までの冒険のセーブ（読むだけ）と、新しい地球の記録を合わせる */
  private foundIds() { const s = new Set(this.store.found.keys()); parseOldGame(readRaw())?.discovered.forEach(id => s.add(canonical(id))); return s; }

  private async list() {
    const box = $('#found', this.root), my = this.token, found = this.foundIds();
    const list = this.items.filter(e => e.cat === this.cat && (this.book === 'watch' || found.has(e.id)));
    this.ready ??= this.models.load().catch(e => { this.ready = null; throw e; });
    try { await this.ready; } catch { if (my === this.token) box.innerHTML = '<div class="empty"><h2>図鑑を読み込めませんでした</h2><p>通信を確かめて、もう一度開いてください。</p></div>'; return; }
    if (my !== this.token) return;
    box.innerHTML = `<div class="cards">${list.map(e => `<button data-id="${esc(e.id)}">${e.model ? '<img alt="" width="96" height="96">' : e.icon ? `<span class="pic">${esc(e.icon)}</span>` : '<span class="no">模型は<br>まだありません</span>'}<b>${esc(e.name)}</b></button>`).join('') || `<p class="none">${found.size ? 'この分類では、まだ何も見つけていません。' : 'まだ記録がありません。地球に降りて動物を押すか、今までの冒険で見つけた物が、ここに並びます。'}</p>`}</div>`;
    const stage = this.stage ??= new PouchStage(this.models);
    for (const b of box.querySelectorAll<HTMLElement>('[data-id]')) { const e = list.find(x => x.id === b.dataset.id)!; b.onclick = () => this.detail(e); }
    for (const b of box.querySelectorAll<HTMLElement>('[data-id]')) {
      const e = list.find(x => x.id === b.dataset.id)!; if (!e.model) continue;
      try { const i = await stage.icon(e.model); if (my !== this.token) return; $<HTMLImageElement>('img', b).src = i.url; } catch (x) { console.warn('絵を描けませんでした', e.id, x); }
    }
  }
  private detail(e: Item) {
    this.stop(); const my = this.token, box = $('#found', this.root), s = this.stage!, d = this.store.found.get(e.id), g = this.earth.geo, w = this.earth.earth;
    const row = (k: string, v?: string) => v ? `<dt>${k}</dt><dd>${esc(v)}</dd>` : '';
    const where = e.cat === 'mineral' && g && w ? cellsOf(e.id, g, c => w.f.depth[c] > 0) : null;
    const science = where && !e.model;
    box.innerHTML = `<div class="one"><div class="model"><button class="round" data-back aria-label="一覧にもどる">←</button>${e.model ? '<small hidden>仮の姿</small>' : e.icon ? `<p class="pic">${esc(e.icon)}</p>` : '<p class="no">模型はまだありません</p>'}</div><div class="text"><h2>${esc(e.name)}</h2>${e.line ? `<p class="line">${esc(e.line)}</p>` : ''}
      ${science ? (where!.cells.length ? '<button class="go" data-where>地球で見る</button>' : '<p>今の地球では、見つかっていません。</p>') : ''}
      ${d ? `<p>新しい地球で、${new Intl.DateTimeFormat('ja-JP', { month: 'long', day: 'numeric' }).format(d.firstAt)}に見つけました。</p>${d.pos ? '<button class="go" data-there>見つけた場所へ</button>' : ''}` : ''}
      <dl>${row(e.cat === 'craft' || e.cat === 'metal' ? '手に入れ方' : e.cat === 'element' ? 'ふくむ鉱石' : '見つかる所', e.habitat)}${row('特ちょう', e.features)}${row(e.cat === 'element' ? 'この元素の金属・合金' : '使い道', e.uses)}${row('栄養', e.nutrition)}</dl></div></div>`;
    $('[data-back]', box).onclick = () => { this.stop(); void this.list(); };
    const on = (q: string, f: () => void) => { const b = box.querySelector<HTMLElement>(q); if (b) b.onclick = f; };
    on('[data-there]', () => this.go.visit(d!.pos!));
    on('[data-where]', () => { const v = this.earth.view!; this.go.earth(); v.showClouds = false; v.setHabitat(where!); this.earth.look(spread(where!.cells, where!.scores, w!.grid.center, 1, 1)[0]); this.earth.showing(e.name, () => { v.showClouds = true; v.setHabitat(null); }); });
    if (!e.model) return;
    const m = $('.model', box), id = e.model; m.prepend(s.canvas); s.canvas.style.cssText += ';width:100%;height:100%;display:block';
    void s.show(id).then(() => { if (my === this.token) $('small', m).hidden = !!s.entry(id)?.model; });
    let last = performance.now(), size = ''; const P = new Pace(Math.min(30, LOOKS[quality.mode].fps));
    const loop = (t: number) => { if (my !== this.token) return; this.raf = requestAnimationFrame(loop); if (document.hidden || !P.due1(t)) return; const z = `${m.clientWidth}x${m.clientHeight}`; if (z !== size) { size = z; s.resize(m.clientWidth, m.clientHeight); } s.frame(Math.min(0.1, (t - last) / 1000)); last = t; };
    this.raf = requestAnimationFrame(loop);
  }
  names(cell: number, n: number) { return [...new Set(this.app.fauna.at(cell).map(a => entryById(a.id)?.name).filter((x): x is string => !!x))].slice(0, n); }
}
