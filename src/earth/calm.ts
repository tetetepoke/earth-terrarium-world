// 地球の観察画面を軽くする。科学シミュレーター側のコードは変えず、この画面の中だけで、描き方の決まりを差し替える
import type { PlanetView } from '@et/render/planet-view';
import { quality } from '../adventure/quality';
import { loads } from '../adventure/load-log';
interface Inside { loop: () => void; raf: number; adapt: (ms: number, now: number) => void; pixelRatio: number; resize(): void; dirty: boolean; lod: { quality: number; pending: number; wanted: Map<string, unknown>; dispatch(): void } }
/** 作る地面が残っていないのに「残り」の数が前のままになり、止まっていても描き続けていた。残りが無ければ0にする */
export function settle(l: Inside['lod']) { const send = l.dispatch; l.dispatch = function (this: Inside['lod']) { if (!this.wanted.size) this.pending = 0; send.call(this); }; }
/** 回す・近づく間だけ、決めた回数で描く。戻り値：片づける */
export function calmGlobe(view: PlanetView): () => void {
  const v = view as unknown as Inside, P = quality.globe, G = view.renderer, inner = v.loop; let drawn = 0, was = 0; settle(v.lod); v.adapt = () => {}; // もとの調整は60回を前提にしているので、30回の上限では下げ続けてしまう。ここの調整にまとめる
  // 細かさを変えると画面が消えるので、描く直前に変える
  const size = () => { const r = quality.globeLook.ratio; if (r !== v.pixelRatio) { v.pixelRatio = r; G.setPixelRatio(r); v.resize(); } };
  const fit = () => { v.lod.quality = quality.mode === 'ultra' ? 0.75 : Math.max(0.6, 1 - quality.globe.step * 0.1); v.dirty = true; };
  v.loop = () => {
    const t = performance.now(); if (document.hidden || !P.due1(t)) { v.raf = requestAnimationFrame(v.loop); return; } size(); inner(); // inner が、次の呼び出しも頼む
    const n = G.info.render.frame; if (n === drawn) { was = 0; P.rest(); return; } drawn = n; if (!was) { was = 1; return; } if (P.drew(t, performance.now() - t)) quality.changed();
  };
  P.seen = (s, n, rate) => loads.add('globe', s, n, rate, P.cap, () => ({ mode: quality.mode, ms: Math.round(P.busy * 10) / 10, step: P.step, ratio: G.getPixelRatio(), calls: G.info.render.calls, tris: G.info.render.triangles, geo: G.info.memory.geometries, tex: G.info.memory.textures, folk: 0 }));
  const off = quality.on(fit); fit(); return () => { off(); P.seen = null; };
}
