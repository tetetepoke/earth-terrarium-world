// 今いる場所・時刻・天気・まわりの物から、何が聞こえるかを決める。音は、実際にそこにある物（川・滝・木・動物・仲間・焚き火）の方向から鳴らす
import type { Vec3 } from '@et/sim/cubesphere';
import { entryById } from '@et/atlas/entries';
import { comb } from '../terrain/vec';
import type { Sky } from '../adventure/sky';
import { Mixer, bearing, fade, type Loop } from './mixer';
import * as V from './voices';

export interface Creature { key: string; id: string; at: Vec3; fly: boolean; sea: boolean; moving: boolean; run: boolean; kg: number }
export interface Around {
  /** 主人公の位置（地球の中心から [m]）、向き、上 */ me: Vec3; look: Vec3; up: Vec3; /** 遊びの時刻 0〜24 */ hour: number; sky: Sky; /** 屋根の下か */ inside: boolean; tempC: number; /** 高さ [m] と、1年の雨 [mm] */ height: number; rain: number; /** 眠っているか */ asleep: boolean;
  /** 近い流れ・滝・池・海の岸 */ streams: { at: Vec3; power: number }[]; falls: { at: Vec3; power: number }[]; still: { at: Vec3 }[]; sea: { at: Vec3 } | null;
  trees: Vec3[]; fires: Vec3[]; animals: Creature[]; /** ここで暮らせる動物の図鑑番号 */ fauna: string[]; folk: { key: string; at: Vec3; moving: boolean; act: string; tool: string | undefined; craft?: string }[]; /** 動いている機械。k：速さ 0〜1 */ engines?: { id: number; at: Vec3; kind: string; k: number }[]; floor: (at: Vec3) => V.Floor;
}
/** 動物の番号 → 鳴き声。鳴かない動物（キリンなど）や、声の分からない動物は入れない */
const CALL: Record<string, V.Voice> = { A00005: V.owl, A00013: V.duck, A00103: V.duck, A00017: V.duck, A00026: V.songbird, A00085: V.sparrow, A00104: V.sparrow, A00102: V.chirpWhistle, A00044: V.woodpecker, A00048: V.hawk, A00114: V.gull, A00055: V.gull, A00101: V.crane, A00088: V.crane, A00116: V.crow, A00115: V.crow, A00086: V.crow, A00136: V.crow, A00061: V.crow, A00133: V.crow, A00087: V.hawk, 'CL-A017': V.squeak, 'CL-A034': V.sparrow, 'CL-A039': V.hawk, A00014: V.frog, A00062: V.frog, A00041: V.howl, A00007: V.roar, A00073: V.roar, A00063: V.roar, 'CL-A035': V.roar, 'CL-A002': V.roar, A00002: V.roar, A00053: V.roar, 'CL-A037': V.roar, 'CL-A004': V.howl, A00001: V.yip, A00058: V.yip, A00089: V.yip, A00077: V.yip, A00129: V.yip, A00075: V.monkey, A00095: V.monkey, 'CL-A028': V.low, A00069: V.snort, A00042: V.snort, 'CL-A032': V.snort, A00076: V.snort, A00016: V.low, A00008: V.low, A00096: V.low, A00127: V.low, A00033: V.low, A00003: V.yip, A00125: V.snort, A00045: V.snort, A00028: V.squeak, A00037: V.squeak, A00130: V.squeak, A00012: V.squeak, A00015: V.squeak, A00108: V.yip, A00024: V.snort, A00140: V.cicada, A00031: V.cricket };
export const callOf = (id: string): V.Voice | null => CALL[id] ?? null;
const NIGHT = new Set(['A00005', 'A00041', 'CL-A004', 'A00089', 'A00014', 'A00062']), DAYBIRD = (id: string) => entryById(id)?.cat === '鳥' && !NIGHT.has(id);
/** 時刻ごとの、鳴きやすさ 0〜1 */
export const mood = (h: number) => { const bump = (c: number, w: number) => Math.max(0, 1 - Math.abs(((h - c + 36) % 24) - 12) / w); return { dawn: bump(6, 2), day: h > 7 && h < 17 ? 1 : 0, dusk: bump(18, 1.7), night: h > 19 || h < 4.6 ? 1 : h > 18 ? h - 18 : h < 5.4 ? (5.4 - h) / 0.8 : 0 }; };
/** 風の強さ 0〜1。風の科学データは無いので、高さと時刻からのゆっくりした変化にする（ゲームの決まり） */
export const windOf = (height: number, min: number, sky: Sky) => { const w = 0.5 + 0.28 * Math.sin(min / 97) + 0.22 * Math.sin(min / 31 + 1.3); return Math.max(0.05, Math.min(1, 0.12 + 0.34 * w + 0.5 * Math.min(1, Math.max(0, height - 900) / 2600) * (0.6 + 0.4 * w) + (sky === 'clear' ? 0 : sky === 'rain' ? 0.18 : 0.3))); };

