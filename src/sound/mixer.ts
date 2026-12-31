// 音の出口：音量3つ（環境音・効果音・音楽）、向きと距離、屋内のこもり。iPhone では、はじめて画面をさわったときに鳴り始める
import type { Vec3 } from '@et/sim/cubesphere';
import { comb, cross, dot } from '../terrain/vec';
import { noise, type Ctx, type Voice } from './voices';
export type Bus = 'env' | 'fx' | 'bgm';
export const BUSES: Record<Bus, string> = { env: '自然の音', fx: '動きの音', bgm: '音楽' };
export const LEVELS = [['切', 0], ['小', 0.35], ['中', 0.7], ['大', 1]] as const;
const KEY = 'etWorld.sound.v1';
export type Volumes = Record<Bus, number>;
export const START: Volumes = { env: 0.7, fx: 0.7, bgm: 0 }; // 音楽は、はじめは切。自然の音だけで遊べるように
export function readVolumes(): Volumes { try { const v = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Volumes; return Object.fromEntries((Object.keys(START) as Bus[]).map(k => [k, Number.isFinite(v?.[k]) ? Math.max(0, Math.min(1, v[k])) : START[k]])) as Volumes; } catch { return { ...START }; } }
/** 右〜左（1〜−1）、前〜後ろ（1〜−1）、距離 [m] */
export function bearing(at: Vec3, me: Vec3, look: Vec3, up: Vec3): { pan: number; front: number; far: number } { const v = comb([at, 1], [me, -1]), far = Math.hypot(...v), r = cross(look, up), x = dot(v, r), z = dot(v, look), l = Math.max(0.6, Math.hypot(x, z)); return { pan: Math.max(-1, Math.min(1, x / l)) * Math.min(1, far / 1.5), front: z / l, far }; }
/** 距離による大きさ。ref [m] で半分になる */
export const fade = (far: number, ref: number) => ref / (ref + far) * Math.max(0, 1 - far / (ref * 14));
export interface Loop { set(v: number, pan?: number, tone?: number): void; readonly level: number }

