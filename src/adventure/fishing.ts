// 釣り：竿を持って水ぎわに立つ → 投げる → 浮きを見る → 合わせる → 引き寄せる → 記録する
import type * as THREE from 'three';
import type { Vec3 } from '@et/sim/cubesphere';
import { ITEMS } from '@et/game/data';
import * as Voice from '../sound/voices';
import type { Soundscape } from '../sound/soundscape';
import { $, esc, sheet, toast } from '../shell/ui';
import type { WorldTerrain } from '../terrain/terrain';
import { comb, cross, dot, flat, unit } from '../terrain/vec';
import type { WorldStore } from '../world/store';
import { toGeo } from '../world/geo';
import { use } from './craft';
import { Angler, WATERS, baitsIn, fishName, fishDef, isRod, land, sizeText, type Bait, type Bitten } from './fish';
import { waterAt, type FishView } from './fish-view';

/** 投げられる距離 [m] */
export const NEAR = 2.4, REACH = 15;
export interface FishHost { T: WorldTerrain; store: WorldStore; root: HTMLElement; sound: Soundscape; me(): { dir: Vec3; look: Vec3; radius: number }; free(): boolean; crouch(): boolean; night(): number; min(): number; clock(): number; /** 主人公が投げる動き */ swing(sec: number, to: Vec3): void; showTool(): void; oops(e: unknown): void; closed(): boolean }

