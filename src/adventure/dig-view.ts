// 地面を変える操作と見せ方：目印、完成予定の地面、整地のパネル、作業の進み具合。計算は dig.ts
import * as THREE from 'three';
import type { Vec3 } from '@et/sim/cubesphere';
import type { EarthGeo } from '../earth/geo-data';
import { ITEMS } from '@et/game/data';
import type { Climate } from '../terrain/node';
import { groundRadius } from '../terrain/node';
import type { Ground } from '../terrain/ground';
import type { WorldTerrain } from '../terrain/terrain';
import type { Edits } from '../terrain/edit';
import type { Layer } from '../terrain/strata';
import { comb, unit } from '../terrain/vec';
import { $, esc, hideSheet, sheet, toast } from '../shell/ui';
import { toDir, toGeo } from '../world/geo';
import type { Hands, WorldStore } from '../world/store';
import { HOUSES, type Camp, type HouseKind } from './camp';
import { hold, use } from './craft';
import { Digging, Job, PAD, WHY, frameAt, type Frame3, type Move, type Plan } from './dig';
import { biteOf, DIGGERS, FILLERS, UNIT, bestDigger, fillable, gain, isDigger, litres, spend, YIELD, type Pile } from './dig-tools';
import type { Yard } from './yard';
import { LONG, type Route } from './waterworks';
type Taken = { id: string; stock: Record<string, number>; felled?: true };

export const SIZES = [3, 5, 10, 15];
const TURN = 1, LAYER: Record<Layer, string> = { soil: '土', sand: '砂', clay: '粘土', rock: '岩' };
export interface DigHost { T: WorldTerrain; E: Edits; scene: THREE.Scene; ground: Ground; camp: Camp; store: WorldStore; yard: Yard; climate: Climate; geo: EarthGeo; root: HTMLElement; me(): { dir: Vec3; look: Vec3; face: Vec3; radius: number }; free(): boolean; /** 動きを見せて、その間は歩けなくする */ act(sec: number, tool: string): void; /** 持ち物が変わったあと */ changed(): void; closed(): boolean; oops(e: unknown): void; /** 地面が変わった点。水の計算が使う */ moved(l: [number, number, number][]): void; /** 水を引く道すじ */ route(end: Vec3, w: number): Route | string; /** 人工河川の画面を開く */ rivers?(): void }
const m3 = (x: number) => x < 0.05 ? '0' : x < 10 ? x.toFixed(1) : `${Math.round(x)}`, units = (l: number) => Math.ceil(l / UNIT - 0.004);
const clock = (s: number) => s < 60 ? `約${Math.max(1, Math.ceil(s))}秒` : `約${Math.floor(s / 60)}分${Math.round(s % 60 / 10) * 10 % 60 ? `${Math.round(s % 60 / 10) * 10}秒` : ''}`;

