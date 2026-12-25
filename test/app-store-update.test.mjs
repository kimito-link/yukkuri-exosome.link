// アプリ（殻）の更新案内（src/js/app-store-update.js）。りんくの全アプリ共通ルール（2026-12-22）。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const U = require('../src/js/app-store-update.js');
const conf = JSON.parse(readFileSync(new URL('../src/app-update.json', import.meta.url), 'utf8'));
const withNote = { ...conf, releases: [{ version: '0.2.2', note: '記録の画面が軽くなりました。' }] };

test('iOS: 殻が教えた版より App Store の公開版が新しければ一言つきで出す', () => {
  assert.deepEqual(U.decideWithoutPlugin('ios', '0.2.1', '0.2.2', withNote, null), {
    kind: 'optional', dismissKey: 'ios:0.2.2', note: '記録の画面が軽くなりました。', legacy: true,
  });
});

test('最新版・審査中（公開版がまだ古い）・確認失敗では出さない', () => {
  assert.equal(U.decideWithoutPlugin('ios', '0.2.2', '0.2.2', conf, null), null);
  assert.equal(U.decideWithoutPlugin('ios', '0.2.2', '0.2.1', conf, null), null);
  assert.equal(U.decideWithoutPlugin('ios', '0.2.1', null, conf, null), null);
});

test('版を教えない古い殻は legacyMaxVersion（OS ごと）以下とみなす', () => {
  assert.ok(U.decideWithoutPlugin('ios', null, '0.2.1', conf, null)); // iOS は 0.2.0 まで
  assert.equal(U.decideWithoutPlugin('android', null, '0.2.1', conf, null), null); // Android は 0.2.1 まで
  assert.ok(U.decideWithoutPlugin('android', null, '0.2.2', conf, null));
});

test('「あとで」で閉じた版は出さない', () => {
  assert.equal(U.decideWithoutPlugin('ios', '0.2.1', '0.2.2', conf, 'ios:0.2.2'), null);
});

test('設定: 更新必須は入れず、Android の公開版は Play を確かめるまで空', () => {
  assert.deepEqual(conf.minimumVersion, { ios: null, android: null });
  assert.equal(conf.androidLiveVersion, null);
});

test('TWA は起動 URL で殻の版を教える', () => {
  const gradle = readFileSync(new URL('../android-twa/app/build.gradle', import.meta.url), 'utf8');
  assert.match(gradle, /\?ye_shell=android&ye_shell_ver=" \+ versionName/);
});

test('app-update.js が kimito.link の窓口で App Store の公開版を見る', () => {
  const js = readFileSync(new URL('../src/js/app-update.js', import.meta.url), 'utf8');
  assert.match(js, /https:\/\/kimito\.link\/api\/app-version\/store\/\?app=exosome/);
  assert.match(js, /market:\/\/details\?id=com\.kimito\.link\.yukkuriexosome/);
});

test('ふだんの案内は右上のアイコン＋赤いバッジ（2026-12-25 りんく、全アプリ共通の形）', () => {
  const src = readFileSync(new URL('../src/js/app-store-update.js', import.meta.url), 'utf8');
  assert.match(src, /'のバージョンアップしてください'/);
  assert.equal(typeof U.renderBadge, 'function');
  const js = readFileSync(new URL('../src/js/app-update.js', import.meta.url), 'utf8');
  assert.match(js, /badge: \{ host: '\.app-brand', before: '\.app-brand__account', appName: 'ゆっくりエクソソーム' \}/);
});

test('「何が良くなったか」の一言に打ち間違いの括弧を残さない', () => {
  for (const r of conf.releases) assert.doesNotMatch(r.note, /（。|\(。/);
});
