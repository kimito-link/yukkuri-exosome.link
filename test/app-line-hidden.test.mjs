// アプリ表示（iOS / Android / ホーム画面のウェブアプリ）では、LINE の導線・言葉を出さない。
// ブラウザでは今までどおり出す。画面での確認は PR の「実地」に書いてある。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

test('ホーム: 「たぬ姉に聞く（LINEでおしゃべり）」のタイルは、アプリ表示では寄り道に入れない', () => {
  const s = read('src/js/today.js');
  assert.match(s, /\]\.filter\(\(t\) => !\(t\.href === 'line\/' && yeIsAppShell\(\)\)\);/);
});

test('ホーム: LINE公式アカウントのブロックは、アプリ表示では描かない（ブラウザでは描く）', () => {
  const s = read('src/js/today.js');
  const render = s.slice(s.indexOf('root.innerHTML'));
  assert.match(render, /\$\{yeIsAppShell\(\) \? '' : `<!-- LINE公式アカウント導線 -->/);
  assert.match(render, /line-connect/);
});

test('1分チェックの結果: 「たぬ姉にLINEで聞いてみる」は、アプリ表示では出さない', () => {
  const s = read('src/js/check.js');
  assert.match(s, /typeof yeIsAppShell === 'function' && yeIsAppShell\(\) \? '' : '<a class="check-result__line" href="\.\.\/line\/">/);
});

test('紹介ページ /guide/: LINE のボタンと「3. LINEで気軽に質問」は、ブラウザのときだけ出す', () => {
  const s = read('src/guide/index.html');
  const btns = s.match(/<a class="present-btn present-btn--line"[^>]*>/g) || [];
  assert.equal(btns.length, 2);
  for (const t of btns) assert.match(t, /data-lp-web-only hidden/);
  assert.match(s, /<article class="guide-step" id="guide-line" data-lp-web-only hidden>/);
});

test('料金表 /price/: 「LINE の友だち追加」の行は、ブラウザのときだけ出す', () => {
  const s = read('src/price/index.html');
  assert.match(s, /<tr data-lp-web-only hidden>\s*<th scope="row">LINE の友だち追加<\/th>/);
});

test('/line/: アプリ表示では本文（LINEの案内）を隠して、基礎の解説への案内に差し替える', () => {
  const s = read('src/line/index.html');
  assert.match(s, /<article class="article" data-lp-web-only hidden>/);
  const app = s.slice(s.indexOf('<section class="article" data-lp-app-only>'));
  assert.ok(app.length > 0);
  const block = app.slice(0, app.indexOf('</section>'));
  assert.ok(!/LINE/.test(block), 'アプリ用の案内に LINE の言葉を入れない');
  assert.match(block, /basics\/what-is-exosome\//);
  // パンくず
  assert.match(s, /<span data-lp-web-only hidden>LINEで聞く<\/span><span data-lp-app-only>基礎を読む<\/span>/);
});

test('hidden が display 指定（ボタンの flex・表の行）に負けて隠れないようにする', () => {
  const css = read('src/css/style.css');
  assert.match(css, /\[data-lp-web-only\]\[hidden\],\s*\[data-lp-app-only\]\[hidden\] \{ display: none !important; \}/);
  for (const p of ['src/guide/index.html', 'src/price/index.html', 'src/line/index.html']) {
    assert.match(read(p), /css\/style\.css/, p);
    assert.match(read(p), /js\/lp-clinic\.js/, p);
  }
});
