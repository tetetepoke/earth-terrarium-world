// 「地球」の画面。既存の PlanetView（vendor/earth-terrarium）をそのまま使い、画面の部品だけを新しくする。
// 地球は計算ずみのデータを表示するだけで、科学計算は動かない
import { calmGlobe } from './calm';
import { quality } from '../adventure/quality';
import type { Live } from '../adventure/quality-ui';
import { easyLand, terrainOf, terrainSource } from '../terrain/world';
import { useGlobeTerrain, useGlobeWorkers } from './globe';
import * as THREE from 'three';
import { PlanetView } from '@et/render/planet-view';
import { DEFAULT_DISPLAY } from '@et/render/terrain-sampler';
import type { MapMode } from '@et/render/palette';
import { parseEarth, type Earth } from '@et/earth/data';
import { floraAt } from '@et/earth/flora';
import { $, esc, sheet, hideSheet, toast } from '../shell/ui';
import { toDir, toGeo, type Dir, type GeoPos } from '../world/geo';
import { comfort, goodCells } from '../world/places';
import type { Place, WorldStore } from '../world/store';
import { whatsAt } from '../world/trail';
import { Marks } from './marks';
import { parseGeo, type EarthGeo } from './geo-data';
import { findsAt, ROCK_SHORT } from '../world/minerals';
import { dirOf, effort, gradeOf, parseOres, type Lode } from '../world/ores';
import { elemOf } from '../world/matter';
import { issuedName } from '../world/ids';

export const MAPS: [MapMode, string][] = [['normal', 'ふつう'], ['temperature', '気温'], ['rain', '雨'], ['elevation', '高さ'], ['water', '川と湖'], ['rock', '地質'], ['resources', '資源']];
export interface EarthHost {
  store: WorldStore;
  /** 降りた場所の動物。図鑑を読み込んでから返す */
  fauna(): Promise<{ source: import('@et/render/ground-fauna').FaunaSource; names(cell: number, n: number): string[] } | null>;
  atlasAt(cell: number, name: string): void;
  /** 選んだ場所に主人公が降りる */
  walk(s: { lat: number; lon: number; name?: string }): void;
  details(): void;
  /** 行った所の一覧 */
  trail(): void;
  fail(message: string): void;
}

export class EarthScreen {
  earth: Earth | null = null;
  /** 地質・鉱床・川の向き。読めなくても地球は表示する */
  geo: EarthGeo | null = null;
  view: PlanetView | null = null;
  mode: MapMode = 'normal';
  loadMs = 0;
  private marks: Marks | null = null;
  private active = true;
  private good: number[] = [];
  private pickId = 0;
  private loading = false;

  constructor(private canvas: HTMLCanvasElement, private ui: HTMLElement, private host: EarthHost) {
    ui.innerHTML = `<button class="chip" id="details">くわしく</button><button class="chip left" id="trail" hidden>行った所</button><div id="showing" hidden><b></b><button>消す</button></div><p id="hint">地球を回して、行きたい場所を押してください</p><div id="load" role="status">地球を読み込んでいます…</div>`;
    $('#details', ui).onclick = () => host.details(); $('#trail', ui).onclick = () => host.trail();
    host.store.onChange = () => { this.marks?.set(host.store.spots); $('#trail', ui).hidden = !host.store.spots.length; };
  }

