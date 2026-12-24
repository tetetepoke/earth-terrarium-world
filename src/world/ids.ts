// 共通番号。正式な番号へそろえるのは「same」と確かめた物だけ。名前が同じだけの物は、同じ物として扱わない
import data from '../../data/ids.json';
interface Alias { to: string; match: 'same' | 'similar' | 'candidate'; basis: string }
const ALIASES = data.aliases as Record<string, Alias>, NAMES = new Map(data.issued.map(x => [x.id, x.name]));
export const canonical = (id: string) => ALIASES[id]?.match === 'same' ? ALIASES[id].to : id;
export const issuedName = (id: string) => NAMES.get(id) ?? null;
export const isId = (id: unknown): id is string => typeof id === 'string' && /^[A-Z0-9][A-Z0-9_-]{2,31}$/i.test(id);
