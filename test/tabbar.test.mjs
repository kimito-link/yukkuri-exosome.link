// 下のタブバー: 日本語の名前・線画アイコン・今いるタブの見せ方・バッジの決まり（会議: _docs/MEETING-tabbar-2026-12-09.md）
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const app = fs.readFileSync(path.join(root, 'src/js/app.js'), 'utf8');
const css = fs.readFileSync(path.join(root, 'src/css/app.css'), 'utf8');
const EMOJI = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;

const tabsBlock = app.slice(app.indexOf('const tabs = [', app.indexOf('// ボトムタブ')), app.indexOf('];', app.indexOf('const tabs = [', app.indexOf('// ボトムタブ'))));
const iconsBlock = app.slice(app.indexOf('const TAB_ICONS = {'), app.indexOf('};', app.indexOf('const TAB_ICONS = {')));

test('タブは5つ、日本語の名前、順番と行き先は変えない', () => {
  const labels = [...tabsBlock.matchAll(/label: '([^']+)'/g)].map((m) => m[1]);
  assert.deepEqual(labels, ['ホーム', 'ケア', 'メモ', 'そだてる', 'わたし']);
  const hrefs = [...tabsBlock.matchAll(/href: `\$\{base\}([^`]*)`/g)].map((m) => m[1]);
  assert.deepEqual(hrefs, ['', 'selfcare/', 'boost/', 'garden/', 'me/']);
  for (const l of labels) assert.ok(!/[A-Za-z]/.test(l), l);
});

test('タブのアイコンは線画SVGで、絵文字と薬のカプセルを使わない', () => {
  assert.ok(!EMOJI.test(tabsBlock), '絵文字を入れない');
  for (const k of ['home', 'care', 'memo', 'grow', 'me']) assert.match(iconsBlock, new RegExp(`${k}:\\s+'<svg`));
  assert.ok(!EMOJI.test(iconsBlock));
  assert.match(tabsBlock, /key: 'boost',\s+icon: TAB_ICONS\.memo/);
});

test('タブの名前に、料金・課金・LINE・購入・効果を言う言葉を入れない（アプリ表示でも同じタブ）', () => {
  for (const ng of ['LINE', '円', '課金', '購入', 'プレミアム', '無料', '効', 'サプリ', '点滴', 'ブースト']) assert.ok(!tabsBlock.includes(ng), ng);
});

test('今いるタブは色だけでなく、線の太さとラベル下の線、aria-current で示す', () => {
  assert.match(app, /aria-current="page"/);
  assert.match(css, /\.app-tab--active \.app-tab__icon svg \{\s*stroke-width: 2\.4;/);
  assert.match(css, /\.app-tab--active \.app-tab__label::after \{/);
});

test('バッジ: ログインした人が、ホーム以外にいて、きょうの3つにまだがあるときだけ出す', () => {
  assert.match(app, /const showBadge = undoneCount > 0 && activeTab !== 'today' && !yeIsGuest\(\);/);
  assert.match(app, /t\.key === 'today' && showBadge/);
  assert.match(app, /きょうの3つのうち、まだ \$\{undoneCount\} こ/);
});

test('バッジは赤をやめて画面の色にする', () => {
  const block = css.slice(css.indexOf('.app-tab__badge {'));
  const body = block.slice(0, block.indexOf('}'));
  assert.ok(!/#f44336/i.test(body));
  assert.match(body, /linear-gradient/);
});

test('タブバーはセーフエリアを足した高さで、本文の下の余白も同じ分を取る（中身を隠さない）', () => {
  assert.match(css, /\.app-tabs \{[^}]*height: calc\(var\(--app-tab-h\) \+ var\(--app-safe-bottom\)\)/s);
  assert.match(css, /padding-bottom: calc\(var\(--app-tab-h\) \+ var\(--app-safe-bottom\)\)/);
  assert.match(css, /--app-safe-bottom: env\(safe-area-inset-bottom, 0px\)/);
});
