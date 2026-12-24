// 今までの冒険（play.html）のセーブを読む。ここからは書き換えない。
// 例外は restoreOldGame だけ：この端末にセーブが「無い」ときに限り、控えから戻す
import { ITEMS } from '@et/game/data';
export const OLD_KEY = 'earthTerrarium.g1.play.v1';
export const OLD_BASE = 'https://tetetepoke.github.io/earth-terrarium/';
type Read = Pick<Storage, 'getItem'>;
export interface OldGame { savedAt: number | null; village: string | null; discovered: Set<string> }

export function readRaw(s: Read | null = safeStorage()): string | null { try { return s?.getItem(OLD_KEY) ?? null; } catch { return null; } }
export function safeStorage(): Storage | null { try { return globalThis.localStorage ?? null; } catch { return null; } }

export function parseOldGame(raw: string | null): OldGame | null {
  if (!raw) return null;
  try {
    const s = JSON.parse(raw);
    if (!s || s.v !== 1) return null;
    const found = new Set<string>((Array.isArray(s.discovered) ? s.discovered : []).filter((x: unknown) => typeof x === 'string'));
    // 図鑑ができる前のセーブ：持ち物も見つけた物に数える（ゲーム本体の load と同じ）
    for (const it of Array.isArray(s.inv) ? s.inv : []) { const d = Array.isArray(it) ? ITEMS[it[0] as keyof typeof ITEMS] : undefined; if (d) found.add(d.atlasId); }
    const name = s.village?.name;
    return { savedAt: Number.isFinite(s.savedAt) ? s.savedAt : null, village: typeof name === 'string' && name.trim() ? name : null, discovered: found };
  } catch { return null; }
}
/** 今のセーブがあるときは何もしない（上書きしない） */
export function restoreOldGame(raw: string, s: Pick<Storage, 'getItem' | 'setItem'> | null = safeStorage()): boolean {
  if (!s || s.getItem(OLD_KEY) !== null || !parseOldGame(raw)) return false;
  s.setItem(OLD_KEY, raw); return true;
}