  async start() {
    if (this.loading) return; this.loading = true;
    const load = $('#load', this.ui); load.hidden = false; load.textContent = '地球を読み込んでいます…';
    try {
      if (!this.view) {
        try { this.view = new PlanetView(this.canvas); calmGlobe(this.view); } catch (e) { console.error(e); throw new Error('この端末では立体の表示を始められませんでした。ほかのタブを閉じてから、もう一度試してください'); }
      }
      const more = fetch(new URL('./earth/earth-geo.bin', location.href)).then(async r => r.ok ? unzip(new Uint8Array(await r.arrayBuffer())) : Promise.reject(new Error(`HTTP ${r.status}`))).catch(e => { console.warn('地質のデータを読めませんでした', e); return null; });
      const veins = fetch(new URL('./earth/earth-ores.bin', location.href)).then(async r => r.ok ? unzip(new Uint8Array(await r.arrayBuffer())) : Promise.reject(new Error(`HTTP ${r.status}`))).catch(e => { console.warn('補完した鉱床のデータを読めませんでした', e); return null; });
      const res = await fetch(new URL('./earth/earth-data.bin', location.href)).catch(() => { throw new Error('通信できませんでした。電波を確かめて、もう一度試してください'); });
      if (!res.ok) throw new Error(`地球のデータを受け取れませんでした（${res.status}）`);
      const e = parseEarth(await unzip(new Uint8Array(await res.arrayBuffer()))), g = await more;
      try { this.geo = g && parseGeo(g, e); } catch (x) { console.warn(x); this.geo = null; }
      this.setup(e); { const o = this.geo && await veins; if (o) try { this.geo!.ores = parseOres(o, e, this.geo!); } catch (x) { console.warn(x); } }
      this.loadMs = Math.round(performance.now());
      load.hidden = true;
      window.setTimeout(() => $('#hint', this.ui).classList.add('gone'), 8000);
    } catch (e) {
      console.error(e);
      load.innerHTML = `<p>${esc((e as Error).message || '地球を表示できませんでした')}</p><button class="go">もう一度</button>`;
      $('button', load).onclick = () => void this.start();
    } finally { this.loading = false; }
  }

  private setup(e: Earth) {
    const view = this.view!, f = e.f, n = e.cells;
    this.earth = e;
    view.sunlight = false; view.showClouds = true;
    // 地面の形は、歩く地形と同じ関数で作る。地質を読めなかったときだけ、元の形のまま
    const zero = new Float32Array(n), g = this.geo, same = g && terrainOf(e, g), src = same ? Object.assign(e.renderSource(), { world: terrainSource(e, g) }) : e.renderSource(); if (same) useGlobeWorkers(view);
    view.setPlanet(src, DEFAULT_DISPLAY, e.head.surfacePressurePa);
    if (g) {
      view.updateTerrain(src, DEFAULT_DISPLAY, { plate: zero, volcanism: g.f.volcanism, seismicity: g.f.seismicity, age: zero, rock: g.rock }, e.grid.center);
      view.updateResources(g.prospects()); view.updateDeposits(g.list, e.grid.center);
    }
    if (same) useGlobeTerrain(view, src, DEFAULT_DISPLAY, same.T);
    view.setSimState(f.tempC.map(t => t + 273.15), f.seaIce, zero, { sunDir: [0, 0, 1], moonDir: [0, 0, 1], moonPhase: 0, hasMoon: false });
    view.updateAtmosphere(f.precipMm.map(p => p / 3.15576e7), f.cloud.map(c => Math.max(0, c - 0.45) * 0.55), zero, new Float32Array(n * 3), 0, e.grid.center);
    view.updateWater(f.snow, f.glacier, f.lake, f.discharge, f.soil);
    const flora = Array.from({ length: n }, (_, c) => floraAt(e.env(c)));
    view.setFlora(c => flora[c]);
    this.good = goodCells(n, c => e.env(c));
    this.marks ??= new Marks(view); this.marks.set(this.host.store.spots);
    view.onPick = d => this.picked(d);
    // 地上の景色は、主人公の足元を原点にした「冒険」で見せる（この画面の近景は、地面の細かさが切り替わり続けて震えるため使わない）
    view.onStage = s => { if (s >= 4 && this.active) { const p = toGeo(view.focusDir().toArray() as Dir); view.flyToStage(3); this.land(p); } };
    view.onFrame = () => this.marks!.scale();
    // はじめは帰る場所。なければ、暮らしやすい土地がいちばん多く見える向き
    const home = this.host.store.home;
    view.flyToStage(1, home ? this.vec(toDir(home.pos)) : this.vec(this.greenest()));
    if (this.active) view.start();
  }
  private vec(d: Dir) { return new THREE.Vector3(...d); }
  private dirOf(c: number): Dir { const g = this.earth!.grid.center; return [g[c * 3], g[c * 3 + 1], g[c * 3 + 2]]; }
  private greenest(): Dir {
    let best = -1, dir: Dir = [0, 0, 1];
    for (const k of this.good.filter((_, i) => i % 12 === 0)) { const a = this.dirOf(k); let s = 0; for (const c of this.good) { const b = this.dirOf(c), d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; if (d > 0.5) s += d; } if (s > best) { best = s; dir = a; } }
    return dir;
  }
  cell(d: { x: number; y: number; z: number }) { return this.earth!.grid.cellAt(d.x, d.y, d.z); }
  focusCell() { return this.view && this.earth ? this.cell(this.view.focusDir()) : null; }
  placeName(c: number) { const e = this.earth!.env(c); return floraAt(e)?.name ?? (e.depthM < 200 ? '浅い海' : e.depthM < 3000 ? '海' : '深い海'); }

