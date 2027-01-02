// プロコンなどのコントローラーだけで、すべての画面を動かす。
// 歩く：左＝移動、右＝見回す、A＝話す・採る・使う・眠る（Rか十字キーの上下で選ぶ）、B＝走る、X＝ジャンプ、Y・ZR＝なぐる・投げる、L・左スティック押し＝しゃがむ、ZL＝カメラを後ろへ、＋＝メニュー、−＝地図
// 画面：十字キーか左スティック＝選ぶ、A＝決める、B＝とじる、L・R＝切り替え、右スティック＝送る
// 地球：左＝回す、右＝近づく・向きを変える、A＝まん中の場所を選ぶ
import { $, hideSheet, sheet, toast, type Tab } from './ui';

export const B = { B: 0, A: 1, Y: 2, X: 3, L: 4, R: 5, ZL: 6, ZR: 7, MINUS: 8, PLUS: 9, LS: 10, RS: 11, UP: 12, DOWN: 13, LEFT: 14, RIGHT: 15 } as const;
type Raw = Pick<Gamepad, 'axes' | 'mapping' | 'id'> & { buttons: readonly { pressed: boolean }[] };
export interface PadNow { b: boolean[]; ax: [number, number, number, number] }
const dead = (v = 0) => Math.abs(v) < 0.18 ? 0 : Math.max(-1, Math.min(1, (v - Math.sign(v) * 0.18) / 0.82));
/** ボタンの並びをそろえる。standard でないとき（パソコンの一部のブラウザ）は、プロコンの元の並び（B A Y X L R ZL ZR − ＋ 左 右）として読む。0〜11 は同じ番号 */
export function readPad(g: Raw): PadNow {
  const b = Array.from({ length: 16 }, (_, i) => !!g.buttons[i]?.pressed);
  if (g.mapping !== 'standard') { // 12・13 は HOME と撮影。十字キーは、軸の10番目か、いちばん後ろの4つのボタンに入る
    const n = g.buttons.length, h = g.axes[9]; for (let i = 0; i < 4; i++) b[12 + i] = n >= 18 && !!g.buttons[n - 4 + i]?.pressed;
    if (h !== undefined && Math.abs(h) <= 1.01) { const k = Math.round((h + 1) * 3.5); b[B.UP] ||= k === 0 || k === 1 || k === 7; b[B.RIGHT] ||= k >= 1 && k <= 3; b[B.DOWN] ||= k >= 3 && k <= 5; b[B.LEFT] ||= k >= 5 && k <= 7; }
  }
  return { b, ax: [dead(g.axes[0]), dead(g.axes[1]), dead(g.axes[2]), dead(g.axes[3])] };
}
interface Box { left: number; top: number; width: number; height: number }
export type Way = 'up' | 'down' | 'left' | 'right';
/** その向きにある物を、近い順に並べる。上下は、横に少しずれていても次の行へ進む */
export function toward(boxes: Box[], from: Box, way: Way): number[] {
  const v = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] }[way], mid = (r: Box) => [r.left + r.width / 2, r.top + r.height / 2], [x, y] = mid(from), up = v[0] === 0;
  return boxes.map((r, i) => { const [a, b] = mid(r), along = (a - x) * v[0] + (b - y) * v[1], side = up ? Math.max(0, r.left - from.left - from.width, from.left - r.left - r.width) : Math.max(0, r.top - from.top - from.height, from.top - r.top - r.height), off = up ? Math.abs(a - x) : Math.abs(b - y); return { i, along, s: along + side * (up ? 0.8 : 4) + off * 0.1 }; }).filter(o => o.along > 6).sort((a, b) => a.s - b.s).map(o => o.i);
}
/** 歩く画面が毎こま読む、スティックとボタンの状態 */
export const padState = { /** 最後にさわった時刻 [ms] */ at: 0, on: false, x: 0, y: 0, rx: 0, ry: 0, run: false };

