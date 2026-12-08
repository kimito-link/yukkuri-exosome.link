// 広告・紹介（PR）の約束（2026-12-08 りんく決定。andshelf の「PR表記・並び順に影響しない」の考え方）。
// 文言が消えたり弱まったりしたら赤にする。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const about = fs.readFileSync(path.join(root, 'src/about/index.html'), 'utf8');

test('運営者情報に PR の約束が4つそろっている', () => {
  assert.match(about, /id="pr-rules"/);
  assert.match(about, /必ず「PR」と提供元/);
  assert.match(about, /ランキングの順位、記事の並び順に影響させません/);
  assert.match(about, /アプリの中では、クリニック名を出しません/);
  assert.match(about, /広告に使ったり、広告主に渡したりしません/);
});
