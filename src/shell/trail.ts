// 「行った所」の一覧と、今どこにいるかの世界地図。地図の色は、計算ずみの地球のデータから塗る
import { floraAt } from '@et/earth/flora';
import type { Earth } from '@et/earth/data';
import { $, esc, sheet, hideSheet } from './ui';
import { toDir, type GeoPos } from '../world/geo';
import type { Place, WorldStore } from '../world/store';
import { whatsAt } from '../world/trail';

const W = 360, H = 180; let base: { e: Earth; c: HTMLCanvasElement } | null = null;
function world(e: Earth) {
  if (base?.e === e) return base.c; const c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d')!, img = x.createImageData(W, H), memo = new Map<number, [number, number, number]>();
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const k = e.grid.cellAt(...toDir({ lat: 90 - (j + 0.5) * 180 / H, lon: -180 + (i + 0.5) * 360 / W })); let v = memo.get(k);
    if (!v) { const n = e.env(k); if (n.ice) v = [236, 243, 250]; else if (n.depthM > 0) { const d = Math.min(1, n.depthM / 4500); v = [78 - 40 * d, 146 - 62 * d, 214 - 60 * d]; } else { const f = floraAt(n)?.color ?? [0.72, 0.66, 0.52]; v = [f[0] * 255, f[1] * 255, f[2] * 255]; } memo.set(k, v); }
    img.data.set([...v, 255], (j * W + i) * 4);
  }
  x.putImageData(img, 0, 0); base = { e, c }; return c;
}
/** 世界地図に、行った所の番号と、今いる所を描く */
export function drawMap(c: HTMLCanvasElement, e: Earth | null, spots: Place[], here: GeoPos | null) {
  c.width = W * 2; c.height = H * 2; const x = c.getContext('2d')!; if (e) x.drawImage(world(e), 0, 0, W * 2, H * 2); const at = (p: GeoPos): [number, number] => [(p.lon + 180) * 2, (90 - p.lat) * 2]; x.textAlign = 'center'; x.textBaseline = 'middle';
  const dot = (p: GeoPos, r: number, fill: string, text: string) => { const [a, b] = at(p); x.beginPath(); x.arc(a, b, r, 0, 7); x.fillStyle = fill; x.fill(); x.lineWidth = 3; x.strokeStyle = '#fff'; x.stroke(); x.fillStyle = '#0b1640'; x.font = `800 ${r * 1.15}px system-ui, sans-serif`; x.fillText(text, a, b + 1); };
  spots.map((p, i) => ({ p, i })).reverse().forEach(({ p, i }) => dot(p.pos, 17, p.kind === 'home' ? '#ffa93b' : p.kind === 'pin' ? '#ffd34a' : '#4fe0d0', `${i + 1}`));
  if (here) { const [a, b] = at(here); x.beginPath(); x.arc(a, b, 27, 0, 7); x.lineWidth = 6; x.strokeStyle = '#ff3d5a'; x.stroke(); if (!spots.some(p => Math.hypot(at(p.pos)[0] - a, at(p.pos)[1] - b) < 12)) { x.beginPath(); x.arc(a, b, 9, 0, 7); x.fillStyle = '#ff3d5a'; x.fill(); } const t = '今ここ', l = Math.max(48, Math.min(W * 2 - 48, a)), y = b > 70 ? b - 48 : b + 48; x.font = '800 26px system-ui, sans-serif'; x.fillStyle = '#ff3d5a'; x.beginPath(); x.roundRect(l - 46, y - 19, 92, 38, 19); x.fill(); x.fillStyle = '#fff'; x.fillText(t, l, y + 1); }
}
export function when(at: number, now = new Date()) { if (!at) return ''; const d = new Date(at), f = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('ja-JP', o).format(d); return d.toDateString() === now.toDateString() ? `今日 ${f({ hour: 'numeric', minute: '2-digit' })}` : f({ month: 'long', day: 'numeric' }); }
/** pick：選んだ所をどうするか（歩いているときは行く、地球では見せる） */
export function openTrail(e: Earth | null, store: WorldStore, here: GeoPos | null, verb: string, pick: (p: Place) => void) {
  const l = store.spots, box = sheet('行った所', `<canvas class="atlasmap" role="img" aria-label="世界地図。行った所${l.length}か所"></canvas>${l.length ? `<ul class="spots">${l.map((p, i) => { const w = whatsAt(store, p.pos), t = when(p.updatedAt); return `<li><i class="${p.kind}">${i + 1}</i><div><b>${esc(p.name)}</b><small>${[p.kind === 'home' ? '帰る場所' : '', ...w.map(esc), t].filter(Boolean).join('・')}</small></div><button data-s="${esc(p.id)}">${verb}</button></li>`; }).join('')}</ul><p class="fine">降りた所は自動で残ります。名前は、地球で印を押すと変えられます。</p>` : '<p>まだどこにも降りていません。降りた所は、自動でここに残ります。</p>'}`);
  drawMap($<HTMLCanvasElement>('canvas', box), e, l, here); box.querySelectorAll<HTMLElement>('[data-s]').forEach(b => b.onclick = () => { const p = store.places.find(q => q.id === b.dataset.s); hideSheet(); if (p) pick(p); });
}
