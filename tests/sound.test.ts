import { describe, expect, it } from 'vitest';
import type { Vec3 } from '@et/sim/cubesphere';
import { ENTRIES } from '@et/atlas/entries';
import { START, bearing, fade } from '../src/sound/mixer';
import { Soundscape, callOf, mood, windOf, type Around } from '../src/sound/soundscape';
const UP: Vec3 = [0, 1, 0], ME: Vec3 = [0, 1000, 0], LOOK: Vec3 = [0, 0, -1], at = (x: number, z: number, y = 0): Vec3 => [x, 1000 + y, z];
const base = (o: Partial<Around> = {}): Around => ({ me: ME, look: LOOK, up: UP, hour: 12, sky: 'clear', inside: false, tempC: 18, height: 100, rain: 900, asleep: false, streams: [], falls: [], still: [], sea: null, trees: [], fires: [], animals: [], fauna: [], folk: [], floor: () => 'grass', ...o });
const TREES = Array.from({ length: 12 }, (_, i) => at(Math.cos(i) * (6 + i), Math.sin(i) * (6 + i))), run = (o: Partial<Around>, sec = 240, s = new Soundscape()) => { for (let t = 0; t < sec; t += 0.1) s.update(0.1, base(o), 600 + t); return s; };
const L = (s: Soundscape) => (s as unknown as { L: Record<string, { level: number }> }).L;

