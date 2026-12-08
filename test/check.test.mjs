// 1分チェック（src/js/check.js）。andshelf の「3つの入口・5問・次の1本」の考え方を取り入れたもの（2026-12-08）。
//   - 3つの入口は各5問
//   - 結果は「次の1つ」だけ。もう続けているものは勧めない
//   - 答えは保存・送信しない（YEStorage / fetch を使わない）
//   - 効果・効能のことばを書かない
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const C = require(path.join(root, 'src/js/check.js'));
const src = fs.readFileSync(path.join(root, 'src/js/check.js'), 'utf8');

test('入口は3つ、どれも5問。結果の習慣はぜんぶ定義済み', () => {
  assert.deepEqual(Object.keys(C.CHECK_KINDS), ['concern', 'next', 'rhythm']);
  for (const [k, def] of Object.entries(C.CHECK_KINDS)) {
    assert.equal(def.questions.length, 5, k);
    for (const q of def.questions) for (const o of q.options) {
      for (const h of Object.keys(o.s || {})) assert.ok(C.CHECK_HABITS[h], `${k}: ${h}`);
      if (o.done) assert.ok(C.CHECK_HABITS[o.done]);
    }
  }
  assert.deepEqual(Object.keys(C.CHECK_HABITS).sort(), [...C.CHECK_HABIT_ORDER].sort());
});

test('気になること: 「眠り」＋寝る前スマホ1時間以上 → 眠り', () => {
  const r = C.checkScore('concern', [0, 2, 0, 0, 0]);
  assert.equal(r.habit, 'sleep');
  assert.deepEqual(r.reasons, ['眠りのこと', '1時間以上']);
});

test('気になること: 何も当てはまらなければ同点で先頭（眠り）、理由は出さない', () => {
  const r = C.checkScore('concern', [0, 0, 0, 0, 0]);
  assert.equal(r.habit, 'sleep');
});

test('いまの習慣から: もう続けているものは勧めない', () => {
  // 夜・10分以上 → ふつうは眠りか運動。眠りと運動を続けているなら別のもの
  const r = C.checkScore('next', [[0, 3], 2, 2, 0, 0]);
  assert.ok(!['sleep', 'exercise'].includes(r.habit), r.habit);
  assert.equal(r.allDone, false);
});

test('いまの習慣から: 6つぜんぶ続けていたら「足さない」', () => {
  const r = C.checkScore('next', [[0, 1, 2, 3, 4, 5], 0, 0, 0, 0]);
  assert.equal(r.allDone, true);
  assert.equal(r.habit, null);
});

test('生活リズム: 座りっぱなし → 歩く', () => {
  assert.equal(C.checkScore('rhythm', [0, 0, 2, 0, 0]).habit, 'exercise');
});

test('答えは保存も送信もしない', () => {
  assert.doesNotMatch(src, /YEStorage|localStorage|indexedDB|fetch\(|sendBeacon|XMLHttpRequest/);
});

test('効果・効能や「診断」を言わない', () => {
  const words = Object.values(C.CHECK_HABITS).map(h => h.title + h.line).join('\n')
    + Object.values(C.CHECK_KINDS).map(k => k.title + k.desc + k.questions.map(q => q.q + q.options.map(o => o.t).join('')).join('')).join('');
  for (const ng of ['診断', '効果', '効く', '改善', '若返', '老化', '回復', '活性', 'デトックス', '免疫', '治る']) {
    assert.ok(!words.includes(ng), ng);
  }
});

test('ホームの上の方（あいさつのすぐ下）に、1分チェック・ケア棚・プレミアム・施術イメージの入口がある', () => {
  const today = fs.readFileSync(path.join(root, 'src/js/today.js'), 'utf8');
  for (const href of ['check/', 'shelf/', 'price/', 'beauty-sim/']) assert.match(today, new RegExp(`href: '${href}'`), href);
  // 「きょうの3つ」より前に出す（下に埋もれて見つからない、を防ぐ）
  const render = today.slice(today.indexOf('root.innerHTML'));
  assert.ok(render.indexOf('this.startHtml()') > -1 && render.indexOf('this.startHtml()') < render.indexOf('today-steps'));
});
