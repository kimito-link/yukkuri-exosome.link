// わたしのケア棚（src/js/shelf.js）。andshelf の「棚／気になる（自分だけ）／ベスト1つ」の考え方（2026-12-08）。
//   - 「いちばん」は1つだけ、「続けてる」だけが選べる
//   - 自分で書いたものも置ける。長すぎは切る
//   - 外に見せてよいのは決まった6つの「続けてる」だけ
//   - 同期（sync.js）に乗せない
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const S = require(path.join(root, 'src/js/shelf.js'));
const D = new Date(2026, 11, 8);

test('壊れた値でも空の棚になる', () => {
  for (const v of [null, 1, 'x', {}, { items: 'x' }]) assert.deepEqual(S.shelfNormalize(v), { items: [], best: null });
});

test('決まった習慣を置く。気になる→続けてるにすると月が入る', () => {
  let s = S.shelfAddPreset(S.shelfEmpty(), 'sleep', 'curious', D);
  assert.equal(s.items[0].status, 'curious');
  assert.equal(s.items[0].since, '');
  s = S.shelfAddPreset(s, 'sleep', 'doing', D);
  assert.equal(s.items.length, 1);
  assert.equal(s.items[0].status, 'doing');
  assert.equal(s.items[0].since, '2026-12');
});

test('いちばんは1つだけ。気になるは選べない。外すと消える', () => {
  let s = S.shelfAddPreset(S.shelfEmpty(), 'water', 'doing', D);
  s = S.shelfAddPreset(s, 'food', 'doing', D);
  s = S.shelfAddPreset(s, 'skincare', 'curious', D);
  s = S.shelfToggleBest(s, 'water');
  assert.equal(s.best, 'water');
  s = S.shelfToggleBest(s, 'food');
  assert.equal(s.best, 'food');
  s = S.shelfToggleBest(s, 'skincare');
  assert.equal(s.best, 'food');
  s = S.shelfRemove(s, 'food');
  assert.equal(s.best, null);
});

test('自分で書いたもの: 空は置かない・長すぎは切る・同じ名前は1つ', () => {
  let s = S.shelfAddCustom(S.shelfEmpty(), '   ', 'doing', D);
  assert.equal(s.items.length, 0);
  s = S.shelfAddCustom(s, 'あ'.repeat(40), 'doing', D);
  assert.equal(s.items[0].label.length, S.SHELF_LABEL_MAX);
  s = S.shelfAddCustom(s, 'あ'.repeat(40), 'doing', new Date(D.getTime() + 1));
  assert.equal(s.items.length, 1);
});

test('外に見せてよいのは決まった6つの「続けてる」だけ', () => {
  let s = S.shelfAddPreset(S.shelfEmpty(), 'water', 'doing', D);
  s = S.shelfAddPreset(s, 'sleep', 'curious', D);
  s = S.shelfAddCustom(s, '○○サプリ', 'doing', D);
  s = S.shelfToggleBest(s, s.items[2].id);
  assert.deepEqual(S.shelfPublicHabits(s), { habits: ['water'], best: null });
});

test('棚は同期に乗せない（sync.js の SYNC_PREFIXES に無い）', () => {
  const sync = fs.readFileSync(path.join(root, 'src/js/sync.js'), 'utf8');
  const m = sync.match(/SYNC_PREFIXES = \[([^\]]*)\]/);
  assert.ok(m);
  assert.doesNotMatch(m[1], /shelf|care_shelf/);
});

test('マイページと1分チェックの結果から棚へ行ける', () => {
  assert.match(fs.readFileSync(path.join(root, 'src/js/me.js'), 'utf8'), /href="\.\.\/shelf\/"/);
  assert.match(fs.readFileSync(path.join(root, 'src/js/check.js'), 'utf8'), /ShelfScreen\.addFromOutside\(r\.habit, 'curious'\)/);
});

test('ランキングで見せるのは初期 OFF。送るのは shelfPublicHabits の分だけ、OFF では空を送る', () => {
  const src = fs.readFileSync(path.join(root, 'src/js/shelf.js'), 'utf8');
  assert.match(src, /YEStorage\.get\(SHELF_SHARE_KEY, false\) === true/);
  assert.match(src, /turnOn \? shelfPublicHabits\(this\.load\(\)\) : \{ habits: \[\], best: null \}/);
  // 送る経路は YESync.pushShelf の1本だけ
  assert.equal((src.match(/YESync\.pushShelf\(/g) || []).length, 1);
  const sync = fs.readFileSync(path.join(root, 'src/js/sync.js'), 'utf8');
  assert.match(sync, /\{ shelf: \{ habits: shelf\.habits \|\| \[\], best: shelf\.best \|\| null \} \}/);
});

test('未ログインで「仲間に見せる」を押しても電波のせいにせず、ログインへ案内する（2026-12-22 実損）', () => {
  const out = S.shelfShareFailMsg('signed-out', true);
  assert.match(out, /ログイン/);
  assert.doesNotMatch(out, /電波/);
  // ほかの失敗も電波とは限らないので「電波」と言い切らない
  for (const turnOn of [true, false]) assert.doesNotMatch(S.shelfShareFailMsg('failed', turnOn), /電波/);
  const src = fs.readFileSync(path.join(root, 'src/js/shelf.js'), 'utf8');
  // 送る前にログインを確かめる
  assert.match(src, /if \(!this\.signedIn\(\)\)/);
  const sync = fs.readFileSync(path.join(root, 'src/js/sync.js'), 'utf8');
  assert.match(sync, /reason: 'signed-out'/);
});
