// 主人公の動きの切り替え。今の動きを強め、ほかの動きはすべて消す。重みの合計はいつも1なので、前の動きが残らない
import type { AnimationAction } from 'three';
export class Blend {
  act = ''; private w = new Map<string, number>(); private sec = 0.2;
  constructor(private acts: Record<string, AnimationAction>) {}
  /** again：同じ動きでも、はじめからやり直す */
  play(n: string, speed = 1, sec = 0.2, again = false) {
    const a = this.acts[n]; if (!a) return; a.timeScale = speed; if (n === this.act && !again) return;
    a.reset(); a.clampWhenFinished = true; a.play(); if (!this.w.has(n)) this.w.set(n, this.w.size ? 0 : 1); this.act = n; this.sec = sec; this.put();
  }
  /** 毎回の表示の前に呼ぶ */
  step(dt: number) {
    const was = this.w.get(this.act); if (was === undefined || this.w.size === 1 && was === 1) return; const now = Math.min(1, was + dt / this.sec), k = was < 1 ? (1 - now) / (1 - was) : 0;
    for (const [n, v] of this.w) { if (n === this.act) this.w.set(n, now); else if (v * k < 1e-4) { this.w.delete(n); this.acts[n].stop(); } else this.w.set(n, v * k); } this.put();
  }
  private put() { for (const [n, v] of this.w) this.acts[n].setEffectiveWeight(v); }
  get weights() { return Object.fromEntries(this.w); }
}
