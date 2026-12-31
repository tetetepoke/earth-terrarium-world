// 歩く画面を閉じるときの片づけ。使い回す形・材質・絵には「捨てられたら知らせて」という登録が残り、それが前の画面の描画係をまるごとつかみ続ける。
// 歩いている間に登録された物を覚えておき、閉じるときに全部いったん捨てる。使い回す物は、次に使うときに、また送り直される
import * as THREE from 'three';
type Held = THREE.EventDispatcher<{ dispose: object }> & { dispose?(): void };
let list: WeakRef<Held>[] | null = null, most = 1500; const P = THREE.EventDispatcher.prototype as unknown as { addEventListener(t: string, f: unknown): void }, add = P.addEventListener;
P.addEventListener = function (this: Held, t: string, f: unknown) { add.call(this, t, f); if (t !== 'dispose' || !list) return; list.push(new WeakRef(this)); if (list.length > most) { const seen = new Set<Held>(); list = list.filter(r => { const o = r.deref(); return !!o && !seen.has(o) && !!(o as unknown as { _listeners?: { dispose?: unknown[] } })._listeners?.dispose?.length && !!seen.add(o); }); most = Math.max(1500, list.length * 2); } };
/** 覚え始める（歩く画面を開いたとき） */ export const tidyStart = () => { list = []; most = 1500; };
/** 覚えた物を全部捨てる。戻り値：捨てた数 */
export function tidyAll(): number { const l = list ?? []; list = null; let n = 0; for (const r of l) { const o = r.deref(); if (o?.dispose) { o.dispose(); n++; } } return n; }
