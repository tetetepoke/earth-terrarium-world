// 公開に要る素材だけを、正本（vendor/earth-terrarium）と static/ から public/ へ写す。public/ は Git に入れない。
import { cpSync, existsSync, mkdirSync, rmSync } from 'node:fs';
const root = new URL('..', import.meta.url).pathname, from = `${root}vendor/earth-terrarium/public/`, to = `${root}public/`;
if (!existsSync(`${from}earth/earth-data.bin`)) { console.error('vendor/earth-terrarium がありません。git submodule update --init を実行してください'); process.exit(1); }
rmSync(to, { recursive: true, force: true }); mkdirSync(to);
cpSync(`${root}static`, to, { recursive: true });
cpSync(`${from}earth`, `${to}earth`, { recursive: true });
cpSync(`${root}data/earth`, `${to}earth`, { recursive: true });
cpSync(`${from}play/atlas`, `${to}play/atlas`, { recursive: true });