  private picked(d: THREE.Vector3 | null) {
    if (!this.earth) { this.view?.showMarker(null); return; }
    if (!d) { hideSheet(); return; }
    const dir: Dir = [d.x, d.y, d.z], place = this.marks!.near(dir);
    this.card(place ? place.pos : toGeo(dir), place);
  }
  /** 場所のカード：様子を見て、降りる・印をつける */
  card(pos: GeoPos, place: Place | null = null) {
    const e0 = this.earth!, at = toDir(pos), dir = this.vec(at), g = this.geo && terrainOf(e0, this.geo).T.sample(at);
    // 海か陸か・高さは、降りたときに立つ地形と同じ値にする。気候と生き物は、科学計算のセルの値
    const c = this.cell(dir), e = e0.env(c), cellSea = e.depthM > 0, sea = g ? g.kind === 'sea' : cellSea, lake = g?.kind === 'lake', high = g ? g.water ?? g.height : e.elevM, name = lake ? '湖' : sea === cellSea ? this.placeName(c) : sea ? '浅い海' : '海岸', my = ++this.pickId, store = this.host.store;
    const fact = (k: string, v: string) => `<div><dt>${k}</dt><dd>${v}</dd></div>`;
    const box = sheet(esc(place?.name ?? name), `
      ${place && whatsAt(store, place.pos).length ? `<p class="lead">${whatsAt(store, place.pos).map(esc).join('・')}</p>` : ''}<p class="lead">${place ? `${name}。` : ''}${comfort(e).text}</p>
      <dl class="facts">${fact(sea ? '水温' : '気温', `${Math.round(e.tempC)}℃`)}${sea ? fact('深さ', `${Math.round(g ? -g.height : e.depthM).toLocaleString()} m`) : fact('雨', `${Math.round(e.precipMm ?? 0).toLocaleString()} mm/年`) + fact('高さ', `${Math.round(high).toLocaleString()} m`)}${lake ? fact('湖の深さ', `${Math.max(1, Math.round(g!.water! - g!.height)).toLocaleString()} m`) : ''}</dl>
      ${this.ground(c, sea || lake || cellSea)}${this.veins(c, at)}<p class="live" aria-live="polite">会えそうな動物を調べています…</p>
      <button class="go wide" data-a="land">${sea ? '海に降りて泳ぐ' : lake ? '湖の岸に降りる' : 'ここに降りる'}</button>
      <div class="pair">${place ? (place.kind === 'home' ? '' : '<button data-a="home">帰る場所にする</button>') + '<button data-a="name">名前を変える</button><button data-a="del">印を消す</button>' : `${sea || lake ? '' : `<button data-a="mark">${store.home ? '印をつける' : '帰る場所にする'}</button>`}<button data-a="atlas">合う生き物</button>`}</div>`,
      () => { if (my === this.pickId) this.view!.showMarker(null); });
    if (place) this.view!.showMarker(null); else this.view!.showMarker(dir);
    const on = (a: string, f: (b: HTMLElement) => void) => { const b = box.querySelector<HTMLElement>(`[data-a="${a}"]`); if (b) b.onclick = () => f(b); };
    const save = async (f: () => Promise<unknown>, done: string) => { try { await f(); hideSheet(); toast(store.saved ? done : `${done}。ただし、この画面を閉じると消えます`); } catch (x) { console.error(x); toast('保存できませんでした。空き容量を確かめてください'); } };
    on('land', () => this.land(pos, place?.name)); box.querySelectorAll<HTMLElement>('[data-lode]').forEach(b => b.onclick = () => { const l = this.geo!.ores!.lodes[+b.dataset.lode!]; this.land(this.beside(l), l.sys.name); });
    on('atlas', () => { hideSheet(); this.host.atlasAt(c, name); });
    on('mark', () => void save(() => store.add(pos, name), store.home ? '印をつけました' : '帰る場所にしました'));
    on('home', () => void save(() => store.setHome(place!.id), '帰る場所にしました'));
    on('del', b => { if (b.dataset.sure) void save(() => store.remove(place!.id), '印を消しました'); else { b.dataset.sure = '1'; b.textContent = '本当に消す'; } });
    on('name', () => {
      const f = document.createElement('form'); f.className = 'rename';
      f.innerHTML = `<label>名前<input maxlength="16" value="${esc(place!.name)}" enterkeyhint="done"></label><button class="go">決める</button>`;
      f.onsubmit = ev => { ev.preventDefault(); void save(() => store.rename(place!.id, $<HTMLInputElement>('input', f).value), '名前を変えました'); };
      $('.pair', box).replaceWith(f); $<HTMLInputElement>('input', f).focus();
    });
    void this.host.fauna().then(l => { const t = box.querySelector('.live'); if (my !== this.pickId || !t) return; const names = l?.names(c, 3) ?? []; t.textContent = !l ? '動物の情報を読み込めませんでした' : names.length ? `会えそうな動物：${names.join('、')}など` : 'ここで会える動物はいません'; });
  }
  /** 地面と、見つかりそうな鉱物。科学エンジンの岩石・鉱床・有望度から */
  private ground(c: number, sea: boolean) {
    const g = this.geo; if (!g || sea) return '';
    const name = (id: string) => (issuedName(id) ?? id).replace(/（.*）/, ''), l = findsAt(g, c), sure = l.filter(x => x.how === 'deposit').map(x => name(x.id)), may = l.filter(x => x.how === 'maybe').map(x => name(x.id)), deep = l.filter(x => x.how === 'deep').map(x => name(x.id));
    return `<p>地面は${ROCK_SHORT[g.rock[c]]}です。${sure.length ? `${sure.join('、')}の鉱床があります。` : ''}${may.length ? `${may.join('、')}が見つかるかもしれません。` : ''}${deep.length ? `深い地下に${deep.join('、')}があります。` : ''}</p>`;
  }
  /** 補完した大きな鉱床。科学計算の結果ではないので、分けて見せる */
  private veins(c: number, at: Dir) {
    const o = this.geo?.ores; if (!o) return ''; const R = this.earth!.head.planetRadius, seen = new Set<string>(), l = o.inCell(c).map(x => { const d = dirOf(x); return { x, m: Math.hypot(d[0] - at[0], d[1] - at[1], d[2] - at[2]) * R }; }).sort((a, b) => +(a.x.top > 8) - +(b.x.top > 8) || a.m - b.m).filter(({ x }) => !seen.has(x.sys.key) && seen.add(x.sys.key)).slice(0, 4); if (!l.length) return '';
    const what = (x: Lode) => Object.entries(gradeOf(x)).slice(0, 2).map(([k, v]) => `${elemOf.get(k)?.name ?? k.replace(/(\d)/g, '<sub>$1</sub>')} ${v < 0.01 ? `${(v * 10000).toPrecision(2)} g/t` : `${v.toPrecision(2)}%`}`).join('・'), size = (t: number) => { const n = Math.max(1, Math.round(t * 100)); return n >= 10000 ? `${(n / 10000).toFixed(1)}億t` : `${n.toLocaleString()}万t`; };
    return `<details class="veins"><summary>⛏️ ありそうな鉱床（${l.length}）</summary><p class="fine">プレートの動きや気候から推定した、補完データです。</p><ul class="items">${l.map(({ x }) => `<li><div><b>${esc(x.sys.name)}</b><small>${what(x)}・鉱石 約${size(x.mt)}<br>${x.top < 0.6 ? '地表に出ている' : `深さ 約${Math.round(x.top).toLocaleString()} m から`}・掘りにくさ ${'●'.repeat(effort(x))}${'○'.repeat(5 - effort(x))}<br>${esc(x.sys.why)}</small></div>${x.top < 8 ? `<button class="go" data-lode="${x.n}">近くに降りる</button>` : ''}</li>`).join('')}</ul></details>`;
  }
  /** 鉱床の外がわの、歩いて見に行ける所 */
  private beside(l: Lode): GeoPos & { facing?: number } { const T = terrainOf(this.earth!, this.geo!).T, k = 180 / Math.PI / this.earth!.head.planetRadius, o = this.geo!.ores!, d = o.stones(o.near(dirOf(l), 1).find(x => x.b.lode === l)!.b)[0]?.d, at = d ? toGeo(d) : l; for (const m of [28, 45, 80, 140]) for (let a = 0; a < 8; a++) { const p = { lat: at.lat + Math.cos(a * 0.785) * m * k, lon: at.lon + Math.sin(a * 0.785) * m * k / Math.max(0.05, Math.cos(at.lat / 180 * Math.PI)), facing: (a * 45 + 180) % 360 }; if (T.sample(toDir(p)).kind === 'land') return p; } return { lat: l.lat, lon: l.lon }; }
  land(pos: GeoPos, name?: string) { hideSheet(); this.host.walk({ ...pos, name }); }
  landCell(c: number) { this.land(toGeo(this.dirOf(c))); }
  look(c?: number) { this.view?.flyToStage(1, c === undefined ? undefined : this.vec(this.dirOf(c))); }
  visit(p: Place) { if (!this.earth) return; this.view!.flyToStage(1, this.vec(toDir(p.pos))); this.card(p.pos, p); }
  /** 図鑑から「地球で見る」：何を表示しているかと、消すボタンを出す */
  showing(name: string, off: () => void) {
    const s = $('#showing', this.ui); $('b', s).textContent = `${name}がある所`; s.hidden = false; document.body.classList.add('showing');
    $('button', s).onclick = () => { s.hidden = true; document.body.classList.remove('showing'); off(); };
  }
  endShowing() { $('#showing', this.ui).hidden = true; document.body.classList.remove('showing'); }
  visitPos(pos: GeoPos) { if (!this.earth) return; this.view!.flyToStage(1, this.vec(toDir(pos))); this.card(pos, this.host.store.spotAt(pos)); }
  /** 暮らしやすい場所を1つ選んで見せる */
  async suggest() {
    if (!this.earth || !this.good.length) { toast('地球を読み込んでいます。少し待ってください'); return; }
    let c = this.good[Math.floor(Math.random() * this.good.length)];
    // 気候がよくても、焚き火も置けない急な山は選ばない。地形を読めないときは、そのまま出す
    try { for (let i = 0; this.geo && i < 30 && !easyLand(this.earth, this.geo, this.dirOf(c)); i++) c = this.good[Math.floor(Math.random() * this.good.length)]; } catch (e) { console.warn(e); }
    if (!this.active) return;
    this.view!.flyToStage(1, this.vec(this.dirOf(c))); this.card(toGeo(this.dirOf(c)));
  }
  setMode(m: MapMode) { this.mode = m; this.view?.setMode(m); }
  /** コントローラー：左で回し、右の上下で近づく・離れる、左右で向きを変える */
  padMove(lx: number, ly: number, rx: number, ry: number, dt: number) { const c = this.view?.cam; if (!c || !this.earth) return; const h = this.canvas.clientHeight; if (lx || ly) c.pan(-lx * h * 0.7 * dt, -ly * h * 0.7 * dt, h); if (rx) c.rotateHeading(-rx * 1.4 * dt); if (ry) c.zoom(Math.exp(ry * 1.3 * dt)); }
  /** コントローラー：画面のまん中の場所を選ぶ */
  padPick() { if (!this.view || !this.earth) return; const d = this.view.focusDir(); this.view.showMarker(d.clone()); this.picked(d); }
  zoom(k: number) { const c = this.view?.cam; if (!c) return; const d = THREE.MathUtils.clamp(c.distance * k, 0.2, c.maxDistance); c.flyTo(c.up(), d, c.maxTilt(d) * 0.9); }
  /** 今の重さ（「くわしく」に出す） */
  live: Live = () => { const v = this.view, P = quality.globe; if (!v) return []; const I = v.renderer.info; return [['1秒に描いた回数', P.fps ? `${Math.round(P.fps)}（上限 ${P.cap}）` : '止まっている間は描きません'], ['描く命令', `${I.render.calls} 回`], ['三角形', I.render.triangles.toLocaleString()], ['画面の細かさ', `${v.renderer.getPixelRatio()} 倍`], ['自動調整', P.step ? `${P.step} 段下げています` : '下げていません'], ['形・絵の数', `${I.memory.geometries}・${I.memory.textures}`]]; };
  /** 計測用：今の画質での細かさ */ ratio() { return quality.globeLook.ratio; }
  /** ほかの画面にいる間は描かない（電池とメモリの節約） */
  setActive(on: boolean) { this.active = on; if (on && this.small) { this.small = false; (this.view as unknown as { resize(): void } | null)?.resize(); } if (this.earth) this.view!.setPaused(!on); }
  /** 地面に降りている間は見えないので、地球の画面が使うメモリ（画素）を返す。戻ると、元の大きさに直す */ private small = false;
  shrink() { if (this.view && !this.active) { this.small = true; this.view.renderer.setSize(2, 2, false); } }

