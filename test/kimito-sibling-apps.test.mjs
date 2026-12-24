// 「kimito.link のほかのアプリ」（本家 shared/kimito-hub/kimito-sibling-apps.js の写し）の配線と決め方の見張り。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const mod = require('../src/js/kimito-sibling-apps.js');
const read = (p) => readFileSync(join(ROOT, p), 'utf8');

test('自分（exosome）は並べず、iOS アプリの中では App Store だけを開く', () => {
  const items = mod.resolveKimitoSiblingApps('exosome', 'ios');
  assert.deepEqual(items.map((i) => i.key), ['kimito', 'surechigai', 'doin', 'voice']);
  for (const i of items) {
    assert.match(i.href, /^https:\/\/apps\.apple\.com\//);
    assert.deepEqual(i.stores.map((s) => s.store), ['ios']);
  }
});

test('ホームとわたしの画面に置き、組んだあとに描く。ログインしていなくても出す', () => {
  for (const [js, html] of [['src/js/today.js', 'src/index.html'], ['src/js/me.js', 'src/me/index.html']]) {
    const src = read(js);
    assert.match(src, /<div[^>]*data-kimito-sibling-apps data-kimito-self="exosome"[^>]*><\/div>/);
    assert.doesNotMatch(src, /member-only[^>]*data-kimito-sibling-apps/);
    assert.match(src, /window\.KimitoSiblingApps\.render\(\)/);
    assert.match(read(html), /<script defer src="(\.\.\/)?js\/kimito-sibling-apps\.js"><\/script>/);
  }
});
