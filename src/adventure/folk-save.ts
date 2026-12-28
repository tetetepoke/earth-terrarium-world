// 人の記録の形と確かめ（最初の画面でも読むので、地形や3Dは読み込まない）
import type { Person } from '@et/game/people';
export const MAX_SAVED = 40;
/** 保存する形。位置は緯度・経度 */
/** arm：渡した武器と、その傷み */
export type Fellow = Person & { arm?: string; armWear?: number };
export interface SavedFolk { key: string; lat: number; lon: number; homeLat: number; homeLon: number; p: Fellow }
const num = (...l: unknown[]) => l.every(x => Number.isFinite(x));
export function validFolk(o: unknown): o is SavedFolk {
  const f = o as SavedFolk, p = f?.p; return !!f && !!p && typeof f.key === 'string' && f.key.length <= 40 && num(f.lat, f.lon, f.homeLat, f.homeLon) && Math.abs(f.lat) <= 90 && Math.abs(f.homeLat) <= 90 && typeof p.name === 'string' && p.name.length <= 12 && ['f', 'm'].includes(p.sex) && num(p.id, p.age, p.mood, p.kcal, p.energy, p.social, p.trust, p.lastTalkDay, p.giftsDay, p.giftsToday)
    && ['wild', 'follow', 'wait', 'resident'].includes(p.role) && (p.job == null || ['gather', 'farm', 'hunt', 'cook', 'build', 'herd'].includes(p.job)) && (p.skill === undefined || (!!p.skill && Object.values(p.skill).every(n => num(n) && n! >= 0 && n! <= 1))) && (p.arm === undefined || (typeof p.arm === 'string' && p.arm.length <= 24)) && (p.armWear === undefined || (num(p.armWear) && p.armWear >= 0)) && !!p.look && [p.look.skin, p.look.hair, p.look.cloth].every(x => Number.isInteger(x) && x >= 0) && !!p.traits && num(p.traits.kind, p.traits.brave, p.traits.curious, p.traits.diligent, p.traits.social) && Array.isArray(p.bag) && p.bag.length <= 60 && p.bag.every(b => Array.isArray(b) && typeof b[0] === 'string' && num(b[1]) && b[1] > 0) && Array.isArray(p.memories) && p.memories.length <= 24 && p.memories.every(m => !!m && typeof m.note === 'string' && m.note.length < 80 && num(m.day, m.trust) && typeof m.kind === 'string');
}
