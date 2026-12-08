// ホームの最初の画面（ログインしていない人向け）の約束。
// 画面での確認は PR の「実地」に書いてある。ここでは、あとから崩れやすい決まりごとを固定する。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const today = read('src/js/today.js');
const css = read('src/css/today.css');

/** 関数（メソッド）ひとつ分の本文を取り出す */
function body(src, head, tail) {
  const a = src.indexOf(head);
  assert.ok(a > -1, head);
  const b = src.indexOf(tail, a + head.length);
  assert.ok(b > -1, tail);
  return src.slice(a, b);
}
const EMOJI = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;

test('未ログインの最初の画面: 1分チェックと施術イメージを、ログインなしで押せる大きいボタンにしている', () => {
  const hero = body(today, 'guestHeroHtml() {', 'guestHtml() {');
  assert.match(hero, /href="check\/"/);
  assert.match(hero, /href="beauty-sim\/"/);
  assert.match(hero, /<h1 class="t-fv__title">/);
  assert.match(hero, /ログイン不要/);
  assert.ok(!EMOJI.test(hero), '絵文字を入れない');
});

test('未ログインの最初の画面に、料金・LINE・外部購入の言葉を置かない（アプリ版でもそのまま出る場所）', () => {
  const hero = body(today, 'guestHeroHtml() {', 'guestHtml() {');
  for (const ng of ['円', 'プレミアム', '有料', '課金', 'LINE', '購入', '無料']) assert.ok(!hero.includes(ng), ng);
});

test('ホームの先頭は、ログインしていない人にはあいさつ・日付・時間帯のセリフを出さない', () => {
  const hero = body(today, 'heroHtml(st) {', 'const q = st.quests;');
  assert.match(hero, /if \(yeIsGuest\(\)\) return this\.guestHeroHtml\(\);/);
});

test('描く順: 先頭の大きいボタン → 入口カード → ログインの一言 → きょうの3つ', () => {
  const render = today.slice(today.indexOf('root.innerHTML'));
  const order = ['this.heroHtml(st)', 'this.startHtml()', 'this.guestHtml()', 'today-steps'].map((k) => render.indexOf(k));
  assert.ok(order.every((n) => n > -1));
  assert.deepEqual([...order].sort((a, b) => a - b), order);
});

test('ログインのお願いは1行だけ（説明文と「どんなアプリ？」は置かない）', () => {
  const g = body(today, 'guestHtml() {', 'sectionsHtml(st) {');
  assert.match(g, /id="today-guest-login"/);
  assert.ok(!g.includes('どんなアプリ'));
  assert.ok(g.length < 600);
});

test('入口カードは絵文字ではなく線画SVG。アプリでは料金の入口（プレミアム）を出さない', () => {
  const start = body(today, 'startHtml() {', 'exploreHtml() {');
  assert.ok(!EMOJI.test(start), '絵文字を入れない');
  assert.match(start, /TODAY_ICONS\[t\.icon\]/);
  assert.match(start, /const app = yeIsAppShell\(\);/);
  assert.match(start, /const second = app \? basics : price;/);
  const icons = body(today, 'const TODAY_ICONS = {', '};');
  assert.ok(!EMOJI.test(icons));
  for (const k of ['check', 'shelf', 'ticket', 'book', 'camera']) assert.match(icons, new RegExp(`${k}:\\s+'<svg`));
});

test('yeIsAppShell は lp-clinic.js の isAppShell と同じ見方（迷ったらアプリ）', () => {
  const app = read('src/js/app.js');
  const fn = body(app, 'function yeIsAppShell() {', '\n}\n');
  for (const k of ['Capacitor.isNativePlatform', "'ye_shell'", 'display-mode: standalone', 'android-app://', 'return true; }']) assert.ok(fn.includes(k), k);
});

test('ホームの見出しに絵文字を付けない（きろく・ちょっと寄り道）', () => {
  assert.match(today, /<h2 class="app-section-title">きろく<\/h2>/);
  assert.match(today, /<h2 class="app-section-title">ちょっと寄り道<\/h2>/);
});

test('未ログインのときだけEPバーを隠す。上の余白も一緒に詰め、ログイン後は今のまま', () => {
  const html = read('src/index.html');
  assert.match(html, /<body class="app-mode app-home">/);
  assert.match(css, /html\[data-auth="guest"\] body\.app-home \{ --app-status-h: 0px; \}/);
  assert.match(css, /html\[data-auth="guest"\] body\.app-home \.app-status \{ display: none; \}/);
  assert.ok(!/body\.app-home[^{]*\{[^}]*display: none/.test(css.replace(/html\[data-auth="guest"\] body\.app-home \.app-status \{ display: none; \}/, '')));
});

test('最初のボタンは指で押せる大きさ（高さ64px以上）', () => {
  assert.match(css, /\.t-fv__cta \{[^}]*min-height: 64px/s);
  assert.match(css, /\.t-guest__login \{[^}]*min-height: 44px/s);
});
