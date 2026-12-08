// メモ（旧 Boost、/boost/）の絵文字を線画にする／効果を連想させる英語の札を外す。
// アプリ表示ではストアの案内（App Store / Google Play）を出さない。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const EMOJI = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B50}]/u;

test('メモの画面（/boost/）と boost.js に絵文字を置かない', () => {
  for (const f of ['src/boost/index.html', 'src/js/boost.js']) {
    const s = read(f).replace(/\/\*[\s\S]*?\*\//g, '');
    const hits = s.split('\n').filter((l) => EMOJI.test(l));
    assert.deepEqual(hits, [], f);
  }
});

test('メモの項目・分類・トーストは、分類ごとの線画SVGを出す', () => {
  const js = read('src/js/boost.js');
  const html = read('src/boost/index.html');
  assert.match(js, /const BOOST_CAT_ICONS = \{/);
  for (const k of ['iv', 'supplement', 'nmn']) assert.match(js, new RegExp(`${k}:\\s*'<svg`));
  assert.match(js, /function boostCatIcon\(item\)/);
  assert.match(html, /boost-item__emoji">\$\{boostCatIcon\(item\)\}/);
  assert.match(html, /boost-today__chip-emoji">\$\{boostCatIcon\(item\)\}/);
  assert.match(js, /boost-toast-big__emoji">\$\{boostCatIcon\(item\)\}/);
  const B = createRequire(import.meta.url)(path.join(root, 'src/js/boost.js'));
  assert.equal(typeof B.boostCatIcon, 'function');
  assert.match(B.boostCatIcon({ category: 'iv' }), /^<svg/);
  assert.match(B.boostCatIcon({ category: 'nmn' }), /^<svg/);
  assert.match(B.boostCatIcon(null), /^<svg/);
});

test('メモの項目に、効果を連想させる英語の札（IMMUNE・ANTI-OX・ENERGY など）を出さない', () => {
  const js = read('src/js/boost.js');
  const html = read('src/boost/index.html');
  assert.ok(!/tag: '/.test(js));
  assert.ok(!html.includes('boost-item__tag'));
  for (const ng of ['IMMUNE', 'ANTI-OX', 'ENERGY', 'NAD+ BOOST', 'BRAIN']) {
    assert.ok(!js.includes(ng) && !html.includes(ng), ng);
  }
});

test('メモの画面の見出しは「点滴・サプリの記録」「今日の記録」。ブースト・Daily Boost を画面に出さない', () => {
  const html = read('src/boost/index.html');
  assert.match(html, /点滴・サプリの記録/);
  assert.ok(!html.includes('今日のブースト'));
  assert.ok(!html.includes('本日のブースト'));
  assert.ok(!html.includes('Daily Boost'));
  assert.ok(!html.includes('Treatments &amp; Supplements'));
});

test('メモの注意書き（自由診療・効能の証明ではない・実測値ではない）は残す', () => {
  const html = read('src/boost/index.html');
  assert.match(html, /この記録はあなた個人のメモであり、医療記録や効能の証明ではありません。/);
  assert.match(html, /実測値ではありません。/);
});

test('ホームの「アプリでもっとゆっくり」は、アプリ表示（yeIsAppShell）では出さない', () => {
  const js = read('src/js/today.js');
  const fn = js.slice(js.indexOf('downloadHtml() {'), js.indexOf('const APPLE', js.indexOf('downloadHtml() {')));
  assert.match(fn, /if \(yeIsAppShell\(\)\) return '';/);
});

test('LP のストアバッジも、ye_shell・standalone・android-app:// を含めてアプリ表示なら出さない', () => {
  const lp = read('src/lp/index.html');
  const i = lp.indexOf('var isNative = (function ()');
  assert.ok(i > -1);
  const fn = lp.slice(i, i + 1200);
  for (const k of ['Capacitor.isNativePlatform', "'ye_shell'", 'display-mode: standalone', 'android-app://']) assert.ok(fn.includes(k), k);
  assert.match(lp, /el\.innerHTML = isNative\s*\?\s*''/);
});
