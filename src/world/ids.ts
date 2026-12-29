// 共通番号。正式な番号へそろえるのは「same」と確かめた物だけ。名前が同じだけの物は、同じ物として扱わない
import data from '../../data/ids.json';
interface Alias { to: string; match: 'same' | 'similar' | 'candidate'; basis: string }
const ALIASES = data.aliases as Record<string, Alias>, NAMES = new Map(data.issued.map(x => [x.id, x.name])), WAIT = new Set((data.issued as { id: string; status?: string }[]).filter(x => x.status === 'provisional').map(x => x.id));
/** 最新の立体図鑑の台帳と照らし合わせるまでの、暫定の番号か。照らし合わせが済んだら、data/ids.json の status を消す（番号は変えない） */
export const provisional = (id: string) => WAIT.has(id);
export const canonical = (id: string) => ALIASES[id]?.match === 'same' ? ALIASES[id].to : id;
export const issuedName = (id: string) => NAMES.get(id) ?? null;
export const isId = (id: unknown): id is string => typeof id === 'string' && /^[A-Z0-9][A-Z0-9_-]{2,31}$/i.test(id);
