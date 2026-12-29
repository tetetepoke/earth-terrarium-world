// 掘った所の水の記録の確かめ（最初の画面でも読むので、地形は読み込まない）
import { CHUNK } from './edit';
export const validWet = (w: unknown): w is number[] => Array.isArray(w) && w.length % 2 === 0 && w.length <= CHUNK * CHUNK * 2 && w.every((x, k) => Number.isInteger(x) && x >= 0 && x < (k % 2 ? 30000 : CHUNK * CHUNK));
