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

// ------------------------------------------------------------------
// 変化サンプル／ロンジェビティ・スキル（会議: _docs/MEETING-home-fv-2026-12-09.md）
// ------------------------------------------------------------------
import { createRequire } from 'node:module';
const T = createRequire(import.meta.url)(path.join(root, 'src/js/today.js'));

test('変化サンプル: 見本の顔の2枚に「加工イメージ」「効果の予測ではありません」「実在しない人」を添える', () => {
  const s = body(today, 'guestSampleHtml() {', 'guestHeroHtml() {');
  for (const w of ['加工イメージ', '効果の予測ではありません', '実在しない', 'いまの写真', 'alt="']) assert.ok(s.includes(w), w);
  assert.match(s, /class="t-sample guest-only" href="beauty-sim\/"/);
  assert.ok(!EMOJI.test(s));
});

test('変化サンプル: 施術名・料金・クリニック名・LINE・効果の断定を置かない', () => {
  const s = body(today, 'guestSampleHtml() {', 'guestHeroHtml() {');
  const html = s.slice(s.indexOf('return `'), s.lastIndexOf('/**'));
  for (const ng of ['メソガン', 'ボトックス', 'AGA', '円', '無料', 'LINE', 'クリニック', '若返', '効く', '改善', '治']) assert.ok(!html.includes(ng), ng);
});

test('変化サンプルの画像は施術イメージの出力を切り出した2枚で、サイトの中にある', () => {
  for (const f of ['before', 'after']) {
    const p = path.join(root, `src/images/home-sample/${f}.webp`);
    assert.ok(fs.existsSync(p), f);
    assert.ok(fs.statSync(p).size < 40 * 1024, `${f} は軽いまま`);
  }
});

test('変化サンプルはログインしていない人だけ。ログイン後は代わりにロンジェビティ・スキルを先頭に置く', () => {
  const render = today.slice(today.indexOf('root.innerHTML'));
  assert.match(render, /yeIsGuest\(\) \? this\.guestSampleHtml\(\) : `<div id="today-lv">\$\{this\.longevityStripHtml\(st\)\}<\/div>`/);
  assert.ok(render.indexOf('this.heroHtml(st)') < render.indexOf('this.guestSampleHtml()'));
  assert.ok(render.indexOf('this.guestSampleHtml()') < render.indexOf('this.startHtml()'));
});

test('ロンジェビティ・スキルは7つの柱（食事・睡眠・運動・つながり・医療・美容・生きがい）', () => {
  assert.deepEqual(T.LONGEVITY_PILLARS.map((p) => p.label), ['食事', '睡眠', '運動', 'つながり', '医療', '美容', '生きがい']);
});

test('ロンジェビティ・スキル: 何も記録がなければ印は0、記録した柱だけ印がつく', () => {
  assert.equal(T.longevityPillars({}).filter((p) => p.on).length, 0);
  const on = (i) => T.longevityPillars(i).filter((p) => p.on).map((p) => p.id);
  assert.deepEqual(on({ care: ['food'] }), ['food']);
  assert.deepEqual(on({ care: ['water'] }), ['food']);
  assert.deepEqual(on({ sleepDone: true }), ['sleep']);
  assert.deepEqual(on({ care: ['sleep'] }), ['sleep']);
  assert.deepEqual(on({ care: ['exercise'] }), ['exercise']);
  assert.deepEqual(on({ mind: new Set(['connect_talk']) }), ['connect']);
  assert.deepEqual(on({ mind: ['ikigai_learn'] }), ['ikigai']);
  assert.deepEqual(on({ medical: true }), ['medical']);
  assert.deepEqual(on({ care: ['skincare'] }), ['beauty']);
  assert.deepEqual(on({ care: ['hair_care'] }), ['beauty']);
  assert.deepEqual(on({ skin: 2 }), ['beauty']);
  assert.equal(on({ care: ['food', 'sleep', 'exercise', 'skincare'], mind: ['connect_reach', 'ikigai_step'], medical: true }).length, 7);
});

test('ロンジェビティ・スキル: 点数・年齢・効果の言葉を出さず、タップで「今週の手ごたえ」の行が開く', () => {
  const s = body(today, 'longevityStripHtml(st) {', 'guestSampleHtml() {');
  const html = s.slice(s.indexOf('return `'), s.lastIndexOf('/**'));
  assert.match(html, /data-open-section="longevity"/);
  for (const ng of ['歳', '若', '点', '%', '効果', '改善']) assert.ok(!html.includes(ng), ng);
  assert.ok(!EMOJI.test(html));
  // 記録を変えたらすぐ描き直す
  assert.match(today, /document\.getElementById\('today-lv'\)[\s\S]{0,120}longevityStripHtml\(st\)/);
});

test('ロンジェビティ・スキルの印は色だけに頼らない（チェックの絵を付ける）', () => {
  const s = body(today, 'longevityStripHtml(st) {', 'guestSampleHtml() {');
  assert.match(s, /<svg viewBox="0 0 16 16"/);
  assert.match(s, /p\.on \? check : ''/);
});

test('画像・サンプルのCSS: 2枚を横に並べ、390px・320px でも横にはみ出さない作り', () => {
  assert.match(css, /\.t-sample__pair \{ display: grid; grid-template-columns: 1fr 1fr;/);
  assert.match(css, /\.t-lv__pillars \{ display: grid; grid-template-columns: repeat\(7, 1fr\);/);
  assert.match(css, /\.t-lv__label \{[^}]*white-space: nowrap/s);
});
