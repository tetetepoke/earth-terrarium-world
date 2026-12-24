export { escapeHtml as esc } from '@et/ui/format';
export const $ = <T extends HTMLElement = HTMLElement>(s: string, el: ParentNode = document) => el.querySelector(s) as T;
export type Tab = 'earth' | 'adventure' | 'atlas';
export const TABS: [Tab, string, string][] = [['earth', '地球', 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M3 12h18M12 3c5 5 5 13 0 18M12 3c-5 5-5 13 0 18'], ['adventure', '冒険', 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M16 8l-2.5 5.5L8 16l2.5-5.5z'], ['atlas', '図鑑', 'M12 6c-2-1.6-5-2-8-1.6V19c3-.4 6 0 8 1.6 2-1.6 5-2 8-1.6V4.4C17 4 14 4.400 12 6zM12 6v14.500']];
/** 下から出るパネル。1つだけ開く */
let closeSheet: (() => void) | null = null;
export function sheet(title: string, html: string, onClose?: () => void): HTMLElement {
  closeSheet?.();
  const box = $('#sheet'), back = document.activeElement as HTMLElement | null;
  box.innerHTML = `<div class="shade" data-x></div><section tabindex="-1" role="dialog" aria-modal="true" aria-label="${title}"><header><h2>${title}</h2><button data-x class="round" aria-label="閉じる">✕</button></header><div class="body">${html}</div></section>`;
  box.hidden = false;
  const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
  const close = () => { if (closeSheet !== close) return; closeSheet = null; box.hidden = true; box.innerHTML = ''; window.removeEventListener('keydown', key, true); onClose?.(); back?.isConnected && back.focus({ preventScroll: true }); };
  closeSheet = close;
  box.querySelectorAll<HTMLElement>('[data-x]').forEach(b => b.onclick = close);
  window.addEventListener('keydown', key, true);
  $('section', box).focus({ preventScroll: true });
  return $('.body', box);
}
export const hideSheet = () => closeSheet?.();
let timer = 0;
export function toast(text: string) {
  let t = document.getElementById('toast'); if (!t) { t = document.createElement('div'); t.id = 'toast'; t.setAttribute('role', 'status'); document.body.append(t); }
  t.textContent = text; t.classList.add('on'); clearTimeout(timer); timer = window.setTimeout(() => t.classList.remove('on'), 4500);
}
