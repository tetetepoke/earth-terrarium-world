// 遊びの時刻のもと。端末の時計を進めたり戻したりしても、同じ時間を2回数えない（戻った分は0と数え、前に進んだ所を追いこすまで待つ）
/** これより大きくずれていたら、端末の時計が合っていないとみなす [ms] */ export const SLACK = 2 * 60_000;
export class WorldClock {
  private val = 0; private lastTick = 0; private fix = 0; /** 端末の時計が、前に遊んだ時刻より前だった */ behind = false;
  constructor(private date: () => number = () => Date.now(), private tick: () => number = () => performance.now()) {}
  /** 保存してある、いちばん進んだ時刻から始める */
  start(high = 0) { const d = this.date() + this.fix; this.behind = d < high - SLACK; this.val = Math.max(this.val, high, d); this.lastTick = this.tick(); this.begun = true; }
  private begun = false;
  /** 今の時刻 [ms]。後戻りしない */
  now(): number {
    if (!this.begun) this.start(); const d = this.date() + this.fix, t = this.tick(), run = Math.max(0, t - this.lastTick); this.lastTick = t;
    // ふだんは端末の時計。前に進んだ時刻より戻っているときは、開いている時間だけ進める
    return this.val = d < this.val ? this.val + run : d;
  }
  /** 公開サイトの時計と比べ、端末の時計が大きくずれていれば直す */
  trust(server: number) { const d = this.date(); this.fix = Math.abs(server - d) > SLACK ? server - d : 0; }
}
export const clock = new WorldClock();
/** 公開サイトの時刻を聞く。つながらなければ、端末の時計のまま */
export async function askTime(url = `${import.meta.env?.BASE_URL ?? '/'}?t=${Math.random().toString(36).slice(2)}`): Promise<boolean> {
  try { const c = new AbortController(), k = setTimeout(() => c.abort(), 1500), a = Date.now(), r = await fetch(url, { method: 'HEAD', cache: 'no-store', signal: c.signal }); clearTimeout(k); const s = Date.parse(r.headers.get('date') ?? ''); if (!Number.isFinite(s) || Number(r.headers.get('age') ?? 0) > 60) return false; clock.trust(s + (Date.now() - a) / 2); return true; } catch { return false; }
}
