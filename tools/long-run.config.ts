// 長期の自動運営の確かめ方：PEOPLE=10 DAYS=90 npx vitest run -c tools/long-run.config.ts（時間がかかるので、ふだんのテストには入れない）
import base from '../vite.config';
export default { ...base, root: new URL('..', import.meta.url).pathname, test: { include: ['tools/long-run.sim.ts'], testTimeout: 1e8 } };
