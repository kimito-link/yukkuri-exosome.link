// iOS アプリ（Capacitor WKWebView）内で「Googleで続ける」を出さないことを機械検査する。
// ★2026-10-27 実損: iOS 0.2.1 で Google を押すと外部 Safari の accounts.google.com が真っ白になった。
//   Google は埋め込み WebView の OAuth を拒否する（disallowed_useragent）ので、iOS シェルでは隠す。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import vm from 'node:vm';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const auth = readFileSync(join(ROOT, 'src/js/auth.js'), 'utf8');
const cap = readFileSync(join(ROOT, 'capacitor.config.ts'), 'utf8');

function extract(name) {
  const start = auth.indexOf('function ' + name + '(');
  assert.notEqual(start, -1, name + ' が見つかりません');
  let depth = 0;
  for (let i = auth.indexOf('{', start); i < auth.length; i++) {
    if (auth[i] === '{') depth++;
    else if (auth[i] === '}' && --depth === 0) return auth.slice(start, i + 1);
  }
  throw new Error('括弧が閉じていません: ' + name);
}

const note = auth.match(/var IOS_SHELL_LOGIN_NOTE = '[^']*';/);

function load(windowObj) {
  const ctx = { window: windowObj, sessionStorage: windowObj.sessionStorage, Object };
  vm.createContext(ctx);
  vm.runInContext(note[0] + extract('isIosShell') + extract('withoutGoogleForIosShell'), ctx);
  return ctx;
}

const store = (v) => ({ getItem: (k) => (k === 'ye_shell' ? v : null) });

test('Capacitor の iOS、または ye_shell=ios のときだけ iOS シェルと判定する', () => {
  assert.equal(load({ Capacitor: { getPlatform: () => 'ios' }, sessionStorage: store(null) }).isIosShell(), true);
  assert.equal(load({ sessionStorage: store('ios') }).isIosShell(), true);
  assert.equal(load({ sessionStorage: store(null) }).isIosShell(), false);
  assert.equal(load({ Capacitor: { getPlatform: () => 'web' }, sessionStorage: store('android') }).isIosShell(), false);
});

test('iOS シェル用の設定は Google ボタンだけ隠し、X / Apple の見た目は残す', () => {
  assert.ok(note, 'IOS_SHELL_LOGIN_NOTE がありません');
  const ctx = load({ sessionStorage: store('ios') });
  const base = {
    appearance: { elements: { socialButtonsBlockButton__apple: { a: 1 }, socialButtonsBlockButton__google: { b: 1 } } },
    localization: { signIn: { start: { title: 'T' } } }
  };
  const out = ctx.withoutGoogleForIosShell(base);
  assert.equal(out.appearance.elements.socialButtonsBlockButton__google.display, 'none');
  assert.equal(out.appearance.elements.socialButtonsIconButton__google.display, 'none');
  assert.deepEqual(out.appearance.elements.socialButtonsBlockButton__apple, { a: 1 });
  assert.equal(out.localization.signIn.start.title, 'T');
  assert.match(out.localization.signIn.start.subtitle, /Apple/);
  assert.match(out.localization.signIn.start.subtitle, /Google/);
  // 元の共有オブジェクトは書き換えない（clerk-ui-options.js は姉妹サイト共通部品）
  assert.deepEqual(base.appearance.elements.socialButtonsBlockButton__google, { b: 1 });
  // 設定が空でも落ちない
  assert.equal(ctx.withoutGoogleForIosShell({}).appearance.elements.socialButtonsBlockButton__google.display, 'none');
});

test('loadUiOptions が iOS シェルで Google を外す処理と CSS の保険を通っている', () => {
  const body = extract('loadUiOptions');
  // シートを開ける版（canOpenLoginSheet）では Google を出す（2026-12-25）
  assert.match(body, /isIosShell\(\) && !canOpenLoginSheet\(\) \? withoutGoogleForIosShell\(opts\)/);
  assert.match(body, /hideGoogleInIosShell\(\)/);
  assert.match(extract('hideGoogleInIosShell'), /IOS_GOOGLE_BUTTON_SELECTOR/);
  assert.match(auth, /var IOS_GOOGLE_BUTTON_SELECTOR = '[^']*cl-socialButtonsBlockButton__google/);
});

