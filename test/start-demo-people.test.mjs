// /start/ のタイムライン・ランキングの見本（りんく 2026-12-23「見本（デモ）の人」）。
// 架空の @ID を出さない・ゆっくり3人を使う・【デモ】と付ける・押すと kimito.link のページ・フォロワー数は作らない。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../src/js/start.js', import.meta.url), 'utf8');

test('架空の @ID（*_mihon・@you）を出さない', () => {
  assert.doesNotMatch(src, /_mihon/);
  assert.doesNotMatch(src, /'@you'/);
});

test('見本はゆっくり3人の本物の @ID で、【デモ】と付ける', () => {
  for (const id of ['yukkurilink', 'yukkurikonta', 'yukkuritanunee']) assert.match(src, new RegExp(id));
  assert.match(src, /歩数ランキング【デモ】/);
  assert.match(src, /眠れた日ランキング【デモ】/);
  assert.match(src, /'st-post__tag', '【デモ】'/);
  assert.doesNotMatch(src, /（見本）/);
});

test('ランキングの人は押すと kimito.link のページ・フォロワー数は「フォロワー未取得」', () => {
  assert.match(src, /'https:\/\/kimito\.link\/' \+ who\.id \+ '\/'/);
  assert.match(src, /'フォロワー未取得'/);
  assert.doesNotMatch(src, /x\.com\/(?!intent\/)/); // 投稿画面（intent）はシェア用なので別
});

test('タイムラインの見本の人も押すと kimito.link のページ・フォロワー未取得、ランキングは押せると分かる「›」', () => {
  assert.match(src, /'st-post__person'/);
  assert.match(src, /'https:\/\/kimito\.link\/' \+ o\.handle\.replace/);
  assert.match(src, /'st-rank__go', '›'/);
});
