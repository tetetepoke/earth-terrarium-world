import { describe, expect, it, vi } from 'vitest';
import { stopZoom } from '../src/shell/no-zoom';
class Click extends Event { constructor(k: string, o: object) { super(k, o); } } vi.stubGlobal('MouseEvent', Click);
const setup = (field = false) => {
  const doc = new EventTarget() as unknown as Document, t = Object.assign(new EventTarget(), { closest: () => field ? {} : null }); let clicks = 0; t.addEventListener('click', () => clicks++); Object.assign(doc, { getElementById: () => ({ hidden: true }), defaultView: null }); stopZoom(doc);
  const send = (k: string, at: number, n = 1) => { const e = new Event(k, { cancelable: true }); Object.defineProperties(e, { target: { value: t }, timeStamp: { value: at }, touches: { value: Array(k === 'touchend' ? 0 : n).fill({}) }, changedTouches: { value: [{ clientX: 1, clientY: 2 }] } }); (doc as unknown as EventTarget).dispatchEvent(e); return e.defaultPrevented; };
  return { tap: (at: number) => { send('touchstart', at); return send('touchend', at + 20); }, swipe: (at: number) => { send('touchstart', at); send('touchmove', at + 5); return send('touchend', at + 20); }, clicks: () => clicks };
};
describe('2回タップの拡大を止める', () => {
  it('素早い2回目だけ止めて、押したことは伝える。ゆっくりなら何もしない', () => { const a = setup(); expect([a.tap(1000), a.tap(1150), a.tap(1300), a.tap(3000)]).toEqual([false, true, true, false]); expect(a.clicks()).toBe(2); });
  it('スクロールは押したことにしない。文字を入れる欄はそのまま', () => { const a = setup(); a.tap(1000); a.swipe(1100); expect(a.clicks()).toBe(0); const b = setup(true); b.tap(1000); expect(b.tap(1100)).toBe(false); });
});
