// 更新案内の一言（scripts/release-note-line.mjs）。別AIレビュー（2026-12-27 codex・grok）の指摘の形を固定する。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { releaseNoteLine } from '../scripts/release-note-line.mjs';

test('括弧の補足を外して最初の文にする', () => {
  assert.equal(releaseNoteLine('白い画面を直しました（iPhone）。ほかも直しました'), '白い画面を直しました。');
});
test('補足の中の「。」で閉じ括弧が落ちない', () => {
  assert.equal(releaseNoteLine('不具合を直しました（詳細は次のとおり。iPhone のみ）。'), '不具合を直しました。');
});
test('入れ子の括弧も外側まで外す', () => {
  assert.equal(releaseNoteLine('直しました（対象（iPhone）のみ）'), '直しました。');
});
test('全角と半角が混ざった対も外す', () => {
  assert.equal(releaseNoteLine('直しました（iPhone)'), '直しました。');
});
test('外すと空なら null（「。」だけを書かない）', () => {
  assert.equal(releaseNoteLine('（白い画面を直しました）。'), null);
});
test('60字で切ったとき末尾の開き括弧と空白を残さない', () => {
  const body = 'あ'.repeat(58);
  assert.equal(releaseNoteLine(body + ' （未完の補足'), body + '。');
});