export class Mixer {
  c: Ctx | null = null; vol = readVolumes(); private out: Partial<Record<Bus, GainNode>> = {}; private roof: BiquadFilterNode | null = null; private live = 0; private pose = { me: [0, 0, 0] as Vec3, look: [1, 0, 0] as Vec3, up: [0, 1, 0] as Vec3 }; /** 鳴らした数（確認用） */ readonly count: Record<string, number> = {};
  /** 画面をさわったときに呼ぶ。2回目からは、止まっていれば再開する */
  wake() { if (typeof AudioContext === 'undefined') return; if (this.c) { const c = this.c as AudioContext; if (c.state !== 'running' && c.state !== 'closed' && !document.hidden) void c.resume().catch(() => {}); return; } try { const s = (navigator as unknown as { audioSession?: { type: string } }).audioSession; if (s) s.type = 'ambient'; this.use(new AudioContext({ latencyHint: 'balanced' })); void (this.c as unknown as AudioContext).resume().catch(() => {}); } catch (e) { console.warn('音を出せません', e); } }
  use(c: Ctx) { this.c = c; const m = c.createDynamicsCompressor(); m.threshold.value = -16; m.ratio.value = 5; m.connect(c.destination); this.roof = c.createBiquadFilter(); this.roof.type = 'lowpass'; this.roof.frequency.value = 18000; this.roof.connect(m); for (const b of Object.keys(START) as Bus[]) { const g = this.out[b] = c.createGain(); g.gain.value = this.vol[b]; g.connect(b === 'env' ? this.roof : m); } }
  set(b: Bus, v: number) { this.vol[b] = v; try { localStorage.setItem(KEY, JSON.stringify(this.vol)); } catch { /* 保存できなくても、今は変わる */ } const g = this.out[b]; if (g && this.c) g.gain.setTargetAtTime(v, this.c.currentTime, 0.1); }
  /** 屋内では、外の音がこもる。0：外、1：家の中 */ private roofed = -1; inside(k: number) { if (k === this.roofed) return; this.roofed = k; if (this.roof && this.c) this.roof.frequency.setTargetAtTime(18000 * (0.055 ** k), this.c.currentTime, 0.4); }
  place(me: Vec3, look: Vec3, up: Vec3) { this.pose = { me, look, up }; }
  /** 1回の音。at：鳴っている場所（無ければ自分のそば）、ref：半分の大きさになる距離 [m]、delay：遅れ [秒] */
  play(v: Voice, o: { bus?: Bus; at?: Vec3 | null; ref?: number; gain?: number; k?: number; delay?: number; name?: string } = {}) {
    const c = this.c, bus = this.out[o.bus ?? 'fx']; if (o.name) this.count[o.name] = (this.count[o.name] ?? 0) + 1; if (!c || !bus || !this.vol[o.bus ?? 'fx'] || this.live > 40 || (c.state !== 'running' && 'resume' in c)) return; let g = o.gain ?? 1, pan = 0, dull = 0; if (o.at) { const b = bearing(o.at, this.pose.me, this.pose.look, this.pose.up); g *= fade(b.far, o.ref ?? 14); pan = b.pan; dull = Math.min(1, b.far / 160) + (b.front < 0 ? 0.18 : 0); } if (g < 0.004) return;
    const a = c.createGain(), p = c.createStereoPanner(), f = c.createBiquadFilter(); a.gain.value = g; p.pan.value = pan; f.type = 'lowpass'; f.frequency.value = 17000 * 0.12 ** Math.min(1.2, dull); f.connect(a).connect(p).connect(bus); const t = c.currentTime + 0.02 + (o.delay ?? 0), end = v(c, f, t, o.k); this.live++; window.setTimeout(() => { this.live--; p.disconnect(); }, Math.max(60, (end - c.currentTime + 1.2) * 1000));
  }
  /** 続いている音（川・風・雨など）。長さのちがう雑音を2つ重ね、ゆっくり強弱を付けるので、くり返しに聞こえない */
  loop(kind: Parameters<typeof noise>[1], type: BiquadFilterType, hz: number, q: number, gain: number, bus: Bus = 'env'): Loop {
    let made: { g: GainNode; p: StereoPannerNode; f: BiquadFilterNode; run: (AudioBufferSourceNode | OscillatorNode)[]; v: number; pan: number; tone: number; c: Ctx } | null = null, last = 0, quiet = 0; const m = this; return { get level() { return last; }, set(v, pan = 0, tone = 1) {
      last = v; const c = m.c; if (!c || !m.out[bus]) return; if (made && made.c !== c) made = null; if (!m.vol[bus] || v < (made ? 0.006 : 0.012)) v = 0; // 音量「切」と、ほとんど聞こえない大きさは、鳴らさない
      // 聞こえなくなって3秒たったら、音の出どころを止める（鳴らしたままだと、無音でも計算が続く）
      if (!v) { if (!made) return; quiet ||= c.currentTime; if (c.currentTime - quiet > 3) { for (const s of made.run) { s.stop(); s.disconnect(); } made.p.disconnect(); made = null; quiet = 0; return; } } else quiet = 0;
      if (!made) { const run: (AudioBufferSourceNode | OscillatorNode)[] = []; const f = c.createBiquadFilter(), g = c.createGain(), p = c.createStereoPanner(); f.type = type; f.frequency.value = hz; f.Q.value = q; g.gain.value = 0; for (const r of [1, 0.737]) { const s = c.createBufferSource(), h = c.createGain(), l = c.createOscillator(), d = c.createGain(); s.buffer = noise(c, kind); s.loop = true; s.playbackRate.value = r; h.gain.value = 0.6; l.frequency.value = 0.07 + 0.11 * r * Math.random(); d.gain.value = 0.22; l.connect(d).connect(h.gain); s.connect(h).connect(f); s.start(0, Math.random() * 3); l.start(); run.push(s, l); } f.connect(g).connect(p).connect(m.out[bus]!); made = { g, p, f, run, v: -1, pan: 9, tone: 0, c }; }
      // 変わったときだけ、指示を出す
      const t = c.currentTime; if (Math.abs(v - made.v) > 0.004 || (!v && made.v)) made.g.gain.setTargetAtTime(v * gain, t, 0.35), made.v = v; if (Math.abs(pan - made.pan) > 0.03) made.p.pan.setTargetAtTime(pan, t, 0.12), made.pan = pan; if (Math.abs(tone - made.tone) > 0.015) made.f.frequency.setTargetAtTime(hz * tone, t, 0.4), made.tone = tone; } };
  }
  stop() { const c = this.c as AudioContext | null; this.c = null; if (c && 'close' in c) void c.close().catch(() => {}); }
}