export interface PadWalk { readonly started: boolean; attack(): void; jump(): void; sneak(): void; info(): void; openBag(tab?: 'have' | 'make'): void; openTown(): void; openTime(): void; behind(): void; peek(): void; zoomBy(k: number): void; swap(d: number): void; setHigh(h: boolean): void; first(): string[]; stats: { high: boolean; asleep: boolean; flow: string } }
interface Hooks { tab(): Tab; open(t: Tab): void; walk(): PadWalk | null; leave(): void; earth: { padMove(lx: number, ly: number, rx: number, ry: number, dt: number): void; padPick(): void } }
const PRESS = 'button,a[href],summary,select,input:not([type=hidden]):not([type=file]),[role=button]';
const HELP = [['左スティック', '歩く'], ['右スティック', '見回す'], ['A', '話す・採る・使う'], ['R・十字キー 上下', 'Aですることを選ぶ（掘る・盛る・整地も）'], ['B（押したまま）', '走る'], ['X', 'ジャンプ（釣りの間は、しかけを上げる）'], ['Y・ZR', 'なぐる・投げる'], ['L・左スティック押し', 'しゃがむ・立つ'], ['ZL', 'カメラを後ろへ'], ['右スティック押し', '目の前の動物を調べる'], ['十字キー 左右', '武器を持ちかえる'], ['ZL＋右スティック上下', '近づく・離れる'], ['＋', 'メニュー'], ['−', '地図']];

