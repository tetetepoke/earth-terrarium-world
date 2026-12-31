import './style.css';
import '@et/atlas/atlas.css';
import './atlas-fit.css';
import { $, TABS, esc, sheet, hideSheet, toast, type Tab } from './ui';
import { EarthScreen } from '../earth/earth';
import { WorldStore } from '../world/store';
import { openDetails } from './details';
import { drawMap, openTrail } from './trail';
import { pastPlaces } from '../world/trail';
import { toDir, toGeo, validGeo } from '../world/geo';
import { sites } from '../adventure/sites';
import type { AtlasScreen } from '../atlas/atlas';
import { askTime, clock } from '../world/clock';
import { stopZoom } from './no-zoom';
import { PadControl } from './pad';
import type { Spot, Walk } from '../adventure/walk';

const store = new WorldStore();
let tab: Tab = 'earth', atlas: AtlasScreen | null = null, loading: Promise<AtlasScreen | null> | null = null, moves = 0;

const earth: EarthScreen = new EarthScreen($<HTMLCanvasElement>('#planet'), $('#earthUi'), {
  store,
  fauna: async () => { const a = await loadAtlas(); return a && { source: a.app.fauna, names: (c, n) => a.names(c, n) }; },
  atlasAt: (cell, name) => void open('atlas', { here: { cell, name } }),
  walk: goWalk,
  details: () => openDetails(earth, store),
  trail: () => showTrail(),
  fail: toast
});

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
  if (t === 'adventure') { const { renderAdventure } = await import('../adventure/adventure'); if (my === moves) renderAdventure($('#adventure'), store, { last: lastSpot(), walk: s => goWalk(s), choose: () => void open('earth'), suggest: () => { void open('earth'); void earth.suggest(); }, trail: () => { void open('earth'); showTrail(); }, visit: id => { const p = store.places.find(x => x.id === id); void open('earth'); if (p) earth.visit(p); } }); }
  if (t === 'atlas') {
    const r = $('#atlas'); if (!atlas) r.innerHTML = '<p class="wait" role="status">図鑑を読み込んでいます…</p>';
    const a = await loadAtlas(); if (my !== moves) return;
    if (!a) { r.innerHTML = '<div class="empty"><h2>図鑑を読み込めませんでした</h2><p>通信を確かめてください。</p><button class="go">もう一度</button></div>'; $('button', r).onclick = () => void open('atlas', o); return; }
    a.show(o);
  }
}
stopZoom();
// 地球に降りて歩く。開いている間だけ動かし、閉じたら片づける。今いる所は端末に控え、開き直しても続きから歩ける
let walk: Walk | null = null, walks = 0; const SPOT = 'etWorld.walk.v1';
const lastSpot = (): Spot | null => { try { const s = JSON.parse(localStorage.getItem(SPOT) ?? 'null'); return validGeo(s) ? s as Spot : null; } catch { return null; } };
const keepSpot = (s: Spot) => { try { localStorage.setItem(SPOT, JSON.stringify(s)); } catch { /* 保存できない設定でも歩ける */ } };
const walkId = () => /^#walk(?:-(\w+))?$/.exec(location.hash);
const endWalk = () => { walks++; walk?.close(); walk = null; $('#walk').classList.remove('high'); $('#walk').hidden = true; };
/** 選んだ場所に主人公が降り立つ */
function goWalk(s: Spot) { hideSheet(); keepSpot(s); if (location.hash !== '#walk') history.pushState(null, '', '#walk'); void startWalk(s, true); }
/** 地球で：行った所を選ぶと、そこを見せる */
const showTrail = () => openTrail(earth.earth, store, lastSpot(), '見る', p => earth.visit(p));
/** 降りた所を残す。残せなくても、歩くことはできる */
async function mark(s: Spot) { try { const { place, first } = await store.visit(s, s.name ?? earth.placeName(earth.cell(dirOf(s)))); toast(first ? `はじめての土地です。「${place.name}」として残しました` : `「${place.name}」に来ました`); } catch (e) { console.error(e); } }
const dirOf = (p: { lat: number; lon: number }) => { const [x, y, z] = toDir(p); return { x, y, z }; };
/** 記録を始める前に行った所を、一度だけ探して入れる */
async function recall() {
  const KEY = 'etWorld.trail.v1'; try { if (localStorage.getItem(KEY)) return; if (!store.places.some(p => p.kind === 'trail')) for (const x of pastPlaces(store, lastSpot(), Date.now())) await store.visit(x.pos, earth.placeName(earth.cell(dirOf(x.pos))), x.at); localStorage.setItem(KEY, '1'); } catch (e) { console.error(e); }
}
const leaveWalk = () => { endWalk(); const p = lastSpot(); void open('earth'); if (p) earth.visitPos(p); };
async function startWalk(s: Spot | null, fresh = false) {
  endWalk(); const my = walks, box = $('#walk'), leave = leaveWalk; box.hidden = false; earth.setActive(false);
  box.innerHTML = '<div class="cover" role="status">降りています…</div>';
  const stop = (m: string) => { box.innerHTML = `<div class="empty"><p>${m}</p><button class="go">もどる</button></div>`; $('button', box).onclick = () => { endWalk(); void open('earth'); }; };
  try {
    const m = await import('../adventure/walk'); m.warmUp(); await ready; if (my !== walks) return; earth.setActive(false); earth.shrink();
    if (!s) return stop('降りる場所が決まっていません。地球で場所を選んでください');
    if (!earth.earth || !earth.geo) return stop('地球のデータを読み込めませんでした。通信を確かめてください');
    if (fresh) void mark(s);
    walk = new m.Walk(box, earth.earth, earth.geo, s, { store, fauna: async () => (await loadAtlas())?.app.fauna ?? null, met: id => void meet(id), leave, moved: p => keepSpot({ ...s, ...p }), map: (c, p) => drawMap(c, earth.earth, store.spots, p), trail: p => openTrail(earth.earth, store, p, '行く', q => goWalk({ ...q.pos, name: q.name })) });
  } catch (e) { console.error(e); if (my === walks) stop('この端末では立体の表示を始められませんでした'); }
}
/** 歩いている所で動物を押した：発見を記録して、何の動物かを見せる */
async function meet(id: string) {
  if (!walk) return; let first = false; const here = toGeo(walk.dir), { entryById } = await import('@et/atlas/entries'), name = entryById(id)?.name ?? '';
  try { first = await store.discover(id, 'seen', here); } catch (e) { console.error(e); toast('発見を記録できませんでした'); }
  const b = sheet(esc(name), `<p>${first ? '新しい発見です。冒険図鑑に記録しました。' : 'もう会ったことのある動物です。'}</p><button class="go wide">図鑑で見る</button>`); $('.go', b).onclick = () => { endWalk(); void open('atlas', { id }); };
}
const fromHash = (): Tab => walkId() ? 'earth' : TABS.find(([id]) => `#${id}` === location.hash)?.[0] ?? 'earth';
const spotOf = (w: RegExpExecArray): Spot | null => w[1] ? sites.find(x => x.id === w[1]) ?? null : lastSpot();
const route = () => { const w = walkId(); if (w) void startWalk(spotOf(w)); else { endWalk(); if (tab === 'earth') earth.setActive(true); if (fromHash() !== tab) void open(fromHash(), undefined, true); } };
window.addEventListener('popstate', route);

let begun!: () => void; const ready = new Promise<void>(r => { begun = r; });
void (async () => {
  const first = fromHash(), timed = askTime();
  await store.open();
  void open(first, undefined, true); { const w = walkId(); if (w) void startWalk(spotOf(w)); }
  await earth.start(); if (earth.earth) await recall(); await timed; clock.start(store.camp.clock?.at ?? 0); begun();
  // 地球を待っていた図鑑は、読み込みが終わったら書き直す
  if ((tab as Tab) === 'atlas') (atlas as AtlasScreen | null)?.show();
})();
new PadControl({ tab: () => tab, open: t => void open(t), walk: () => walk, leave: () => leaveWalk(), earth });
(window as unknown as Record<string, unknown>).__world = { earth, store, sheet, tab: () => tab, atlas: () => atlas, walk: () => walk };
