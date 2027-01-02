// 村が知っている鉱脈の記録の形と確かめ（最初の画面でも読むので、地形や3Dは読み込まない）
export interface Lead { /** 鉱脈の番号（world/ores.ts の Body） */ id: string; /** いちばん多く取れる物と、ほかに取れる物 */ item: string; more?: string[]; lat: number; lon: number; /** 見つけた時刻と人 */ at: number; who: string; /** 掘りつくした */ out?: true }
export const MAX_LEADS = 120;
const word = (s: unknown) => typeof s === 'string' && /^[a-z][a-z0-9_]{0,40}$/.test(s);
export const validLead = (p: unknown): p is Lead => { const l = p as Lead; return !!l && typeof l.id === 'string' && /^[A-Za-z0-9_]{1,40}$/.test(l.id) && word(l.item) && (l.more === undefined || (Array.isArray(l.more) && l.more.length <= 4 && l.more.every(word))) && Number.isFinite(l.lat) && Math.abs(l.lat) <= 90 && Number.isFinite(l.lon) && Math.abs(l.lon) <= 180 && Number.isFinite(l.at) && typeof l.who === 'string' && [...l.who].length <= 24 && !/[<>&"'`\u0000-\u001f]/.test(l.who) && (l.out === undefined || l.out === true); };