export class Soundscape {
  readonly mix = new Mixer(); private L: Record<string, Loop> | null = null; private t = 0; private due: Record<string, number> = {}; private birds: { at: Vec3; k: number; id: string; left: number }[] = []; private feet = new Map<string, { at: Vec3; go: number }>(); private acts = new Map<string, string>(); private walked = 0; /** 稲光。1から0へ消える */ flash = 0; private bolts: { t: number; near: number; at: Vec3 }[] = []; wind = 0.2; private note = 0;
  private loops() { const m = this.mix; return this.L ??= { wind: m.loop('brown', 'bandpass', 420, 0.5, 1.5), leaves: m.loop('pink', 'bandpass', 3100, 0.6, 0.42), grass: m.loop('white', 'bandpass', 5200, 0.8, 0.09), stream: m.loop('pink', 'bandpass', 1050, 0.55, 0.75), brook: m.loop('drops', 'bandpass', 1500, 0.5, 0.9), fall: m.loop('white', 'lowpass', 1500, 0.3, 0.55), deep: m.loop('brown', 'lowpass', 260, 0.4, 1.5), wave: m.loop('pink', 'lowpass', 900, 0.3, 1), rain: m.loop('white', 'highpass', 2400, 0.4, 0.2), drip: m.loop('drops', 'bandpass', 2600, 0.6, 0.8), roof: m.loop('drops', 'lowpass', 900, 0.8, 1.5), fire: m.loop('brown', 'bandpass', 300, 0.6, 0.9), blizzard: m.loop('pink', 'bandpass', 900, 1.8, 0.8) }; }
  /** この間かく [秒] で、ときどき true */
  private every(k: string, sec: number) { const d = this.due[k] ??= this.t + sec * Math.random(); if (this.t < d) return false; this.due[k] = this.t + sec * (0.45 + 1.1 * Math.random()) - Math.log(1 - Math.random() * 0.9) * sec * 0.25; return true; }
  update(dt: number, a: Around, min: number) {
    this.t += dt; this.flash = Math.max(0, this.flash - dt * 4.5); const m = this.mix, L = this.loops(), T = mood(a.hour), gap = (p: Vec3) => Math.hypot(...comb([p, 1], [a.me, -1])), hush = a.asleep ? 0.35 : 1; m.place(a.me, a.look, a.up); m.inside(a.inside ? 1 : 0); const W = this.wind += (windOf(a.height, min, a.sky) - this.wind) * Math.min(1, dt * 0.5);
    const best = (l: { at: Vec3; power: number }[], ref: number) => { let v = 0, p = 0, w = 0; for (const s of l) { const b = bearing(s.at, a.me, a.look, a.up), g = s.power * fade(b.far, ref); v = Math.max(v, g); p += b.pan * g * g; w += g * g; } return [Math.min(1, v), w ? p / w * 0.85 : 0] as const; };
    // 風と葉。近い木の数で変わる
    const near = a.trees.filter(t => gap(t) < 28), wood = Math.min(1, near.length / 9), gust = 0.75 + 0.25 * Math.sin(this.t * 0.6) * Math.sin(this.t * 0.23); L.wind.set(W * W * gust * hush * (a.height > 2200 ? 1 : 0.7), 0.25 * Math.sin(this.t * 0.11), 0.7 + W * 0.9); L.leaves.set(wood * W * gust * hush, near.length ? bearing(near[0], a.me, a.look, a.up).pan * 0.4 : 0, 0.8 + W * 0.4); L.grass.set((1 - wood * 0.7) * (a.rain > 200 && a.tempC > -3 ? 1 : 0.15) * W * hush, 0, 1);
    // 水
    const [s, sp] = best(a.streams, 9), [f, fp] = best(a.falls, 22), [w, wp] = best(a.sea ? [{ at: a.sea.at, power: 1 }] : [], 34), swell = 0.45 + 0.55 * Math.max(0, Math.sin(this.t * 0.62 + Math.sin(this.t * 0.17))) ** 1.6; L.stream.set(s * 0.8 * hush, sp, 0.9 + s * 0.35); L.brook.set(s ** 1.3 * hush, sp); L.fall.set(f * hush, fp, 0.55 + f * 0.8); L.deep.set(f * f * hush, fp * 0.5); L.wave.set(w * swell * hush, wp, 0.5 + swell * 0.9);
    // 天気
    const r = a.sky === 'rain' ? 1 : 0; L.rain.set(r * (a.inside ? 0.25 : 1) * hush, 0); L.drip.set(r * (a.inside ? 0 : 0.35 + 0.65 * wood) * hush, 0); L.roof.set(r * (a.inside ? 0.8 : 0) * hush); L.blizzard.set(a.sky === 'snow' ? (0.25 + W * 0.75) * hush : 0, 0.3 * Math.sin(this.t * 0.2), 0.7 + W * 0.8);
    if (r && W > 0.4 && this.every('bolt', 38)) { const near = Math.random(), far = 300 + 3200 * (1 - near), d = comb([a.look, Math.cos(this.t * 7)], [comb([a.me, 0]), 1]); this.flash = 0.45 + 0.55 * near; this.bolts.push({ t: this.t + far / 340, near, at: comb([a.me, 1], [d, 60]) }); } // 音は1秒に340 m：光ってから遅れて聞こえる
    for (const b of this.bolts.filter(b => b.t <= this.t)) { m.play(V.thunder, { bus: 'env', at: b.at, ref: 90, gain: 0.5 + b.near, k: b.near, name: 'thunder' }); this.bolts.splice(this.bolts.indexOf(b), 1); }
    // 焚き火
    const fires = a.fires.map(p => ({ p, b: bearing(p, a.me, a.look, a.up) })).filter(x => x.b.far < 30).sort((x, y) => x.b.far - y.b.far); L.fire.set(fires.length ? fade(fires[0].b.far, 5) * 0.8 : 0, fires[0]?.b.pan ?? 0); if (fires.length && this.every('crackle', 0.32)) m.play(V.crackle, { bus: 'env', at: fires[0].p, ref: 5, gain: 0.7, name: 'fire' });
    this.life(a, T, wood, gap, r ? 0.25 : 1); this.walkers(a, gap); this.music(T);
  }
  /** 鳥・虫・カエル・けもの */
  private life(a: Around, T: ReturnType<typeof mood>, wood: number, gap: (p: Vec3) => number, dry: number) {
    const m = this.mix, warm = a.tempC > 8, pick = <X>(l: X[]) => l[Math.floor(Math.random() * l.length)], real = a.animals.filter(c => callOf(c.id));
    // 目に見えている動物。場所はその動物のいる所
    if (real.length && this.every('animal', 7)) { const c = pick(real.filter(x => !DAYBIRD(x.id) || T.night < 0.7)); if (c) m.play(callOf(c.id)!, { bus: 'env', at: c.at, ref: c.kg > 60 ? 26 : 13, k: ['low', 'roar', 'yip'].some(n => callOf(c.id) === (V as unknown as Record<string, V.Voice>)[n]) ? c.kg : hash(c.key), name: c.id }); }
    // 木にとまっている小鳥：ここで暮らせる鳥だけ。1羽が同じ木で、同じ節をしばらく歌う
    const birds = a.fauna.filter(id => DAYBIRD(id) && callOf(id) && !['A00013', 'A00103', 'A00017', 'A00114', 'A00055', 'A00101', 'A00088', 'A00115', 'A00116'].includes(id)), song = (T.dawn * 1 + T.day * 0.45 + T.dusk * 0.4) * dry * (a.tempC > -5 ? 1 : 0.2);
    this.birds = this.birds.filter(b => b.left > 0 && gap(b.at) < 90); if (birds.length && a.trees.length && this.birds.length < 1 + 4 * song && song > 0.05 && this.every('perch', 3)) { const at = pick(a.trees); this.birds.push({ at: comb([at, 1], [a.up, 3.5]), k: Math.random(), id: pick(birds), left: 3 + Math.floor(Math.random() * 8) }); }
    if (this.birds.length && this.every('song', 3.4 / Math.max(0.12, song))) { const b = pick(this.birds); b.left--; m.play(callOf(b.id)!, { bus: 'env', at: b.at, ref: 17, gain: 0.8, k: b.k, name: 'bird' }); }
    // 夜：コオロギ・スズムシ・フクロウ・遠ぼえ、夕方：ヒグラシ、昼：セミ・ハチ
    const spot = (r: number): Vec3 => { const x = Math.random() * 6.283, s = comb([a.look, Math.cos(x)], [[a.look[1] * a.up[2] - a.look[2] * a.up[1], a.look[2] * a.up[0] - a.look[0] * a.up[2], a.look[0] * a.up[1] - a.look[1] * a.up[0]], Math.sin(x)]); return comb([a.me, 1], [s, r]); }, green = a.rain > 250;
    if (warm && green) { for (let i = 0; i < 3; i++) if (T.night > 0.15 && this.every(`cricket${i}`, 0.75 + i * 0.3)) m.play(V.cricket, { bus: 'env', at: this.home(`c${i}`, spot, gap, 7 + i * 5), ref: 9, gain: T.night * dry, k: [0.2, 0.55, 0.85][i], name: 'cricket' }); if (T.night > 0.4 && this.every('bell', 5)) m.play(V.bellBug, { bus: 'env', at: this.home('bell', spot, gap, 11), ref: 9, gain: dry, name: 'bellbug' }); if (T.dusk > 0.1 && wood > 0.2 && this.every('higurashi', 7)) m.play(V.higurashi, { bus: 'env', at: pick(a.trees), ref: 26, gain: T.dusk * dry, name: 'higurashi' }); if (T.day && a.tempC > 19 && wood > 0.2 && this.every('cicada', 9)) m.play(V.cicada, { bus: 'env', at: pick(a.trees), ref: 20, gain: dry, name: 'cicada' }); if (T.day && a.tempC > 13 && this.every('bee', 22)) m.play(V.bee, { bus: 'env', at: spot(2), ref: 3, name: 'bee' }); }
    if (T.night > 0.5 && a.fauna.includes('A00005') && a.trees.length && this.every('owl', 24)) m.play(V.owl, { bus: 'env', at: pick(a.trees), ref: 34, name: 'owl' });
    if (T.night > 0.5 && a.fauna.includes('A00041') && this.every('wolf', 85)) m.play(V.howl, { bus: 'env', at: spot(160), ref: 95, gain: 0.8, name: 'wolf' });
    if (warm && a.still.length && (T.night > 0.2 || T.dusk > 0.2 || a.sky === 'rain') && this.every('frog', 1.6)) { const p = pick(a.still); if (gap(p.at) < 70) m.play(V.frog, { bus: 'env', at: comb([p.at, 1], [comb([spot(1), 1], [a.me, -1]), 5]), ref: 12, k: pick([0.1, 0.35, 0.6, 0.9]), name: 'frog' }); }
    if (a.still.length && T.day + T.dawn > 0.3 && a.fauna.some(i => i === 'A00013' || i === 'A00103') && this.every('duck', 16)) m.play(V.duck, { bus: 'env', at: pick(a.still).at, ref: 24, name: 'duck' }); if (a.sea && T.night < 0.4 && a.fauna.some(i => i === 'A00114' || i === 'A00055') && this.every('gull', 9)) m.play(V.gull, { bus: 'env', at: comb([a.sea.at, 1], [a.up, 12]), ref: 40, name: 'gull' });
    if ((a.streams.length || a.still.length) && this.every('fish', 26)) { const p = pick([...a.streams, ...a.still]); if (gap(p.at) < 35) m.play(V.plop, { bus: 'env', at: p.at, ref: 9, name: 'plop' }); }
  }
  private homes = new Map<string, Vec3>();
  /** 虫は、しばらく同じ草むらで鳴く。離れたら別の虫 */
  private home(k: string, spot: (r: number) => Vec3, gap: (p: Vec3) => number, r: number) { let p = this.homes.get(k); if (!p || gap(p) > r * 3 || Math.random() < 0.004) this.homes.set(k, p = spot(r)); return p; }
  /** 動物と仲間の足音、仲間の仕事の音 */
  private walkers(a: Around, gap: (p: Vec3) => number) {
    const go = (key: string, at: Vec3, stride: number, gain: number, heavy: number) => { let f = this.feet.get(key); if (!f) this.feet.set(key, f = { at, go: 0 }); const d = Math.hypot(...comb([at, 1], [f.at, -1])); f.at = at; if (d > 4) { f.go = 0; return; } f.go += d; if (f.go > stride) { f.go = 0; this.mix.play(V.step(a.floor(at)), { at, ref: 5, gain, k: heavy, name: 'step2' }); } };
    for (const c of a.animals) if (!c.fly && !c.sea && c.kg > 4 && gap(c.at) < 22) go(c.key, c.at, 0.5 + Math.min(1.3, c.kg ** 0.25 * 0.28), Math.min(1.4, 0.4 + c.kg / 260), Math.min(1, c.kg / 300)); for (const p of a.folk) { if (gap(p.at) > 40) { this.acts.delete(p.key); continue; } go(p.key, p.at, 0.75, 0.6, 0.4); const W = p.act && p.craft ? CRAFTS[p.craft] : null; if (W) { if (this.every(`w${p.key}`, W[1])) this.mix.play(W[0], { at: p.at, ref: W[2], gain: W[3], name: `work-${p.craft}` }); } else if (p.act === 'Swing' && this.every(`w${p.key}`, 0.95)) this.mix.play(/axe|_a/.test(p.tool ?? '') ? V.chop : V.dig, { at: p.at, ref: 9, gain: 0.8, name: 'work' }); } for (const e of a.engines ?? []) if (gap(e.at) < 40 && this.every(`e${e.id}`, 0.9)) { this.mix.play(V.gears, { at: e.at, ref: 6, gain: 0.55, k: e.k, name: 'gears' }); if (e.kind === 'saw') this.mix.play(V.saw, { at: e.at, ref: 7, gain: 0.5, name: 'engine-saw' }); else if (e.kind === 'forge') this.mix.play(V.clang, { at: e.at, ref: 9, gain: 0.5, name: 'engine-forge' }); else if (e.kind === 'grind') this.mix.play(V.wheel, { at: e.at, ref: 6, gain: 0.8, name: 'engine-grind' }); } if (this.feet.size > 80) this.feet.clear();
  }
  /** 主人公の足音。m：動いた距離、wade：水の深さ [m]、swim：泳いでいる */
  walk(m: number, floor: V.Floor, run: boolean, crouch: boolean, swim: boolean) { this.walked += m; const s = swim ? 1.5 : run ? 1.25 : crouch ? 0.6 : 0.78; if (this.walked < s) return; this.walked = 0; if (swim) this.mix.play(V.splash, { gain: 0.35, k: 0.2, name: 'swim' }); else this.mix.play(V.step(floor), { gain: crouch ? 0.3 : run ? 1 : 0.65, k: run ? 1 : 0.4, name: `step-${floor}` }); }
  /** 動きの音 */
  fx(v: V.Voice, name: string, o: { at?: Vec3; gain?: number; k?: number; delay?: number; ref?: number } = {}) { this.mix.play(v, { ...o, name }); }
  /** 音楽：五音音階を、ぽつりぽつりと鳴らす。はじめは切 */
  private music(T: ReturnType<typeof mood>) { if (!this.mix.vol.bgm || !this.every('note', T.night > 0.5 ? 2.6 : 1.7)) return; const S = T.night > 0.5 ? [220, 261.6, 293.7, 329.6, 392] : [261.6, 293.7, 329.6, 392, 440, 523.3]; this.note = Math.max(0, Math.min(S.length - 1, this.note + Math.floor(Math.random() * 5) - 2)); this.mix.play(V.pluck, { bus: 'bgm', gain: 0.8, k: S[this.note], name: 'note' }); if (Math.random() < 0.3) this.mix.play(V.pluck, { bus: 'bgm', gain: 0.45, k: S[(this.note + 2) % S.length] / 2, delay: 0.4 }); }
  stop() { this.mix.stop(); }
}
/** 仕事の音：[声, 間かく 秒, 届く近さ, 大きさ] */ const CRAFTS: Record<string, [V.Voice, number, number, number]> = { saw: [V.saw, 0.75, 7, 0.6], clang: [V.clang, 0.95, 10, 0.7], chisel: [V.chisel, 0.95, 8, 0.6], potter: [V.wheel, 0.95, 5, 0.7], loom: [V.loom, 1.05, 6, 0.7], stove: [V.crackle, 0.6, 5, 0.5], kiln: [V.crackle, 0.45, 7, 0.7], grind: [V.wheel, 0.9, 6, 0.8], knock: [V.knock, 0.95, 8, 0.7] };
const hash = (s: string) => { let h = 7; for (let i = 0; i < s.length; i++) h = (Math.imul(h, 31) + s.charCodeAt(i)) | 0; return Math.abs(h % 1000) / 1000; };
