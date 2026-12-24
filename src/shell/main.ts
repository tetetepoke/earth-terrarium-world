import './style.css';
import '@et/atlas/atlas.css';
import './atlas-fit.css';
import { $, TABS, sheet, hideSheet, toast, type Tab } from './ui';
import { EarthScreen } from '../earth/earth';
import { WorldStore } from '../world/store';
import { openDetails } from './details';
import { toGeo } from '../world/geo';
import type { AtlasScreen } from '../atlas/atlas';

const store = new WorldStore();
let tab: Tab = 'earth', atlas: AtlasScreen | null = null, loading: Promise<AtlasScreen | null> | null = null, moves = 0;

const earth: EarthScreen = new EarthScreen($<HTMLCanvasElement>('#planet'), $('#earthUi'), {
  store,
  fauna: async () => { const a = await loadAtlas(); return a && { source: a.app.fauna, names: (c, n) => a.names(c, n), landed: c => a.app.setLanded(c) }; },
  atlasAt: (cell, name) => void open('atlas', { here: { cell, name } }),
  atlasOf: id => void met(id),
  details: () => openDetails(earth, store),
  fail: toast
});

/** 降りた所で動物を押した：発見を記録して、図鑑を開く */
async function met(id: string) {
  const v = earth.view!.focusDir(); let first = false;
  try { first = await store.discover(id, 'seen', toGeo([v.x, v.y, v.z])); } catch (e) { console.error(e); toast('発見を記録できませんでした'); }
  await open('atlas', { id }); if (first) toast('冒険図鑑に記録しました');
}

/** 図鑑は、使うときに初めて読み込む */
function loadAtlas(): Promise<AtlasScreen | null> {
  return loading ??= import('../atlas/atlas').then(({ AtlasScreen }) => atlas = new AtlasScreen($('#atlas'), earth, store, {
    visit: pos => { void open('earth'); earth.visitPos(pos); },
    earth: () => { if (tab !== 'earth') void open('earth'); },
    here: () => { const c = earth.focusCell(); if (c !== null) void open('atlas', { here: { cell: c, name: earth.placeName(c) } }); }
  })).catch(e => { console.error(e); loading = null; return null; });
}

const nav = $('#tabs');
nav.innerHTML = TABS.map(([id, name, d]) => `<button data-t="${id}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>${name}</button>`).join('');
nav.querySelectorAll<HTMLElement>('button').forEach(b => b.onclick = () => void open(b.dataset.t as Tab));

type AtlasOpen = Parameters<AtlasScreen['show']>[0];
async function open(t: Tab, o?: AtlasOpen, fromUrl = false) {
  hideSheet(); const my = ++moves;
  if (tab === 'atlas' && t !== 'atlas') { tab = t; atlas?.hide(); }
  tab = t; document.body.dataset.tab = t;
  nav.querySelectorAll<HTMLElement>('button').forEach(b => { if (b.dataset.t === t) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
  for (const [id] of TABS) if (id !== 'earth') $(`#${id}`).hidden = id !== t;
  $('#earthUi').hidden = t !== 'earth';
  earth.setActive(t === 'earth');
  if (!fromUrl && location.hash !== `#${t}`) history.pushState(null, '', `#${t}`);
  if (t === 'adventure') { const { renderAdventure } = await import('../adventure/adventure'); if (my === moves) renderAdventure($('#adventure'), store, { choose: () => void open('earth'), suggest: () => { void open('earth'); earth.suggest(); }, visit: id => { const p = store.places.find(x => x.id === id); void open('earth'); if (p) earth.visit(p); } }); }
  if (t === 'atlas') {
    const r = $('#atlas'); if (!atlas) r.innerHTML = '<p class="wait" role="status">図鑑を読み込んでいます…</p>';
    const a = await loadAtlas(); if (my !== moves) return;
    if (!a) { r.innerHTML = '<div class="empty"><h2>図鑑を読み込めませんでした</h2><p>通信を確かめてください。</p><button class="go">もう一度</button></div>'; $('button', r).onclick = () => void open('atlas', o); return; }
    a.show(o);
  }
}
const fromHash = (): Tab => TABS.find(([id]) => `#${id}` === location.hash)?.[0] ?? 'earth';
window.addEventListener('popstate', () => { if (fromHash() !== tab) void open(fromHash(), undefined, true); });

void (async () => {
  const first = fromHash();
  await store.open();
  void open(first, undefined, true);
  await earth.start();
  // 地球を待っていた図鑑は、読み込みが終わったら書き直す
  if ((tab as Tab) === 'atlas') (atlas as AtlasScreen | null)?.show();
})();
(window as unknown as Record<string, unknown>).__world = { earth, store, sheet, tab: () => tab, atlas: () => atlas };