describe('音の向きと大きさ', () => {
  it('右の物は右から、左の物は左から。向きを変えると変わる。遠いほど小さい', () => {
    expect(bearing(at(10, 0), ME, LOOK, UP).pan).toBeGreaterThan(0.95); expect(bearing(at(-10, 0), ME, LOOK, UP).pan).toBeLessThan(-0.95); expect(Math.abs(bearing(at(0, -10), ME, LOOK, UP).pan)).toBeLessThan(0.01); expect(bearing(at(0, 10), ME, LOOK, UP).front).toBeLessThan(-0.9); expect(bearing(at(10, 0), ME, [0, 0, 1], UP).pan).toBeLessThan(-0.95); let v = 2; for (const m of [0, 5, 20, 60, 120]) { expect(fade(m, 10)).toBeLessThan(v); v = fade(m, 10); } expect(fade(999, 10)).toBe(0);
  });
  it('川と滝は、近づくと大きくなり、離れると小さくなる', () => {
    const f = (x: number) => { const s = run({ streams: [{ at: at(x, 0), power: 0.6 }], falls: [{ at: at(-x * 3, 0), power: 1 }] }, 2); return [L(s).stream.level, L(s).fall.level]; }; const a = f(2), b = f(15), c = f(70); expect(a[0]).toBeGreaterThan(b[0]); expect(b[0]).toBeGreaterThan(c[0]); expect(a[1]).toBeGreaterThan(b[1]); expect(b[1]).toBeGreaterThan(c[1]); expect(L(run({}, 2)).stream.level).toBe(0);
  });
});
describe('場所・時刻・天気', () => {
  it('朝がいちばん鳥が鳴く。夜は虫とフクロウ。夕方はヒグラシ', () => {
    const F = { trees: TREES, fauna: ['A00026', 'A00085', 'A00005', 'A00041'] }, dawn = run({ ...F, hour: 6 }).mix.count, noon = run({ ...F, hour: 12, tempC: 24 }).mix.count, dusk = run({ ...F, hour: 18 }).mix.count, night = run({ ...F, hour: 0 }, 400).mix.count;
    expect(dawn.bird).toBeGreaterThan(noon.bird * 1.3); expect(night.bird ?? 0).toBeLessThan(4); expect(night.cricket).toBeGreaterThan(100); expect(noon.cricket ?? 0).toBe(0); expect(night.owl).toBeGreaterThan(3); expect(night.wolf).toBeGreaterThan(0); expect(dusk.higurashi).toBeGreaterThan(5); expect(noon.higurashi ?? 0).toBe(0); expect(noon.cicada).toBeGreaterThan(5); expect(mood(6).dawn).toBe(1);
  });
  it('その土地で暮らせない鳥や動物は鳴かない。寒い土地では虫も鳴かない', () => { const c = run({ trees: TREES, hour: 6, fauna: ['A00009'] }).mix.count; expect(c.bird ?? 0).toBe(0); const n = run({ trees: TREES, hour: 0, tempC: -5 }).mix.count; expect(n.cricket ?? 0).toBe(0); expect(n.owl ?? 0).toBe(0); });
  it('近くの動物は、いる所から鳴き、歩くと足音がする。キリンは鳴かない', () => { let x = 0; const s = new Soundscape(); for (let t = 0; t < 120; t += 0.1) { x += 0.12; s.update(0.1, base({ animals: [{ key: 'a', id: 'A00041', at: at(6 + x % 3, 2), fly: false, sea: false, moving: true, run: false, kg: 40 }] }), 600); } expect(s.mix.count.A00041).toBeGreaterThan(4); expect(s.mix.count.step2).toBeGreaterThan(50); expect(callOf('A00009')).toBeNull(); });
  it('雨・雷・屋根の下・吹雪・風', () => {
    const r = run({ sky: 'rain', height: 2800 }, 400), i = run({ sky: 'rain', inside: true }, 2), w = run({ sky: 'snow', height: 3000 }, 20); expect(L(r).rain.level).toBe(1); expect(r.mix.count.thunder).toBeGreaterThan(2); expect(L(i).roof.level).toBeGreaterThan(0.5); expect(L(i).rain.level).toBeLessThan(0.4); expect(L(w).blizzard.level).toBeGreaterThan(0.4); expect(windOf(3200, 100, 'clear')).toBeGreaterThan(windOf(50, 100, 'clear')); expect(L(run({ trees: TREES, height: 2500 }, 30)).leaves.level).toBeGreaterThan(L(run({ trees: TREES, height: 50 }, 30)).leaves.level);
  });
  it('雷は、光ってから遅れて鳴る', () => { const s = new Soundscape(); let lit = -1, boom = -1; for (let t = 0; t < 900 && boom < 0; t += 0.05) { s.update(0.05, base({ sky: 'rain', height: 2800 }), 600); if (lit < 0 && s.flash > 0.4) lit = t; if (s.mix.count.thunder) boom = t; } expect(lit).toBeGreaterThan(0); expect(boom - lit).toBeGreaterThan(0.7); expect(boom - lit).toBeLessThan(12); });
  it('池のカエル、海のカモメと波、焚き火、仲間の仕事', () => { const c = run({ still: [{ at: at(9, 0) }], hour: 21, fires: [at(2, 0)], folk: [{ key: 'f', at: at(5, 5), moving: false, act: 'Swing', tool: 'stone_axe' }] }).mix.count; expect(c.frog).toBeGreaterThan(20); expect(c.fire).toBeGreaterThan(100); expect(c.work).toBeGreaterThan(50); const s = run({ sea: { at: at(20, 0) }, fauna: ['A00114'] }); expect(s.mix.count.gull).toBeGreaterThan(5); expect(L(s).wave.level).toBeGreaterThan(0.05); });
  it('足音は歩いた分だけ。しゃがむと細かく静か。音楽は、はじめは切', () => { const s = new Soundscape(); for (let i = 0; i < 100; i++) s.walk(0.1, 'sand', false, false, false); expect(s.mix.count['step-sand']).toBeGreaterThan(10); expect(s.mix.count['step-sand']).toBeLessThan(14); expect(START.bgm).toBe(0); expect(run({}, 60).mix.count.note ?? 0).toBe(0); });
  it('鳴き声の表は、図鑑にある動物だけ', () => { const ids = new Set(ENTRIES.map(e => e.id)); let n = 0; for (const e of ENTRIES) if (callOf(e.id)) n++; expect(n).toBeGreaterThan(50); expect(ids.has('A00140')).toBe(true); });
});