export class PadControl {
  /** つないでいない間は、たまに確かめるだけ */ private idle = 0;
  private prev: boolean[] = []; private index = -1; private focus: HTMLElement | null = null; private key = ''; private at: Box | null = null; private layer: HTMLElement | null = null; private held = 0; private way: Way | '' = ''; private last = 0; private act = ''; private lost = 9;
  constructor(private h: Hooks) {
    addEventListener('gamepadconnected', e => { this.show(true); toast(`🎮 ${/pro controller|057e/i.test((e as GamepadEvent).gamepad.id) ? 'プロコン' : 'コントローラー'}をつなぎました。＋でメニューが開きます`); });
    addEventListener('gamepaddisconnected', () => { this.index = -1; this.show(false); });
    // 指やマウスで押したら、ボタンの名前と枠を消す
    addEventListener('pointerdown', e => { if (e.isTrusted) this.show(false); }, true);
    const loop = (t: number) => { requestAnimationFrame(loop); const dt = Math.min(0.1, (t - this.last) / 1000); this.last = t; if (!document.hidden && (this.index >= 0 || padState.on || this.idle++ % 6 === 0)) this.poll(dt); }; requestAnimationFrame(loop);
  }
  private show(on: boolean) { if (padState.on === on) return; padState.on = on; document.body.classList.toggle('pad', on); if (!on) { this.aim(null); padState.x = padState.y = padState.rx = padState.ry = 0; padState.run = false; document.querySelectorAll('.padAct,.padNext').forEach(b => b.classList.remove('padAct', 'padNext')); } }
  /** つながっている物のうち、最後に動かした物を使う */
  private pad(): PadNow | null {
    const l = [...(navigator.getGamepads?.() ?? [])], live = (g: Gamepad | null | undefined): g is Gamepad => !!g && g.connected && g.buttons.length >= 10; let now: PadNow | null = null;
    for (const [i, g] of l.entries()) if (live(g) && i !== this.index) { const r = readPad(g); if (r.b.some(x => x) || (this.index < 0 && r.ax.some(x => Math.abs(x) > 0.4))) { this.index = i; this.prev = []; now = r; } }
    const g = l[this.index]; if (now) return now; if (!live(g)) { this.index = -1; return null; } return readPad(g);
  }
  poll(dt: number) {
    const p = this.pad(); if (!p) return; const down = (i: number) => p.b[i] && !this.prev[i]; if (p.b.some(x => x) || p.ax.some(x => x)) { this.show(true); padState.at = performance.now(); } if (!padState.on) { this.prev = p.b; return; }
    padState.x = padState.y = padState.rx = padState.ry = 0; padState.run = false;
    const w = this.h.walk(), box = $('#sheet'), kana = document.getElementById('kana'), walkBox = $('#walk');
    if (kana) this.pick(p, dt, kana, down, () => kana.remove());
    else if (!box.hidden) { this.pick(p, dt, box, down, hideSheet); if (down(B.PLUS)) hideSheet(); if (down(B.L) || down(B.R)) this.turnTab(box, down(B.R) ? 1 : -1); else if (down(B.ZL) || down(B.ZR)) this.turnChip(box, down(B.ZR) ? 1 : -1); }
    else if (!walkBox.hidden) { const stop = walkBox.querySelector<HTMLElement>('.empty'); if (stop) this.pick(p, dt, stop, down, () => {}); else if (w?.started) this.play(p, w, down); }
    else this.page(p, dt, down);
    this.prev = p.b;
  }
  // ---------- 歩く ----------
  private play(p: PadNow, w: PadWalk, down: (i: number) => boolean) {
    this.aim(null); this.layer = null; const s = w.stats; if (s.asleep) { if (down(B.A) || down(B.B)) this.tap($('#walk [data-a=wake]')); return; }
    if (s.flow === 'skip') { if (down(B.A) || down(B.B)) $('#walk [data-a=flowstop]')?.click(); return; }
    padState.rx = p.ax[2]; padState.ry = p.ax[3]; if (down(B.PLUS)) return this.menu(w); if (down(B.MINUS)) return w.info();
    if (s.flow !== 'play' && !s.high) { if (down(B.A) || down(B.B)) $('#walk [data-a=flowback]')?.click(); else if (s.flow === 'fast') { padState.x = p.ax[0]; padState.y = -p.ax[1]; } return; }
    if (s.high) { if (down(B.B) || down(B.A)) w.setHigh(false); return; }
    padState.x = p.ax[0]; padState.y = -p.ax[1]; padState.run = p.b[B.B];
    const l = [...document.querySelectorAll<HTMLElement>('#walk .acts button:not([data-a=hit]), #walk .seek button, #walk .jobbar button')].filter(b => !b.closest('[hidden]')), name = (b: HTMLElement) => b.dataset.a!;
    if (!l.some(b => name(b) === this.act)) this.act = ''; const auto = w.first().find(a => l.some(b => name(b) === a)) ?? ''; let i = l.findIndex(b => name(b) === (this.act || auto));
    const up = down(B.UP) || down(B.R); if (l.length && (up || down(B.DOWN))) { i = i < 0 ? (up ? l.length - 1 : 0) : (i + (up ? -1 : 1) + l.length) % l.length; this.act = name(l[i]); } // Rを押すたびに、上のボタンへ移る
    for (const b of document.querySelectorAll('.padAct')) if (b !== l[i]) b.classList.remove('padAct'); l[i]?.classList.add('padAct'); const next = l.length > 1 || i < 0 ? l[i < 0 ? l.length - 1 : (i - 1 + l.length) % l.length] : undefined; for (const b of document.querySelectorAll('.padNext')) if (b !== next) b.classList.remove('padNext'); next?.classList.add('padNext');
    if (down(B.A) && l[i]) { this.act = ''; this.tap(l[i]); } if (down(B.X)) w.jump(); if (down(B.Y) || down(B.ZR)) w.attack(); if (down(B.L) || down(B.LS)) w.sneak(); if (down(B.ZL)) w.behind(); if (down(B.RS)) w.peek(); if (down(B.LEFT)) w.swap(-1); if (down(B.RIGHT)) w.swap(1); if (p.b[B.ZL] && p.ax[3]) { w.zoomBy(Math.exp(p.ax[3] * 0.03)); padState.ry = 0; }
  }
  /** ＋で開くメニュー */
  private menu(w: PadWalk) {
    const row = (k: string, t: string) => `<button class="btn wide" data-m="${k}">${t}</button>`, b = sheet('メニュー', `<div class="padmenu">${row('bag', '🎒 持ち物')}${row('make', '🔨 作る・建てる')}${row('town', '🏘 集落・仲間の作業')}${row('time', '⏱ 時間を進める・止める')}${row('map', '🗺 地図・今いる所')}${row('high', '🦅 上から見る')}${row('help', '🎮 プロコンの操作')}${row('leave', '🌏 地球へ')}</div>`), on = (k: string, f: () => void) => { $(`[data-m=${k}]`, b).onclick = f; };
    on('bag', () => w.openBag('have')); on('make', () => w.openBag('make')); on('town', () => w.openTown()); on('time', () => w.openTime()); on('map', () => w.info()); on('high', () => { hideSheet(); w.setHigh(true); toast('Bで地面に戻ります'); }); on('help', () => this.help()); on('leave', () => { hideSheet(); this.h.leave(); });
  }
  help() { sheet('プロコンの操作', `<dl class="data">${HELP.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl><p class="fine">画面では、十字キーか左スティックで選び、Aで決めて、Bでとじます。L・Rで上の見出し、ZL・ZRで分類を切り替えます。右スティックで上下に送れます。</p>`); }
  // ---------- 地球・冒険・図鑑 ----------
  private page(p: PadNow, dt: number, down: (i: number) => boolean) {
    const t = this.h.tab(), tabs: Tab[] = ['earth', 'adventure', 'atlas']; if (down(B.L) || down(B.R)) { this.aim(null); this.h.open(tabs[(tabs.indexOf(t) + (down(B.R) ? 1 : 2)) % 3]); return; }
    if (t === 'earth') {
      const [lx, ly, rx, ry] = p.ax, z = +p.b[B.ZR] - +p.b[B.ZL]; if (lx || ly || rx || ry || z) { this.aim(null); this.h.earth.padMove(lx, ly, rx, ry || -z, dt); }
      if (!this.focus && down(B.A)) return this.h.earth.padPick(); if (down(B.B)) this.aim(null); this.pick({ b: p.b, ax: [0, 0, 0, 0] }, dt, document.body, down, () => {}, false); return;
    }
    const found = document.querySelector<HTMLElement>('#found:not([hidden]) .one'), more = document.querySelector<HTMLElement>('#atDetail:not(.hidden)');
    this.pick(p, dt, t === 'atlas' ? more ?? found ?? document.body : document.body, down, () => { const back = (found ?? more)?.querySelector<HTMLElement>('[data-back]'); back?.click(); });
  }
  // ---------- 画面のボタンを選ぶ ----------
  private list(layer: HTMLElement) { return [...layer.querySelectorAll<HTMLElement>(PRESS)].filter(b => { if ((b as HTMLButtonElement).disabled || b.closest('[hidden],.hidden,[inert]')) return false; const r = b.getBoundingClientRect(); return r.width > 4 && r.height > 4 && getComputedStyle(b).visibility !== 'hidden'; }); }
  /** ほかの物に隠れていないか。画面の外へ送られているだけの物は、選べる */
  private open(b: HTMLElement) { const r = b.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2, box = this.scroller(b)?.getBoundingClientRect(); if (box && (y < box.top || y > box.bottom || x < box.left || x > box.right)) return true; const e = document.elementFromPoint(x, y); return !!e && (b.contains(e) || e.contains(b)); }
  private scroller(b: HTMLElement | null): HTMLElement | null { for (let e = b?.parentElement ?? null; e; e = e.parentElement) if ((e.scrollHeight > e.clientHeight + 2 || e.scrollWidth > e.clientWidth + 2) && /auto|scroll/.test(getComputedStyle(e).overflow)) return e; return null; }
  private pick(p: PadNow, dt: number, layer: HTMLElement, down: (i: number) => boolean, back: () => void, start = true) {
    if (this.layer !== layer) { this.layer = layer; this.aim(null); this.key = ''; this.at = null; }
    // 決めたあとに画面が描き直されたら、同じボタンか、同じ所のボタンを選び直す
    if (this.focus && (!this.focus.isConnected || !this.focus.getClientRects().length || (this.focus as HTMLButtonElement).disabled)) { this.focus.classList.remove('padFocus'); this.focus = null; this.lost = 0; }
    this.lost += dt; if (!this.focus && (start || this.key)) { const l = this.list(layer); let b = this.key ? l.find(x => keyOf(x) === this.key) : undefined; const o = this.at; if (!b && o && this.lost < 0.5) return; // 保存している間は、ボタンが一時的に押せなくなる。少し待ってから、近くのボタンに移る
      if (!b && o) b = l.map(x => { const r = x.getBoundingClientRect(); return { x, g: Math.hypot(r.left + r.width / 2 - o.left - o.width / 2, r.top + r.height / 2 - o.top - o.height / 2) }; }).sort((a, c) => a.g - c.g)[0]?.x; if (start) b ??= l.find(x => !!x.closest('.body') && !x.matches('[data-tab],[data-x]')) ?? l.find(x => !x.matches('[data-x]') && this.open(x)) ?? l[0]; if (b) this.aim(b); else this.key = ''; }
    const [x, y] = p.ax, way: Way | '' = p.b[B.UP] || y < -0.55 ? 'up' : p.b[B.DOWN] || y > 0.55 ? 'down' : p.b[B.LEFT] || x < -0.55 ? 'left' : p.b[B.RIGHT] || x > 0.55 ? 'right' : '';
    if (way && way !== this.way) { this.held = 0; this.go(layer, way); } else if (way && (this.held += dt) > 0.38) { this.held -= 0.11; this.go(layer, way); } this.way = way;
    if (p.ax[3]) { const s = this.scroller(this.focus) ?? $('.body', layer) ?? layer; s.scrollTop += p.ax[3] * 900 * dt; }
    if (down(B.A) && this.focus) { const f = this.focus; this.key = keyOf(f); this.at = f.getBoundingClientRect(); if (f instanceof HTMLInputElement && ['text', 'search'].includes(f.type)) typeKana(f); else if (f instanceof HTMLSelectElement) { f.selectedIndex = (f.selectedIndex + 1) % f.options.length; f.dispatchEvent(new Event('change', { bubbles: true })); } else f.click(); }
    else if (down(B.B)) { this.key = ''; this.at = null; back(); }
  }
  private go(layer: HTMLElement, way: Way) {
    const l = this.list(layer).filter(b => b !== this.focus), f = this.focus; if (!f) { const b = l.find(x => this.open(x)); if (b) this.aim(b); return; }
    const boxes = l.map(b => b.getBoundingClientRect()), to = toward(boxes, f.getBoundingClientRect(), way).map(i => l[i]).find(b => this.open(b)); if (to) this.aim(to); else if (way === 'up' || way === 'down') { const s = this.scroller(f); if (s) s.scrollTop += way === 'up' ? -140 : 140; }
  }
  private aim(b: HTMLElement | null) { if (this.focus === b) return; this.focus?.classList.remove('padFocus'); this.focus = b; if (b) { b.classList.add('padFocus'); b.scrollIntoView({ block: 'center', inline: 'nearest' }); this.key = keyOf(b); this.at = b.getBoundingClientRect(); } else { this.key = ''; this.at = null; } }
  /** 画面の中の小さな分類（建てる・道具・部品など）を切り替える */
  private turnChip(box: HTMLElement, d: number) { const l = [...box.querySelectorAll<HTMLElement>('.ways.small button[aria-pressed]')], i = l.findIndex(b => b.getAttribute('aria-pressed') === 'true'); if (l.length) { this.aim(null); l[(Math.max(0, i) + d + l.length) % l.length].click(); } }
  private turnTab(box: HTMLElement, d: number) { const l = [...box.querySelectorAll<HTMLElement>('[role=tab]')], i = l.findIndex(b => b.getAttribute('aria-selected') === 'true'); if (l.length) { this.aim(null); l[(Math.max(0, i) + d + l.length) % l.length].click(); } }
  /** 歩く画面のボタンは、指を置いたときに動く */
  private tap(b: HTMLElement) { b.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true })); }
}
const keyOf = (b: HTMLElement) => `${b.tagName}|${Object.entries(b.dataset).filter(([k]) => k !== 'sure').map(([k, v]) => `${k}=${v}`).join('&')}|${b.id}|${b.className.replace(/\s*(padFocus|sure)/g, '')}|${Object.keys(b.dataset).length ? '' : b.textContent}`;

