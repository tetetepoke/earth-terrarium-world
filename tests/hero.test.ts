import { describe, expect, it } from 'vitest';
import { once, retry } from '../src/adventure/hero';
describe('主人公の姿を読む', () => {
  it('失敗しても、間をあけて読み直す。何度もだめなら、失敗を返す', async () => {
    let n = 0; const waited: number[] = [], wait = async (ms: number) => { waited.push(ms); }; expect(await retry(async () => { if (++n < 3) throw new Error('通信'); return 'ok'; }, [1, 2, 3], wait)).toBe('ok'); expect(waited).toEqual([1, 2]);
    n = 0; await expect(retry(async () => { n++; throw new Error('通信'); }, [1, 2], wait)).rejects.toThrow('通信'); expect(n).toBe(3);
  });
  it('一度読めたら、もう読みに行かない。失敗したときは、次にまた読む', async () => { let n = 0; const f = once(async () => { if (++n === 1) throw new Error('通信'); return n; }); await expect(f()).rejects.toThrow(); expect([await f(), await f(), await f()]).toEqual([2, 2, 2]); expect(n).toBe(2); });
});
