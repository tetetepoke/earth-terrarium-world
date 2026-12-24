// 手動の控え：新しい地球の記録と、今までの冒険のセーブの写しを1つのファイルにする
import { WORLD_ID, validBag, validDiscovery, validPlace, validTaken, type Bag, type Discovery, type Place, type Taken } from './store';
import { parseOldGame } from './old-game';
export const MAX_BACKUP = 20_000_000;
export interface Backup { kind: 'etw/backup'; version: 1; createdAt: string; world: string; places: Place[]; discoveries: Discovery[]; oldGame: string | null; bag: Bag | null; taken: Taken[] }

export function makeBackup(places: Place[], discoveries: Discovery[], oldGame: string | null, now = new Date(), bag: Bag | null = null, taken: Taken[] = []): Backup { return { kind: 'etw/backup', version: 1, createdAt: now.toISOString(), world: WORLD_ID, places, discoveries, oldGame, bag, taken }; }
export function backupName(now = new Date()) { const z = (n: number) => String(n).padStart(2, '0'); return `earth-terrarium-world-${now.getFullYear()}${z(now.getMonth() + 1)}${z(now.getDate())}-${z(now.getHours())}${z(now.getMinutes())}.json`; }
/** 形が違えば、理由を言葉で投げる。一部だけ壊れた控えも、黙って読み飛ばさない */
export function parseBackup(text: string): Backup {
  let j: Backup; try { j = JSON.parse(text); } catch { throw new Error('控えのファイルではないようです'); }
  if (j?.kind !== 'etw/backup') throw new Error('控えのファイルではないようです');
  if (j.version !== 1) throw new Error('新しい版の控えです。ページを開き直してから試してください');
  if (j.world !== WORLD_ID) throw new Error('別の地球の控えです');
  j.discoveries ??= []; // 発見の記録ができる前の控え
  j.bag ??= null; j.taken ??= []; // 持ち物ができる前の控え
  if (!Array.isArray(j.places) || !j.places.every(validPlace) || !Array.isArray(j.discoveries) || !j.discoveries.every(validDiscovery) || (j.bag !== null && !validBag(j.bag)) || !Array.isArray(j.taken) || !j.taken.every(validTaken)) throw new Error('控えの中身がこわれています');
  if (j.oldGame !== null && (typeof j.oldGame !== 'string' || !parseOldGame(j.oldGame))) throw new Error('控えの中の、今までの冒険の記録がこわれています');
  return j;
}
