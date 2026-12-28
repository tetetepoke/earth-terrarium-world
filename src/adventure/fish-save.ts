// 釣りの記録の形と検査（保存の仕組みから使うので、ほかの物を読み込まない）
export type Water = 'river' | 'pond' | 'lake' | 'sea';
export const WATERS: Record<Water, string> = { river: '川', pond: '池', lake: '湖', sea: '海' };
/** 種類ごとの記録。n：釣った数、kg・cm・at・in：いちばん重い1匹 */
export interface Caught { n: number; kg: number; cm: number; at: number; in: Water }
/** taken：釣って減った数と、最後に釣った遊びの時刻 [分]（場所ごと） */
export interface FishLog { log: Record<string, Caught>; taken: Record<string, [number, number]> }
const num = (x: unknown) => Number.isFinite(x) && (x as number) >= 0, obj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x);
export const validFish = (v: unknown): v is FishLog => { const f = v as FishLog; return obj(v) && obj(f.log) && obj(f.taken) && Object.keys(f.log).length < 200 && Object.entries(f.log).every(([k, c]) => /^(CL-)?A\d+$/.test(k) && obj(c) && Number.isInteger(c.n) && [c.n, c.kg, c.cm, c.at].every(num) && Object.hasOwn(WATERS, c.in)) && Object.keys(f.taken).length <= 400 && Object.values(f.taken).every(t => Array.isArray(t) && t.length === 2 && t.every(num)); };
