// 交易の記録の形と確かめ（最初の画面でも読むので、地形や3Dは読み込まない）
/** 隊商の行き先と、わたす物（まだ持ち出していない数） */
export interface Deal { id: string; name: string; lat: number; lon: number; give: Record<string, number> }
/** 取り引きをした集落。stock：今ある品物、at：そこまで進めた時刻 [ms]、trust：信頼 0〜100、times：取り引きの回数 */
export interface Partner { id: string; at: number; stock: Record<string, number>; trust: number; times: number }
export const MAX_PARTNERS = 60;
const n = (...l: unknown[]) => l.every(x => Number.isFinite(x)), word = (s: unknown, k: number) => typeof s === 'string' && s.length > 0 && s.length <= k && !/[<>&"'`\u0000-\u001f]/.test(s), amounts = (o: unknown) => !!o && typeof o === 'object' && !Array.isArray(o) && Object.keys(o).length <= 60 && Object.entries(o).every(([k, v]) => /^[a-z][a-z0-9_]{0,40}$/.test(k) && Number.isFinite(v) && (v as number) >= 0);
export const validDeal = (p: unknown): p is Deal => { const d = p as Deal; return !!d && word(d.id, 16) && word(d.name, 16) && n(d.lat, d.lon) && Math.abs(d.lat) <= 90 && Math.abs(d.lon) <= 180 && amounts(d.give); };
export const validPartner = (p: unknown): p is Partner => { const d = p as Partner; return !!d && word(d.id, 16) && n(d.at, d.trust, d.times) && d.trust >= 0 && d.trust <= 100 && d.times >= 0 && amounts(d.stock); };