export class Earthworks {
  readonly D: Digging; job: Job | null = null; /** 完成予定を見ているときの、中心と広さ */ view: { at: Vec3; r: number; size: number } | null = null;
  private bare = false; private wait = 0; private saving = false; private ring: THREE.LineLoop; private ghost: THREE.Group | null = null; private origin: Vec3 = [0, 0, 0]; private down = false; private seen = { dig: false, pile: false };
  constructor(private h: DigHost) {
    this.D = new Digging(h.T, h.E, h.climate, h.geo); const g = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(16 * 3), 3));
    this.ring = new THREE.LineLoop(g, new THREE.LineBasicMaterial({ color: '#ffd34a', depthTest: false, transparent: true, fog: false })); this.ring.frustumCulled = false; this.ring.renderOrder = 4; this.ring.visible = false; h.scene.add(this.ring);
  }
  /** 今、地面を掘るのに使う道具。掘る気がないときは null */
  get tool(): string | null { const held = this.h.store.held; if (isDigger(held)) { this.bare = false; return held; } if (held) this.bare = false; return this.bare ? 'hand' : null; }
  /** 持ち物から始める。いちばん良い道具を持つ。無ければ素手 */
  begin() {
    hideSheet(); const b = this.h.store.bag, t = ['stone_shovel', 'dig_stick', 'stone_pick'].find(i => b[i] > 0) ?? null; this.bare = !t; void hold(this.h.store, t).then(() => { if (this.h.closed()) return; this.h.changed(); toast(t ? `${ITEMS[t].icon} ${ITEMS[t].name}を持ちました。黄色い四角の所を、掘ったり盛ったりできます` : '✋ 素手で掘ります。土と砂だけ、少しずつ掘れます。「掘り棒」か「石のシャベル」を作ると、早くなります'); }).catch(this.h.oops);
  }
  end() { this.bare = false; }
  /** 足もとの前の、四角の場所 */
  private spot(w: number): Frame3 { const m = this.h.me(); return frameAt(unit(comb([m.dir, 1], [m.face, (0.75 + w / 2) / this.h.T.R])), m.face); }
  buttons(put: (a: string, s: string | null) => void, ok: boolean) {
    const t = this.tool, on = ok && !!t && !this.job && this.h.free(); this.seen.dig = on; put('dig', on ? `${DIGGERS[t!].icon} 掘る` : null);
    if (on) { const F = this.spot(DIGGERS[t!].width), e = this.h.E.at(F.at); put('pile', fillable(this.pile()) > 1 ? e && e.h < -0.05 ? '🟤 埋める' : '🟤 盛る' : null); } else put('pile', null);
    put('level', on ? '⛰️ 整地' : null); put('canal', on ? '🌊 水路' : null); put('digend', on && t === 'hand' ? 'やめる' : null); if (!on) this.down = this.down && !!this.tool;
  }
  /** 指で押している間は、続けて掘る */
  press(a: 'dig' | 'pile' | null) { this.down = !!a; if (a) this.again = a; }
  private again: 'dig' | 'pile' = 'dig';
  private pile(): Pile { return { items: this.h.store.bag, loose: this.h.store.loose }; }
  /** 建物・焚き火・木のそばは変えない */
  near(moves: Move[]): string | null {
    const R = this.h.T.R; if (!moves.length) return null; const c = moves[moves.length >> 1].v.d, far = (d: Vec3) => Math.hypot(...comb([d, 1], [c, -1])) * R;
    for (const p of this.h.camp.houses) { const f = this.h.yard.frame(p); if (far(f.d) > 40) continue; const s = HOUSES[p.kind as HouseKind], w = Math.max(0.5, s.w / 2) + 0.35, d = Math.max(0.5, s.d / 2) + 0.35; if (moves.some(m => { const q = comb([m.v.d, R], [f.d, -R]); return Math.abs(q[0] * f.x[0] + q[1] * f.x[1] + q[2] * f.x[2]) < w && Math.abs(q[0] * f.z[0] + q[1] * f.z[1] + q[2] * f.z[2]) < d; })) return `${s.name}に近すぎます。離れた所で行うか、先に片づけてください`; }
    for (const p of this.h.camp.fires) { const d = toDir(p) as Vec3; if (far(d) < 40 && moves.some(m => Math.hypot(...comb([m.v.d, 1], [d, -1])) * R < 1.1)) return '焚き火に近すぎます。離れた所で行ってください'; }
    const n = this.h.ground.standing(p => { const d = unit(p); return far(d) < 40 && moves.some(m => Math.hypot(...comb([m.v.d, 1], [d, -1])) * R < 0.9); }); return n ? `木が${n}本 立っています。先に、石斧で切り倒してください` : null;
  }
  private line: Promise<unknown> = Promise.resolve();
  /** 並んでいる保存が、全部終わるまで待つ */ async settled() { for (let l; l !== this.line;) { l = this.line; await l; } }
  /** 地面・持ち物・仲間の荷物を、いっしょに保存する。書けたときだけ、地面を描き直す。1つずつ順に行うので、何人で掘っても、同じ土を2回取ることはない */
  commit(moves: () => Move[], work: (h: Hands) => boolean | Taken[], live: Parameters<Camp['op']>[1] = () => {}): Promise<boolean> {
    const run = async () => {
      const D = this.D; let done: Move[] = [], land: ReturnType<Digging['patches']> = [];
      const ok = await this.h.camp.op(q => { const h = q as unknown as Hands, r = work(h); if (!r) return false; done = moves(); if (done.some(m => D.E.now(m.v.f, m.v.i, m.v.j) !== m.v.now)) return false; /* ほかの人が、先に変えていた */ if (done.length) { land = D.patches(done); h.land = land; } return r; }, live);
      if (ok && !this.h.closed()) { for (const p of land) this.h.E.set(p); if (land.length) { const l = done.map(m => [m.v.f, m.v.i, m.v.j] as [number, number, number]); this.h.ground.patch(land, l); this.h.moved(l); } } return ok;
    }, p = this.line.then(run); this.line = p.catch(() => {}); return p;
  }
  private async mine(moves: () => Move[], work: (h: Hands) => boolean) { this.saving = true; try { return await this.commit(moves, work); } finally { this.saving = false; } }
  private async found(ores: string[]) { const l: string[] = []; for (const i of new Set(ores)) if (ITEMS[i].atlasId && await this.h.store.discover(ITEMS[i].atlasId, 'got', toGeo(this.h.me().dir))) l.push(ITEMS[i].name); return l.length ? `（新しい発見：${l.join('・')}）` : ''; }
  private told(before: Record<string, number>, ores: string[]) { const b = this.h.store.bag, l = ['soil', 'sand', 'clay', 'stone', ...new Set(ores)].filter((i, k, a) => a.indexOf(i) === k).map(i => [i, (b[i] ?? 0) - (before[i] ?? 0)] as const).filter(x => x[1] > 0); return l.map(([i, n]) => `${ITEMS[i].icon}${ITEMS[i].name}×${n}`).join('　'); }

  dig() {
    const t = this.tool; if (!t || !this.h.free() || this.saving) return; const { plan: p, hard } = this.D.dig(this.spot(DIGGERS[t].width), t); const no = typeof p === 'string' ? null : this.near(p.moves);
    if (typeof p === 'string') { this.down = false; return toast(p === 'none' ? hard ? this.tooHard(hard) : '急すぎて、これより深く掘れません。まわりから広げましょう' : WHY[p]); } if (no) { this.down = false; return toast(no); }
    if (hard && p.cut < 0.02) { this.down = false; return toast(this.tooHard(hard)); }
    const before = { ...this.h.store.bag }, ores: string[] = []; this.h.act(DIGGERS[t].sec, t);
    window.setTimeout(() => { if (this.h.closed()) return; void this.mine(() => p.moves, h => { for (const [k, l] of Object.entries(p.litres) as [Layer, number][]) gain(h, YIELD[k], l); ores.length = 0; for (const m of p.moves) if (m.to < m.v.now) ores.push(...this.D.cutBy(m.v, m.to, undefined, biteOf(t)).ores); for (const i of ores) h.items[i] = (h.items[i] ?? 0) + 1; if (t !== 'hand' && use(h, t)) broke = true; return true; }).then(async ok => { if (!ok || this.h.closed()) return; const s = this.told(before, ores), n = await this.found(ores); if (this.h.closed()) return; if (broke) { this.down = false; toast(`${ITEMS[t].name}が壊れました`); } else if (s) toast(s + n); this.h.changed(); }).catch(this.h.oops); }, DIGGERS[t].sec * 600); let broke = false;
  }
  private tooHard(k: Layer) { return k === 'rock' ? 'かたい岩です。「石のつるはし」を持つと掘れます' : `${LAYER[k]}の層です。素手では掘れません。「掘り棒」か「石のシャベル」を使いましょう`; }
  fill() {
    const t = this.tool; if (!t || !this.h.free() || this.saving) return; const { plan: p, hole } = this.D.pile(this.spot(DIGGERS[t].width), t); if (typeof p === 'string') { this.down = false; return toast(p === 'none' ? hole ? '元の高さまで埋まりました' : 'これより急には盛れません。まわりから広げましょう' : WHY[p]); }
    const no = this.near(p.moves), need = p.fill * 1000, have = fillable(this.pile()); if (no) { this.down = false; return toast(no); }
    if (have + 0.01 < need) { const k = have / need; for (const m of p.moves) m.to = m.v.now + Math.floor((m.to - m.v.now) * k); this.down = false; if (k < 0.05 || !p.moves.some(m => m.to > m.v.now)) return toast('土がたりません。地面を掘ると取れます'); }
    this.h.act(DIGGERS[t].sec * 0.9, t); window.setTimeout(() => { if (this.h.closed()) return; void this.mine(() => p.moves, h => spend(h, p.moves.reduce((a, m) => a + (m.to - m.v.now) * this.D.area(m.v), 0))).then(ok => { if (!this.h.closed() && ok) this.h.changed(); }).catch(this.h.oops); }, DIGGERS[t].sec * 540);
  }

  // ---------- 一括の整地 ----------
  openLevel(size = 5) {
    if (!this.h.free() || this.job) return; const m = this.h.me(), F0 = frameAt(m.dir, m.look), st = { size, dx: 0, dz: 0, level: undefined as number | undefined }; let plan: Plan | string = 'none', why: string | null = null;
    const frame = (): Frame3 => { const z = st.size / 2 + 1 + st.dz, a = unit(comb([F0.at, 1], [F0.x, st.dx / this.h.T.R], [F0.z, z / this.h.T.R])); return frameAt(a, F0.z); };
    const box = sheet('整地', '', () => { this.view = null; this.clearGhost(); });
    const draw = () => {
      const F = frame(), p = this.D.level(F, st.size / 2, st.size / 2, st.level), bag = this.h.store.bag, ground = groundRadius(this.h.T, m.dir).r - this.h.T.R; plan = p; why = null; let text = '', lack = false;
      if (typeof p === 'string') why = WHY[p]; else {
        const sec = this.D.time(p, bag), b = this.D.balance(p, this.pile()), out = Object.entries(p.litres).filter(([, l]) => l >= 50).map(([k, l]) => `${LAYER[k as Layer]} ${m3(l / 1000)}`).join('・'), diff = FILLERS.map(i => [i, (b.after.items[i] ?? 0) - (bag[i] ?? 0)] as const).filter(x => x[1]), stone = (b.after.items.stone ?? 0) - (bag.stone ?? 0), have = Math.floor(fillable(this.pile()) / UNIT + 0.004), dug = Object.entries(p.litres).reduce((a, [k, l]) => a + (k === 'rock' ? 0 : l / 1000), 0);
        why = this.near(p.moves) ?? (sec === null ? 'かたい岩があります。「石のつるはし」を作るか、「高く」で岩をよけてください' : b.short ? `土があと ${units(b.short)} たりません。「低く」するか、「おまかせ」を押すと、掘った土だけで足ります` : null); lack = b.short > 0; const up = p.level! - ground;
        text = `<dl class="facts dig"><div><dt>掘る</dt><dd>${m3(p.cut)} m³</dd></div><div><dt>盛る</dt><dd>${m3(p.fill)} m³</dd></div><div><dt>作業時間</dt><dd>${sec === null ? '—' : clock(sec)}</dd></div></dl><p class="fine">できあがりは、足もとより${Math.abs(up) < 0.03 ? '同じ高さ' : `${Math.abs(up).toFixed(1)} m ${up > 0 ? '高い' : '低い'}`}${out ? `。掘る層：${out} m³` : ''}<br>必要な土：${Math.ceil(p.fill * 4 - 0.01)}個（掘って出る土 ${Math.floor(dug * 4 + 0.01)}・手もと ${have}）${b.short ? '' : diff.length || stone > 0 ? `。終わると ${[...diff.map(([i, n]) => `${ITEMS[i].name}${n > 0 ? '+' : ''}${n}`), ...(stone > 0 ? [`石+${stone}`] : [])].join('・')}` : '。増えも減りもしません'}</p>`;
      }
      const top = box.scrollTop; box.innerHTML = `<div class="ways sizes">${SIZES.map(s => `<button data-s="${s}" aria-pressed="${s === st.size}">${s}×${s} m</button>`).join('')}</div>${text}${why ? `<p class="warn">⚠️ ${esc(why)}</p>` : ''}<div class="ways pads"><button data-h="1">高く</button><button data-h="-1">低く</button><button data-h="0" aria-pressed="${st.level === undefined}" ${lack ? 'class="hint"' : ''}>おまかせ</button></div><div class="ways pads"><button data-m="0,1" aria-label="奥へずらす">↑</button><button data-m="0,-1" aria-label="手前へずらす">↓</button><button data-m="-1,0" aria-label="左へずらす">←</button><button data-m="1,0" aria-label="右へずらす">→</button><button class="go" data-go ${why ? 'disabled' : ''}>はじめる</button></div><p class="fine">🟧 掘る所　🟦 盛る所　⬜ 平らになる広さ。まわりは、歩けるゆるい坂になります。</p>`; box.scrollTop = top;
      box.querySelectorAll<HTMLElement>('[data-s]').forEach(b => b.onclick = () => { st.size = +b.dataset.s!; draw(); }); box.querySelectorAll<HTMLElement>('[data-m]').forEach(b => b.onclick = () => { const [x, z] = b.dataset.m!.split(',').map(Number); st.dx += x; st.dz = Math.max(-st.size, st.dz + z); st.dx = Math.max(-15, Math.min(15, st.dx)); st.dz = Math.min(15, st.dz); draw(); });
      box.querySelectorAll<HTMLElement>('[data-h]').forEach(b => b.onclick = () => { const k = +b.dataset.h!; st.level = k ? Math.round(((st.level ?? (typeof p === 'string' ? ground : p.level!)) + k * 0.1) * 100) / 100 : undefined; draw(); });
      $<HTMLButtonElement>('[data-go]', box).onclick = () => { if (typeof plan === 'string' || why) return; const j = plan; hideSheet(); this.start(j, '⛰️ 整地しています', '⛰️ 平らになりました。家や柵を建てられます'); };
      this.view = { at: F.at, r: groundRadius(this.h.T, F.at).r, size: st.size }; this.ghostly(F, typeof p === 'string' ? null : p, st.size);
    }; draw();
  }
  /** 人工河川の1区間を、自分で掘る */
  river(p: Plan, done: () => void): boolean { if (!this.h.free() || this.job) return false; this.start(p, '🏞 川を掘っています', '🏞 この区間が終わりました'); this.after = done; return true; } private after: (() => void) | null = null;
  private start(j: Plan, doing: string, done: string) { this.after = null; this.words = [doing, done]; this.job = new Job(this.D, j); this.wait = 0.2; this.before = { ...this.h.store.bag }; this.ores = []; this.bar(); } private words = ['', ''];
  /** 水路：今いる所まで、水を引く */
  openCanal() {
    if (!this.h.free() || this.job) return; const end = this.h.me().dir; let w = 0.6; const box = sheet('水路', '', () => { this.view = null; this.clearGhost(); });
    const draw = () => {
      const r = this.h.route(end, w), bag = this.h.store.bag, ok = typeof r !== 'string', sec = ok ? this.D.time(r.plan, bag) : null, why = !ok ? r : this.near(r.plan.moves) ?? (sec === null ? 'かたい岩があります。「石のつるはし」を作ると掘れます' : null);
      box.innerHTML = `<p>近くの川や池から、<b>今いる所</b>まで水を引きます。水は、高い所から低い所へ流れます。</p><div class="ways"><button data-w="0.6" aria-pressed="${w === 0.6}">細い（1.2 m）</button><button data-w="1.2" aria-pressed="${w === 1.2}">太い（2.4 m）</button></div>${ok ? `<dl class="facts dig"><div><dt>長さ</dt><dd>${Math.round(r.h * 2)} m</dd></div><div><dt>掘る</dt><dd>${m3(r.plan.cut)} m³</dd></div><div><dt>作業時間</dt><dd>${sec === null ? '—' : clock(sec)}</dd></div></dl><p class="fine">水面は、足もとより${Math.abs(r.rise) < 0.05 ? 'ほぼ同じ高さ' : `${Math.abs(r.rise).toFixed(1)} m ${r.rise > 0 ? '低い' : '高い'}`}です。${r.rise < -0.1 ? '着いた所で水があふれます。先をほって池にすると、ためられます。' : '水路から9 m までの畑に、水がしみていきます。'}</p>` : ''}${why ? `<p class="warn">⚠️ ${esc(why)}</p>` : ''}<button class="go wide" data-go ${why ? 'disabled' : ''}>はじめる</button><p class="fine">🟧 掘る所。奥から掘り、最後に水が入ります。仲間に頼むこともできます（「集落」→「作業を頼む」）。水を引けるのは、水から ${LONG} m までです。</p><button class="btn wide" data-river>🏞 もっと遠くから引く（人工河川）</button>`; $<HTMLButtonElement>('[data-river]', box).onclick = () => this.h.rivers?.();
      box.querySelectorAll<HTMLElement>('[data-w]').forEach(b => b.onclick = () => { w = +b.dataset.w!; draw(); }); $<HTMLButtonElement>('[data-go]', box).onclick = () => { if (!ok || why) return; hideSheet(); this.start(r.plan, '🌊 水路を掘っています', '🌊 水路ができました。水が流れてきます'); };
      if (ok) { this.view = { at: r.F.at, r: groundRadius(this.h.T, r.F.at).r, size: Math.min(24, r.h * 1.3) }; this.ghostly(r.F, r.plan, r.w * 2, !why, r.h * 2); } else { this.view = null; this.clearGhost(); }
    }; draw();
  }
  private before: Record<string, number> = {}; private ores: string[] = [];
  clearGhost() { if (!this.ghost) return; this.h.scene.remove(this.ghost); this.ghost.traverse(o => { const m = o as THREE.Mesh; m.geometry?.dispose(); (m.material as THREE.Material | undefined)?.dispose(); }); this.ghost = null; }
  /** 完成予定の地面。掘る所は橙、盛る所は青 */
  ghostly(F: Frame3, p: Plan | null, size: number, fine = !!p, long = size) {
    this.clearGhost(); const R = this.h.T.R, r0 = groundRadius(this.h.T, F.at).r, O = this.origin = comb([F.at, r0]), g = this.ghost = new THREE.Group(), half = size / 2, deep = long / 2;
    if (p) {
      const to = new Map(p.moves.map(m => [m.v, m.to])), ix = new Map<string, number>(), pos: number[] = [], col: number[] = [], tri: number[] = [];
      for (const v of p.verts) { if (!to.has(v) && (Math.abs(v.x) > half + PAD || Math.abs(v.z) > deep + PAD)) continue; const t = to.get(v) ?? v.now, q = comb([v.d, R + v.base + t / 1000 + 0.04], [O, -1]), k = (t - v.now) / 1000; ix.set(`${v.i}/${v.j}`, pos.length / 3); pos.push(...q); col.push(...(k < -0.02 ? [1, 0.42, 0.08] : k > 0.02 ? [0.12, 0.42, 1] : [0.95, 0.97, 1])); }
      for (const v of p.verts) { const a = ix.get(`${v.i}/${v.j}`), b = ix.get(`${v.i + 1}/${v.j}`), c = ix.get(`${v.i + 1}/${v.j + 1}`), d = ix.get(`${v.i}/${v.j + 1}`); if (a !== undefined && b !== undefined && c !== undefined && d !== undefined) tri.push(a, b, c, a, c, d); }
      const m = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)).setAttribute('color', new THREE.Float32BufferAttribute(col, 3)).setIndex(tri), new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.68, depthTest: false, depthWrite: false, side: THREE.DoubleSide, fog: false })); m.frustumCulled = false; m.renderOrder = 3; g.add(m);
    }
    const lift = (x: number, z: number) => { const d = unit(comb([F.at, 1], [F.x, x / R], [F.z, z / R])); return comb([d, (p?.level !== undefined && long === size ? R + p.level : groundRadius(this.h.T, d).r) + 0.06], [O, -1]); }, edge: number[] = []; for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) edge.push(...lift(a * half, b * deep));
    const l = new THREE.LineLoop(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(edge, 3)), new THREE.LineBasicMaterial({ color: fine ? '#ffffff' : '#ff7a6a', depthTest: false, transparent: true, fog: false })); l.frustumCulled = false; l.renderOrder = 4; g.add(l); this.h.scene.add(g);
  }
  private bar() { const b = $('.jobbar', this.h.root), j = this.job; b.hidden = !j; if (!j) return; const k = Math.floor(j.done / j.total * 100), t = `${this.words[0]} ${k}%`; if ($('b', b).textContent !== t) $('b', b).textContent = t; $('i', b).style.width = `${k}%`; }
  /** 作業をやめる。そこまでの分は残る */
  halt(why = '') { if (!this.job) return; this.job = null; this.bar(); toast(why || '作業をやめました。できた所は、そのまま残ります'); }
  /** 作業を進める */
  tick(dt: number) {
    const j = this.job; if (!j) { if (this.down && this.h.free() && !this.saving && this.seen.dig) this.again === 'dig' ? this.dig() : this.fill(); return; }
    this.wait -= dt; if (this.wait > 0 || this.saving) return; this.wait = TURN; const tool = bestDigger(this.h.store.bag, 0)!; this.h.act(TURN + 0.15, tool); let s: ReturnType<Job['step']> | null = null; const broke: string[] = [];
    void this.mine(() => s!.moves, h => { s = j.step(TURN, h); for (const [t, n] of Object.entries(s.used)) if (t !== 'hand' && use(h, t, Math.max(1, Math.round(n)))) broke.push(t); return s.moves.length > 0; }).then(async ok => {
      if (this.h.closed()) return; if (s) this.ores.push(...s.ores); this.h.changed(); if (this.job !== j) return; this.bar(); if (broke.length) toast(`${ITEMS[broke[0]].name}が壊れました。${j.over ? '' : 'ほかの道具で続けます'}`);
      if (!ok && !j.over) { j.undo(s?.moves ?? []); return this.halt('ほかの人が同じ所を変えたので、作業を止めました。もう一度、選んでください'); } if (j.stop) return this.halt(`${j.stop}。そこまでの分は残ります`); if (j.over || !ok) { const more = this.after; this.after = null; this.job = null; this.bar(); more?.(); const got = this.told(this.before, this.ores), n = await this.found(this.ores); if (!this.h.closed()) toast(`${this.words[1]}${got ? `　${got}` : ''}${n}`); }
    }).catch(e => { if (s) j.undo(s.moves); this.halt('保存できなかったので、作業を止めました。空き容量を確かめてください'); this.h.oops(e); });
  }
  /** 建てる前に、足もとを平らにする。土が足りないときや、まわりに物があるときは、そのまま（前と同じ建て方） */
  async foundation(kind: HouseKind, at: Vec3, face: Vec3, size?: { w: number; d: number }): Promise<boolean> {
    if (kind === 'fence' || kind === 'trap' || kind === 'waterwheel' || kind === 'shaft') return false; const s = size ?? HOUSES[kind], F = frameAt(at, face), p = this.D.level(F, s.w / 2, s.d / 2); if (typeof p === 'string' || !p.moves.some(m => Math.abs(m.to - m.v.now) > 15) || this.near(p.moves)) return false;
    return this.mine(() => p.moves, h => { const a: Pile = { items: { ...h.items }, loose: { ...h.loose } }; for (const [k, l] of Object.entries(p.litres) as [Layer, number][]) gain(a, YIELD[k], l); if (!spend(a, p.fill * 1000)) return false; h.items = a.items; h.loose = a.loose; return true; });
  }
  /** 目印と、完成予定の置き直し */
  draw(rel: (v: Vec3) => THREE.Vector3, frame: number) {
    if (this.ghost) this.ghost.position.copy(rel(this.origin)); const t = this.tool, on = this.seen.dig && !!t && !this.view; this.ring.visible = on; if (!on || (frame % 3 && this.ring.userData.t === t)) { if (on) this.ring.position.copy(rel(this.base)); return; }
    this.ring.userData.t = t; const w = DIGGERS[t!].width, F = this.spot(w), h = w / 2, a = this.ring.geometry.attributes.position as THREE.BufferAttribute, R = this.h.T.R; this.base = comb([F.at, groundRadius(this.h.T, F.at).r]);
    for (let k = 0; k < 16; k++) { const s = Math.floor(k / 4), u = (k % 4) / 4 * 2 - 1, [x, z] = [[u, -1], [1, u], [-u, 1], [-1, -u]][s], d = unit(comb([F.at, 1], [F.x, x * h / R], [F.z, z * h / R])), q = comb([d, groundRadius(this.h.T, d).r + 0.05], [this.base, -1]); a.setXYZ(k, ...q); } a.needsUpdate = true; this.ring.position.copy(rel(this.base));
  }
  private base: Vec3 = [0, 0, 0];
  /** 手もとの土など、合計 [L] */ get stock() { return Object.fromEntries(FILLERS.map(i => [i, litres(this.pile(), i)])); }
  dispose() { this.clearGhost(); this.ring.geometry.dispose(); (this.ring.material as THREE.Material).dispose(); }
}
