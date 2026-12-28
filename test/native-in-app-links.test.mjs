// iOS アプリ（Capacitor）で target=_blank が Safari に出て、ログインが切れるのを防ぐ（common.js の yeInAppLinkHref）。
// 2026-12-23 全アプリ点検: Me の「kimito.link マイページ」・ランキング参加が、ログイン済みでも未ログインの Safari で開いていた。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const common = readFileSync(new URL('../src/js/common.js', import.meta.url), 'utf8');
const swift = readFileSync(new URL('../scripts/patch-ios-webview.mjs', import.meta.url), 'utf8');

function loadFn() {
  const ctx = { window: {}, document: { addEventListener() {} }, localStorage: {}, sessionStorage: {}, URL, console };
  runInNewContext(common + '\n;this.__fn = yeInAppLinkHref;', ctx);
  return ctx.__fn;
}
const a = (href, target = '_blank') => ({
  getAttribute: (n) => (n === 'href' ? href : n === 'target' ? target : null),
  hasAttribute: () => false,
});
const ORIGIN = 'https://exosome.kimito.link';

test('アプリ自身のページは、いつでもアプリの中で開く', () => {
  const fn = loadFn();
  assert.equal(fn(a('/glossary/'), ORIGIN, false), 'https://exosome.kimito.link/glossary/');
});

test('kimito.link は、横スワイプで戻れるシェルのときだけアプリの中で開く', () => {
  const fn = loadFn();
  assert.equal(fn(a('https://kimito.link/dashboard/'), ORIGIN, true), 'https://kimito.link/dashboard/');
  assert.equal(fn(a('https://kimito.link/dashboard/'), ORIGIN, false), null);
});

test('X・LINE・似た名前のドメインは今までどおり外で開く', () => {
  const fn = loadFn();
  assert.equal(fn(a('https://x.com/intent/post?text=a'), ORIGIN, true), null);
  assert.equal(fn(a('https://lin.ee/abc'), ORIGIN, true), null);
  assert.equal(fn(a('https://evilkimito.link/'), ORIGIN, true), null);
});

test('新しいタブ指定でないリンクには触らない', () => {
  const fn = loadFn();
  assert.equal(fn(a('https://kimito.link/', ''), ORIGIN, true), null);
});

test('次の iOS ビルドで横スワイプの戻ると印を入れる', () => {
  assert.match(swift, /allowsBackForwardNavigationGestures = true/);
  assert.match(swift, /sessionStorage\.setItem\('ye_shell_back', '1'\)/);
});

test('本家 kimito.link はアプリの中で開く許可があり、姉妹サービスは外で開く（2026-12-28）', () => {
  const cap = readFileSync(new URL('../capacitor.config.ts', import.meta.url), 'utf8');
  const list = cap.slice(cap.indexOf('allowNavigation: ['), cap.indexOf('],', cap.indexOf('allowNavigation: [')));
  assert.match(list, /'kimito\.link'/);
  assert.match(list, /'www\.kimito\.link'/);
  assert.doesNotMatch(list, /'\*\.kimito\.link'/);
  assert.doesNotMatch(list, /surechigai|doin|voice/);
});