test('accounts.google.com は allowNavigation に入れない（入れても WebView では拒否される）', () => {
  assert.doesNotMatch(cap, /'[^']*google\.com'/);
});

// ★2026-12-22 実損（2回目）: ログイン画面以外の Google（アカウントの管理→アカウントを接続）と、
//   未ログインで開く kimito.link 本家のログイン画面から、真っ白な accounts.google.com に出ていた。
function loadGuards(href) {
  const ctx = { URL, location: { href: href || 'https://exosome.kimito.link/start/' } };
  vm.createContext(ctx);
  const consts = auth.match(/var IOS_GOOGLE_BUTTON_SELECTOR = '[^']*';\s*var IOS_GOOGLE_ICON_SELECTOR = '[^']*';/);
  assert.ok(consts, 'IOS_GOOGLE_*_SELECTOR がありません');
  vm.runInContext(consts[0] + extract('isGoogleAuthControl') + extract('isKimitoLoginPage'), ctx);
  return ctx;
}

// closest / querySelector だけを持つ小さな要素の代わり
function el({ closest = {}, inner = [] } = {}) {
  const self = {
    closest: (sel) => {
      for (const k of Object.keys(closest)) if (sel.includes(k)) return closest[k] === 'self' ? self : closest[k];
      return null;
    },
    querySelector: (sel) => (inner.some((c) => sel.includes(c)) ? {} : null)
  };
  return self;
}

test('Google のアイコンを持つボタン・メニュー項目（アカウントを接続）も止める', () => {
  const ctx = loadGuards();
  const menuItem = el({ inner: ['cl-providerIcon__google'] });
  assert.equal(ctx.isGoogleAuthControl(el({ closest: { 'button,[role="menuitem"]': menuItem } })), true);
  assert.equal(ctx.isGoogleAuthControl(el({ closest: { 'cl-socialButtonsBlockButton__google': 'self' } })), true);
  const xItem = el({ inner: ['cl-providerIcon__x'] });
  assert.equal(ctx.isGoogleAuthControl(el({ closest: { 'button,[role="menuitem"]': xItem } })), false);
  assert.equal(ctx.isGoogleAuthControl(el()), false);
  assert.equal(ctx.isGoogleAuthControl(null), false);
  assert.match(extract('hideGoogleInIosShell'), /isGoogleAuthControl\(ev\.target\)/);
  assert.match(extract('hideGoogleInIosShell'), /:has\(\.cl-providerIcon__google\)/);
});

test('未ログインで kimito.link のログインが要るページへ行くリンクを見分ける', () => {
  const ctx = loadGuards();
  assert.equal(ctx.isKimitoLoginPage('https://kimito.link/dashboard/longevity/ranking/'), true);
  assert.equal(ctx.isKimitoLoginPage('https://kimito.link/dashboard/longevity/ranking/?ref_partner=abc'), true);
  assert.equal(ctx.isKimitoLoginPage('https://kimito.link/dashboard'), true);
  assert.equal(ctx.isKimitoLoginPage('https://kimito.link/sign-in/'), true);
  assert.equal(ctx.isKimitoLoginPage('https://kimito.link/'), false);
  assert.equal(ctx.isKimitoLoginPage('https://kimito.link/partner/#clinic'), false);
  assert.equal(ctx.isKimitoLoginPage('https://kimito.link/dashboards-faq/'), false);
  assert.equal(ctx.isKimitoLoginPage('https://exosome.kimito.link/dashboard/'), false);
  assert.equal(ctx.isKimitoLoginPage('/me/'), false);
});

test('iOS シェルのときだけリンクの関所を付け、未ログインならこのアプリのログインを開く', () => {
  assert.match(auth, /if \(isIosShell\(\)\) guardKimitoLoginLinksInIosShell\(\);/);
  const body = extract('guardKimitoLoginLinksInIosShell');
  assert.match(body, /isKimitoLoginPage\(a\.href\)/);
  assert.match(body, /isSignedIn\(\)/);
  assert.match(body, /openSignIn\(\)/);
});
