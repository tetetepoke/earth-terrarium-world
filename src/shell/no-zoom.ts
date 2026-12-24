// iPhone の Safari は、素早い2回タップを「画面の拡大」と受け取ることがある（touch-action だけでは防ぎきれない）。
// 2回目のタップの既定の動きを止め、代わりに押したことだけを伝える。連打は1回ずつ数えられる。
// 文字を大きくする2本指の拡大は、図鑑などでは使えるままにし、冒険の画面だけ止める
export const DOUBLE_MS = 450;
export function stopZoom(doc: Document = document) {
  let last = 0, moved = false, many = false;
  doc.addEventListener('touchstart', e => { many = e.touches.length > 1 || (many && e.touches.length > 0); if (e.touches.length === 1) { moved = false; many = false; } }, { passive: true });
  doc.addEventListener('touchmove', () => { moved = true; }, { passive: true });
  doc.addEventListener('touchend', e => {
    const quick = e.timeStamp - last < DOUBLE_MS; last = e.timeStamp; const t = e.target as Element | null;
    if (!quick || !e.cancelable || !t || t.closest('input, textarea, select')) return;
    e.preventDefault(); if (moved || many) return;
    const p = e.changedTouches[0]; t.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, clientX: p.clientX, clientY: p.clientY, view: doc.defaultView }));
  }, { passive: false });
  // もう拡大されているときは、2本指で元に戻せるように止めない
  const inWalk = (e: Event) => { if (!doc.getElementById('walk')?.hidden && (doc.defaultView?.visualViewport?.scale ?? 1) < 1.02) e.preventDefault(); };
  for (const k of ['gesturestart', 'gesturechange', 'dblclick']) doc.addEventListener(k, inWalk, { passive: false });
}
