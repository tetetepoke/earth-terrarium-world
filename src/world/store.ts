// 新しい地球での遊びの記録。iPhone の中（IndexedDB の etWorld）だけに保存する。今のゲームのセーブとは別
import { validGeo, type GeoPos } from './geo';

export const WORLD_ID = 'TERRARIUM-1@1';
export interface Place { id: string; rev: number; updatedAt: number; ownerId: string; world: string; pos: GeoPos; name: string; kind: 'home' | 'pin' }

const DB = 'etWorld', STORE = 'places', MAX_NAME = 16;
export const cleanName = (s: string, fallback: string) => [...s.replace(/[\u0000-\u001f]/g, '').trim()].slice(0, MAX_NAME).join('') || fallback;
const uid = () => globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
export const validPlace = (p: unknown): p is Place => { const v = p as Place; return !!v && typeof v.id === 'string' && v.id.length > 0 && v.id.length <= 80 && Number.isInteger(v.rev) && Number.isFinite(v.updatedAt) && typeof v.ownerId === 'string' && v.world === WORLD_ID && validGeo(v.pos) && typeof v.name === 'string' && (v.kind === 'home' || v.kind === 'pin'); };

export class WorldStore {
  places: Place[] = [];
  /** 端末に保存できているか（プライベートブラウズなどでは false。閉じると消える） */
  saved = false;
  onChange: () => void = () => {};
  private db: IDBDatabase | null = null;

  async open() {
    try {
      this.db = await new Promise<IDBDatabase>((ok, ng) => {
        const r = indexedDB.open(DB, 1);
        r.onupgradeneeded = () => { r.result.createObjectStore(STORE, { keyPath: 'id' }); };
        r.onsuccess = () => ok(r.result); r.onerror = () => ng(r.error); r.onblocked = () => ng(new Error('blocked'));
      });
      this.db.onversionchange = () => { this.db?.close(); this.db = null; this.saved = false; };
      const all = await new Promise<unknown[]>((ok, ng) => { const r = this.db!.transaction(STORE).objectStore(STORE).getAll(); r.onsuccess = () => ok(r.result); r.onerror = () => ng(r.error); });
      this.places = all.filter(validPlace).sort((a, b) => a.updatedAt - b.updatedAt);
      this.saved = true;
    } catch (e) { console.warn('端末に保存できません', e); this.db = null; this.saved = false; }
    this.onChange();
  }
  get home() { return this.places.find(p => p.kind === 'home') ?? null; }

  /** 1回の書き込みにまとめる。書けたときだけ画面の一覧も変える */
  private async commit(next: Place[], put: Place[], del: string[] = []) {
    if (this.db) await new Promise<void>((ok, ng) => {
      const t = this.db!.transaction(STORE, 'readwrite'), s = t.objectStore(STORE);
      put.forEach(p => s.put(p)); del.forEach(id => s.delete(id));
      t.oncomplete = () => ok(); t.onerror = t.onabort = () => ng(t.error ?? new Error('保存できませんでした'));
    });
    this.places = next; this.onChange();
  }
  async add(pos: GeoPos, name: string): Promise<Place> {
    const p: Place = { id: uid(), rev: 1, updatedAt: Date.now(), ownerId: 'local', world: WORLD_ID, pos, name: cleanName(name, '印'), kind: this.home ? 'pin' : 'home' };
    await this.commit([...this.places, p], [p]); return p;
  }
  async rename(id: string, name: string) {
    const o = this.places.find(p => p.id === id); if (!o) return;
    const p = { ...o, name: cleanName(name, o.name), rev: o.rev + 1, updatedAt: Date.now() };
    await this.commit(this.places.map(x => x.id === id ? p : x), [p]);
  }
  /** 帰る場所は1つだけ */
  async setHome(id: string) {
    if (!this.places.some(p => p.id === id)) return;
    const put: Place[] = [], next = this.places.map(p => { const kind = p.id === id ? 'home' as const : 'pin' as const; if (kind === p.kind) return p; const q = { ...p, kind, rev: p.rev + 1, updatedAt: Date.now() }; put.push(q); return q; });
    await this.commit(next, put);
  }
  async remove(id: string) { await this.commit(this.places.filter(p => p.id !== id), [], [id]); }
  /** 控えから戻す：無い物は足し、同じ物は新しい方を残す。今ある記録は消さない */
  async merge(list: Place[]) {
    const m = new Map(this.places.map(p => [p.id, p])), put: Place[] = [];
    let home = !!this.home;
    for (const p of list) {
      const o = m.get(p.id); if (o && o.rev >= p.rev) continue;
      const q = { ...p, name: cleanName(p.name, '印'), kind: p.kind === 'home' && (!home || o?.kind === 'home') ? 'home' as const : 'pin' as const };
      if (q.kind === 'home') home = true;
      m.set(q.id, q); put.push(q);
    }
    if (put.length) await this.commit([...m.values()], put);
    return put.length;
  }
}