export class Fishing {
  view: FishView | null = null; now: Angler | null = null; float: Vec3 | null = null; aim: Vec3 | null = null; private from: Vec3 | null = null; private flying = 0; private tip: THREE.Vector3 | null = null; private to: Vec3 | null = null; private bait: Bait | null = null; private walked = 0; private landing: { key: string; t: number; from: Vec3; text: string } | null = null; private hint = 0; private saving = false;
  constructor(private h: FishHost) {}
  get active() { return !!this.now || this.flying > 0 || !!this.landing; }
  /** 糸を張っているか（竿の傾きに使う） */ get tight() { return this.now?.phase === 'fight' ? this.now.pull : 0; }
  private rod() { const r = this.h.store.held; return isRod(r) && (this.h.store.bag[r] ?? 0) > 0 ? r : null; }
  private chosen(): Bait | null { const l = baitsIn(this.h.store.bag); if (!this.bait || !l.includes(this.bait)) this.bait = l[0] ?? null; return this.bait; }
  private gap(a: Vec3, b: Vec3) { return Math.hypot(...comb([a, 1], [b, -1])) * this.h.T.R; }
  /** 投げる先：向いている方の水。魚が見えていれば、そのそば */
  private seek(least = 0.24): Vec3 | null {
    const m = this.h.me(), T = this.h.T; let best: Vec3 | null = null, top = 0; const f = flat(m.look, m.dir), s = cross(f, m.dir);
    for (const o of this.view?.all ?? []) { const g = this.gap(o.d, m.dir), to = flat(comb([o.d, 1], [m.dir, -1], [f, 1e-12]), m.dir); if (g < NEAR + 0.5 || g > REACH - 1 || dot(to, f) < 0.9 || o.scared > 0) continue; const w = waterAt(T, o.d); if (w && w.depth > 0.3 && 1.4 - g / 40 + dot(to, f) > top) { top = 1.4 - g / 40 + dot(to, f); best = comb([o.d, w.top]); } }
    if (!best) for (const a of [0, 0.22, -0.22]) for (let r = NEAR + 0.4; r <= REACH; r += 1.1) { const d = unit(comb([m.dir, 1], [f, Math.cos(a) * r / T.R], [s, Math.sin(a) * r / T.R])), w = waterAt(T, d); if (!w || w.depth < least) continue; const v = Math.min(1.1, w.depth) - Math.abs(a) * 0.5 - Math.abs(r - 7) * 0.02; if (v > top) { top = v; best = comb([d, w.top]); } } return best;
  }
  /** ボタンの出し入れ。釣っている間は、ほかのボタンをしまう */
  buttons(put: (a: string, s: string | null) => void, ok: boolean) {
    const r = this.rod(), on = !!this.now; this.h.root.classList.toggle('angling', this.active); if (this.active) for (const b of this.h.root.querySelectorAll<HTMLElement>('.acts button, .swap')) b.hidden = true; this.aim = ok && r && !this.active && this.h.free() ? this.seek() : null; if (ok && r && !this.active && !this.aim && this.h.clock() > this.hint && this.h.free() && this.seek(0.05)) { this.hint = this.h.clock() + 45; toast('ここは浅すぎます。水の中を、もう少し深い方へ歩きましょう'); } const b = this.aim ? this.chosen() : null, many = this.aim && baitsIn(this.h.store.bag).length > 1;
    put('strike', on ? this.now!.phase === 'fight' ? '💪 引く' : '❗ 合わせる' : null); put('reel', on ? this.now!.phase === 'fight' ? '✂️ 糸を切る' : 'しかけを上げる' : null); put('cast', this.aim ? b ? `🎣 投げる（${ITEMS[b].name}）` : '🎣 えさがありません' : null); put('bait', many ? '🔁 えさを替える' : null);
  }
  swapBait() { const l = baitsIn(this.h.store.bag); if (l.length) { this.bait = l[(l.indexOf(this.chosen()!) + 1) % l.length]; toast(`えさ：${ITEMS[this.bait].icon}${ITEMS[this.bait].name}`); } }
  /** at：指で押した水面。無ければ、印の所へ投げる */
  cast(at: Vec3 | null = null) {
    const m = this.h.me(), r = this.rod(); if (!r || this.active || !this.h.free() || !this.view) return; const b = this.chosen(); if (!b) return toast('えさがありません。石をどけるか土を掘るとミミズ、昼に草を採るとバッタが見つかります');
    if (at) { const g = this.gap(unit(at), m.dir); if (g > REACH + 1) return toast('そこまでは届きません。もう少し近づきましょう'); if (g < NEAR - 0.6) return toast('近すぎます。もう少し先をねらいましょう'); } const to = at ?? this.aim ?? this.seek(); if (!to) return toast('投げられる水面がありません');
    this.to = to; this.from = comb([m.dir, m.radius + 2]); this.flying = 0.95; this.float = null; this.aim = null; this.walked = 0; this.h.swing(0.8, unit(to)); this.h.sound.fx(Voice.line, 'line', { delay: 0.3 });
  }
  /** しかけを上げる。釣りをやめる */
  stop(say = '') { if (!this.active || (this.landing && !this.now)) return; this.view?.lure(null, null); if (this.now?.phase === 'fight' && this.now.fish) this.free(this.now.fish.key); this.now = null; this.float = null; this.flying = 0; $('.reel', this.h.root).hidden = true; if (say) toast(say); }
  private free(key: string) { const o = this.view?.get(key); if (o) { o.held = null; this.view!.scare(o.d, 3); } }
  /** 合わせる・引く */
  strike() { const n = this.now; if (!n || !this.float) return; this.after(n.strike(this.gap(unit(this.float), this.h.me().dir))); if (this.now?.phase === 'fight') this.h.sound.fx(Voice.line, 'reel', { gain: 0.5 }); }
  private lose(bait: boolean, rod = false) { const b = this.now!.bait, r = this.rod(); let broke = false; void this.h.store.change(h => { if (bait && h.items[b] > 0) h.items[b]--; if (r) broke = use(h, r, rod ? 4 : 1); return []; }).then(() => { if (broke && !this.h.closed()) { toast(`${ITEMS[r!].name}が壊れました`); this.h.showTool(); } }).catch(this.h.oops); }
  private after(e: Bitten | null) {
    const n = this.now, S = this.h.sound, F = this.float; if (!n || !e || !F) return; const key = n.fish?.key;
    if (e === 'come') return; if (e === 'nibble') { this.view!.ring(F, 0.5); S.fx(Voice.plop, 'nibble', { gain: 0.35, at: F }); return; }
    if (e === 'sink') { this.view!.ring(F, 1.6); S.fx(Voice.plop, 'bite', { gain: 1.3, at: F }); return; }
    if (e === 'hooked') { this.view!.ring(F, 2); S.fx(Voice.splash, 'splash', { gain: 0.7, at: F, k: 0.5 }); return; } if (e === 'run') { this.view!.ring(F, 1.8); S.fx(Voice.splash, 'splash', { gain: 0.6, at: F, k: 0.6 }); return; } if (e === 'tired') return;
    if (e === 'stolen') { this.lose(true); this.view!.scare(unit(F), 2); return this.stop('えさを取られました。浮きが沈んだら、すぐ合わせましょう'); }
    if (e === 'early') { this.lose(Math.random() < 0.3); if (key) this.view!.scare(unit(F), 4); return this.stop(key ? '早すぎました。浮きが深く沈むまで待ちましょう' : 'しかけを上げました'); }
    if (e === 'snap') { this.lose(true, true); return this.stop('糸が切れました。あばれている間は、引かずに待ちましょう'); } if (e === 'slip') { this.lose(true); return this.stop('針が外れて、逃げられました。糸をゆるめすぎないように引きましょう'); }
    void this.bring(key!, n.bait);
  }
  private async bring(key: string, bait: Bait) {
    const o = this.view?.get(key); if (!o || this.saving) return this.stop(); this.saving = true; const f = o.def, r = this.rod(), at = this.float!; let got = { got: 0, first: false, best: false }, broke = false; this.now = null; this.float = null; $('.reel', this.h.root).hidden = true; o.lure = null; o.held = at; this.landing = { key, t: 0, from: at, text: '' }; this.h.sound.fx(Voice.splash, 'splash', { at, k: 0.8 });
    try {
      const ok = await this.h.store.change(h => { if (h.items[bait] > 0) h.items[bait]--; if (r) broke = use(h, r, 2); got = land(h, f, o.kg, o.water, o.zone, this.h.min(), Date.now()); return []; }); if (!ok) throw new Error('保存できませんでした'); await this.h.store.discover(f.id, 'got', toGeo(o.d)); if (this.h.closed()) return;
      toast(`${got.got ? '🐟' : '🫧'} ${fishName(f.id)} ${sizeText(o.cm, o.kg)}${got.first ? '（はじめて！）' : got.best ? '（記録更新！）' : ''}　${got.got ? `生の魚×${got.got}` : f.no ? `${f.no}ので、逃がしました` : 'まだ小さいので、逃がしました'}${broke ? `　${ITEMS[r!].name}が壊れました` : ''}`); if (f.sting) this.sting?.(f.sting, fishName(f.id)); this.h.showTool();
    } catch (e) { this.h.oops(e); this.landing = null; this.view?.remove(key); } finally { this.saving = false; }
  }
  /** とげのある魚で、けがをする */ sting: ((n: number, who: string) => void) | null = null;
  /** moved：スティックの倒し具合 */
  tick(dt: number, moved: number) {
    if (!this.view) return; const m = this.h.me();
    if (this.landing) { const l = this.landing; l.t += dt; const o = this.view.get(l.key), k = Math.min(1, l.t / 0.75), f = flat(m.look, m.dir); if (o) { const goal = comb([m.dir, m.radius + 1.05], [f, 0.35], [cross(f, m.dir), 0.95]); o.held = comb([l.from, 1 - k], [goal, k], [m.dir, Math.sin(k * Math.PI) * 1.3]); o.d = m.dir; o.axis = unit(cross(f, m.dir)); } if (l.t > 2.2 && !this.saving) { this.view.remove(l.key); this.landing = null; } return; }
    if (!this.active) return; if (!this.rod()) return this.stop(); this.walked = moved > 0.35 && this.now?.phase !== 'fight' ? this.walked + dt : 0; if (this.walked > 0.45) return this.stop('歩いたので、しかけを上げました');
    if (this.flying > 0) { this.flying -= dt; const k = Math.max(0, Math.min(1, 1 - this.flying / 0.6)); if (k > 0) this.float = comb([this.from!, 1 - k], [this.to!, k], [m.dir, Math.sin(k * Math.PI) * 1.6]); if (this.flying <= 0) { this.flying = 0; this.float = this.to; const b = this.chosen(); if (!b) return this.stop(); this.now = new Angler(b, this.rod() === 'rod_bone'); this.view.ring(this.float!, 1.2); this.view.scare(unit(this.float!), 1.2); this.h.sound.fx(Voice.plop, 'plop', { at: this.float! }); } return; }
    const n = this.now!, F = unit(this.float!), T = this.h.T;
    if (n.phase === 'wait' || n.phase === 'nibble') { const c = T.streams?.current(F) ?? T.pools?.current(F); if (c && this.gap(F, unit(this.to!)) < 2.2) { const d = unit(comb([F, 1], [c.dir, Math.min(0.5, c.speed * 0.4) * dt / T.R])), w = waterAt(T, d); if (w && w.depth > 0.2) this.float = comb([d, w.top]); } } // 流れにのって、糸の長さのぶんだけ流れる
    if (n.phase === 'wait') this.view.smell(F, dt);
    if (n.phase === 'fight' && n.fish) { const o = this.view.get(n.fish.key), v = flat(comb([flat(comb([F, 1], [m.dir, -1]), m.dir), 1], [m.look, dt * 0.8]), m.dir), side = cross(v, m.dir), a = Math.sin(this.h.clock() * (n.run ? 2.4 : 0.9)) * (n.run ? 0.35 : 0.12), d = unit(comb([m.dir, 1], [v, Math.cos(a) * n.left / T.R], [side, Math.sin(a) * n.left / T.R])), w = waterAt(T, d); if (w) this.float = comb([d, w.top]); if (o) { o.lure = unit(this.float!); o.d = o.lure; if (n.run && Math.random() < dt * 2.5) this.view.ring(this.float!, 1.3); } }
    this.after(n.tick(dt, this.view.near(unit(this.float!)), { night: this.h.night(), calm: this.h.crouch() || moved < 0.05 })); this.view.lure(this.now?.fish?.key ?? null, this.now?.fish && this.float ? unit(this.float) : null); this.panel();
  }
  private panel() {
    const b = $('.reel', this.h.root), n = this.now; b.hidden = !n; if (!n) return; const t = n.phase === 'bite' ? '沈んだ！\n合わせて！' : n.phase === 'fight' ? n.run ? 'あばれている！\n待って' : '今だ！\n引いて！' : n.phase === 'nibble' ? '魚が\nつついています' : n.fish ? '魚が\n寄ってきました' : '浮きを見て\n待ちましょう', e = $('b', b), i = $('i', b); if (e.textContent !== t) e.textContent = t; b.classList.toggle('hot', n.phase === 'bite' || (n.phase === 'fight' && n.run)); b.classList.toggle('fight', n.phase === 'fight'); i.style.width = `${Math.round(Math.min(1, n.pull) * 100)}%`; b.classList.toggle('danger', n.pull > 0.72);
  }
  draw(rel: (v: Vec3) => THREE.Vector3, dt: number, tip: THREE.Vector3 | null) { this.tip = tip; const n = this.now; this.view?.draw(rel, dt, { float: this.float, sink: n ? n.phase === 'bite' ? 1 : n.phase === 'fight' ? 0.8 : n.dip * 0.5 : 0, tip: this.tip, aim: this.active || this.landing ? null : this.aim, slack: n?.phase === 'fight' ? 0.05 : 0.35, clock: this.h.clock() }); }
  /** 釣った魚の記録 */
  log() {
    const l = Object.entries(this.h.store.fish?.log ?? {}).sort((a, b) => b[1].kg - a[1].kg); sheet('釣った魚', l.length ? `<ul class="items">${l.map(([id, c]) => `<li><span>${fishDef(id)?.no ? '🫧' : '🐟'}</span><div><b>${esc(fishName(id))}</b><small>いちばん大きい：${sizeText(c.cm, c.kg)}（${WATERS[c.in]}）</small></div><b>${c.n}匹</b></li>`).join('')}</ul><p class="fine">すむ場所は、図鑑の記録に合わせています。大きさは、このゲームの中の見積もりです。</p>` : '<p>まだ釣っていません。釣り竿を作り、手に持って、水ぎわに立ちましょう。</p>');
  }
}
