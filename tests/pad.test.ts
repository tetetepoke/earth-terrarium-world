import { describe, expect, it } from 'vitest';
import { B, changeLast, readPad, toward } from '../src/shell/pad';
const pad = (on: number[], n = 17, axes = [0, 0, 0, 0], mapping: GamepadMappingType = 'standard') => ({ id: 'Pro Controller', mapping, axes, buttons: Array.from({ length: n }, (_, i) => ({ pressed: on.includes(i) })) });
const held = (g: ReturnType<typeof pad>) => readPad(g).b.flatMap((x, i) => x ? [i] : []);
describe('コントローラー', () => {
  it('ふつうの並びは、そのまま読む。スティックの小さなずれは無視する', () => { expect(held(pad([1, 9, 12]))).toEqual([B.A, B.PLUS, B.UP]); expect(readPad(pad([], 17, [0.1, -1, 0.17, 1])).ax).toEqual([0, -1, 0, 1]); });
  it('並びが分からないブラウザでも、プロコンの元の並びで読む。HOMEや撮影を十字キーと間違えない', () => {
    expect(held(pad([1, 3, 9], 14, [0, 0, 0, 0], ''))).toEqual([B.A, B.X, B.PLUS]); expect(held(pad([12, 13], 14, [0, 0, 0, 0], ''))).toEqual([]);
    const hat = (v: number) => held(pad([], 14, [0, 0, 0, 0, 0, 0, 0, 0, 0, v], '')); expect(hat(-1)).toEqual([B.UP]); expect(hat(-0.4286)).toEqual([B.RIGHT]); expect(hat(0.1429)).toEqual([B.DOWN]); expect(hat(0.7143)).toEqual([B.LEFT]); expect(hat(1.2857)).toEqual([]); expect(held(pad([14], 18, [0, 0, 0, 0], ''))).toEqual([B.UP]);
  });
  it('選ぶ：押した向きの、いちばん近いボタンへ。長さのちがう行でも、下を押せば次の行へ', () => {
    const at = (left: number, top: number, width = 80, height = 40) => ({ left, top, width, height }), l = [at(0, 0), at(100, 0), at(0, 60, 180), at(220, 120)];
    expect(toward(l, l[0], 'right')[0]).toBe(1); expect(toward(l, l[1], 'down')[0]).toBe(2); expect(toward(l, l[2], 'down')[0]).toBe(3); expect(toward(l, l[2], 'up')[0]).toBe(0); expect(toward(l, l[0], 'left')).toEqual([]);
  });
  it('文字：にごる字・小さい字に変える', () => { expect(changeLast('か')).toBe('が'); expect(changeLast('がか')).toBe('がが'); expect(changeLast('は')).toBe('ば'); expect(changeLast('ば')).toBe('ぱ'); expect(changeLast('つ')).toBe('づ'); expect(changeLast('カ')).toBe('ガ'); expect(changeLast('ん')).toBe('ん'); expect(changeLast('')).toBe(''); });
});