const ROWS = ['あいうえお', 'かきくけこ', 'さしすせそ', 'たちつてと', 'なにぬねの', 'はひふへほ', 'まみむめも', 'や ゆ よ', 'らりるれろ', 'わをんー゛'], NEXT = ['かがか', 'きぎき', 'くぐく', 'けげけ', 'こごこ', 'さざさ', 'しじし', 'すずす', 'せぜせ', 'そぞそ', 'ただた', 'ちぢち', 'つづっつ', 'てでて', 'とどと', 'はばぱは', 'ひびぴひ', 'ふぶぷふ', 'へべぺへ', 'ほぼぽほ', 'やゃや', 'ゆゅゆ', 'よょよ', 'あぁあ', 'いぃい', 'うぅゔう', 'えぇえ', 'おぉお'];
/** 最後の字を、にごる字・小さい字へ順に変える */
export function changeLast(s: string): string { const c = s.at(-1); if (!c) return s; const kata = c >= 'ァ' && c <= 'ヶ', h = kata ? String.fromCharCode(c.charCodeAt(0) - 96) : c; for (const n of NEXT) { const i = n.indexOf(h); if (i >= 0 && i < n.length - 1) return s.slice(0, -1) + (kata ? String.fromCharCode(n.charCodeAt(i + 1) + 96) : n[i + 1]); } return s; }
/** 文字の入力。五十音のボタンから選ぶ */
function typeKana(f: HTMLInputElement) {
  document.getElementById('kana')?.remove(); const box = document.createElement('div'); box.id = 'kana'; let kata = false, v = f.value; const max = f.maxLength > 0 ? f.maxLength : 40; document.body.append(box);
  const draw = () => {
    box.innerHTML = `<section role="dialog" aria-label="文字を選ぶ"><p>${v.replace(/[&<>]/g, c => `&#${c.charCodeAt(0)};`) || '　'}</p><div class="keys">${[0, 1, 2, 3, 4].map(r => ROWS.map(q => { const c = q[r]; return c === ' ' ? '<i></i>' : `<button data-c="${c}">${c === '゛' ? '゛小' : kata && c !== 'ー' ? String.fromCharCode(c.charCodeAt(0) + 96) : c}</button>`; }).join('')).join('')}</div><div class="pair"><button data-k="kata">${kata ? 'ひらがな' : 'カタカナ'}</button><button data-k="del">1字消す</button><button data-k="all">全部消す</button><button data-k="ok" class="go">決める</button></div></section>`;
    box.querySelectorAll<HTMLElement>('[data-c]').forEach(b => b.onclick = () => { const c = b.dataset.c!; if (c === '゛') v = changeLast(v); else if (v.length < max) v += kata && c !== 'ー' ? String.fromCharCode(c.charCodeAt(0) + 96) : c; draw(); });
    box.querySelectorAll<HTMLElement>('[data-k]').forEach(b => b.onclick = () => { const k = b.dataset.k; if (k === 'ok') { f.value = v; f.dispatchEvent(new Event('input', { bubbles: true })); box.remove(); return; } if (k === 'kata') kata = !kata; else v = k === 'del' ? v.slice(0, -1) : ''; draw(); });
  };
  draw();
}