  /** 6秒間地球を回して、画面の速さを測る */
  async measure() {
    const v = this.view!; v.flyToStage(1); await new Promise(r => setTimeout(r, 1300));
    const q0 = v.cam.toJSON(), t0 = performance.now(); let n = 0, slow = 0, last = t0, tri = 0, calls = 0;
    await new Promise<void>(ok => { const step = (t: number) => { const dt = t - last; last = t; if (n && dt > 50) slow++; n++; tri = Math.max(tri, v.renderer.info.render.triangles); calls = Math.max(calls, v.renderer.info.render.calls); const q = new THREE.Quaternion().fromArray(q0.q).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), (t - t0) / 6000 * Math.PI)); v.cam.fromJSON({ ...q0, q: q.toArray() }); if (t - t0 < 6000) requestAnimationFrame(step); else ok(); }; requestAnimationFrame(step); });
    v.cam.fromJSON(q0);
    return { fps: Math.round((n - 1) / ((last - t0) / 1000)), slowFrames: slow, triangles: Math.round(tri), drawCalls: calls, pixelRatio: v.stats.pixelRatio };
  }
}

/** サーバーがほどいて届けることも、古い iPhone に標準のほどき方が無いこともある */
async function unzip(raw: Uint8Array): Promise<ArrayBuffer> {
  if (raw[0] !== 0x1f || raw[1] !== 0x8b) return raw.slice().buffer;
  const { gunzipSync } = await import('fflate');
  return gunzipSync(raw).slice().buffer;
}
