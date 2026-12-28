// 主人公の姿を読む。一度読めたら使い回すので、ほかの土地へ移るときは通信しない。失敗しても、間をあけて読み直す
const WAITS = [400, 1200, 3000];
const later = (ms: number) => new Promise<void>(r => setTimeout(r, ms));
/** get を、成功するまで何度か試す */
export async function retry<T>(get: () => Promise<T>, waits: number[] = WAITS, wait = later): Promise<T> { for (let i = 0; ; i++) try { return await get(); } catch (e) { if (i >= waits.length) throw e; console.warn('読み直します', e); await wait(waits[i]); } }
/** 読めた物を覚えておく。失敗は覚えない */
export function once<T>(get: () => Promise<T>): () => Promise<T> { let had: Promise<T> | null = null; return () => had ??= get().catch(e => { had = null; throw e; }); }
