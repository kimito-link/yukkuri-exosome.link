// Android（TWA）の［更新する］で Google Play のアプリ内更新を開く（プロジェクトの決まり 3。2026-12-24）。
// 画面の案内そのものは js/app-store-update.js（PR #96・kimito.link と同じ部品）。ここでは
// app-update.js が渡す行き先と、Play が「まだ届いていない」ときに出さないことを見る。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(ROOT, p), 'utf8');
const SRC = read('src/js/app-update.js');

function storage(init = {}) {
  const m = new Map(Object.entries(init));
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
}

/** app-update.js を動かし、読み込んだ app-store-update.js に渡した opts を返す（読まなければ null）。 */
function run({ search = '', session = {}, referrer = '' } = {}) {
  const appended = [];
  const win = { sessionStorage: storage(session), localStorage: storage() };
  const ctx = {
    window: win, sessionStorage: win.sessionStorage, localStorage: win.localStorage,
    location: { search, pathname: '/', hash: '', href: 'https://exosome.kimito.link/' + search },
    history: { state: null, replaceState() {} },
    URLSearchParams, URL, Promise, String, Math, parseInt, isNaN, encodeURIComponent,
    navigator: {},
    fetch: () => Promise.reject(new Error('offline')),
    document: {
      currentScript: { src: 'https://exosome.kimito.link/js/app-update.js' },
      referrer,
      head: { appendChild: (el) => appended.push(el) },
      body: { appendChild() {} },
      getElementById: () => null,
      querySelector: () => null,
      createElement: () => ({ setAttribute() {}, addEventListener() {} }),
      addEventListener() {},
    },
  };
  vm.createContext(ctx);
  vm.runInContext(SRC, ctx);
  // 先にシリーズ共通の決まり（kimito-app-update-core.js）を読み、読めてから app-store-update.js を読む
  const core = appended.find((el) => /kimito-app-update-core\.js$/.test(el.src || ''));
  if (core && core.onload) core.onload();
  const s = appended.find((el) => /app-store-update\.js$/.test(el.src || ''));
  if (!s) return { opts: null, win };
  let opts = null;
  win.KimitoAppUpdate = { start: (o) => { opts = o; return Promise.resolve(null); } };
  s.onload();
  return { opts, win };
}

test('版を教える TWA の［更新する］は yukkuriexosome://update（アプリ内更新）、入口が無ければ Play のページ', () => {
  const { opts } = run({ search: '?ye_shell=android&ye_shell_ver=0.3.0&ye_play=available' });
  assert.ok(opts, '案内の部品を読んでいない');
  assert.equal(opts.platform, 'android');
  assert.equal(
    opts.androidStoreUrl,
    'intent://update#Intent;scheme=yukkuriexosome;package=com.kimito.link.yukkuriexosome;S.browser_fallback_url=' +
      encodeURIComponent('https://play.google.com/store/apps/details?id=com.kimito.link.yukkuriexosome') + ';end'
  );
});

test('版を教えない古い TWA は今までどおり Play アプリ（market://）', () => {
  const { opts } = run({ referrer: 'android-app://com.kimito.link.yukkuriexosome/' });
  assert.ok(opts);
  assert.equal(opts.androidStoreUrl, 'market://details?id=com.kimito.link.yukkuriexosome');
});

test('Play が「この端末にはまだ届いていない」（ye_play=none）なら案内を出さない', () => {
  const { opts } = run({ search: '?ye_shell=android&ye_shell_ver=0.3.0&ye_play=none' });
  assert.equal(opts, null);
});

test('Play の答えが付かなかった起動では、前の none を持ち越さない', () => {
  const { opts, win } = run({
    search: '?ye_shell=android&ye_shell_ver=0.3.0',
    session: { ye_shell: 'android', ye_shell_ver: '0.3.0', ye_play: 'none' },
  });
  assert.equal(win.sessionStorage.getItem('ye_play'), null);
  assert.ok(opts, '答えが分からないときは app-update.json の androidLiveVersion に従う');
});

test('iOS は変えていない（App Store を開く）', () => {
  const { opts } = run({ search: '?ye_shell=ios&ye_shell_ver=0.2.1' });
  assert.ok(opts);
  assert.equal(opts.platform, 'ios');
  assert.equal(opts.iosAppId, '6775201794');
});

test('Web の再読み込みの案内は「画面が新しくなりました」［読み込み直す］（ストアの［更新する］と分ける）', () => {
  assert.doesNotMatch(SRC, /新しいバージョンがあります/);
  assert.match(SRC, /message: '画面が新しくなりました'/);
  assert.match(SRC, /go\.textContent = '読み込み直す';/);
});

test('TWA にアプリ内更新の入口と起動前の Play の確認がある', () => {
  const upd = read('android-twa/app/src/main/java/com/kimito/link/yukkuriexosome/UpdateActivity.java');
  assert.match(upd, /startUpdateFlowForResult/);
  assert.match(upd, /AppUpdateType\.IMMEDIATE/);
  assert.match(upd, /market:\/\/details\?id=/);
  assert.match(upd, /RESULT_IN_APP_UPDATE_FAILED/);
  assert.match(upd, /savedInstanceState != null && savedInstanceState\.getBoolean\(STATE_FLOW_STARTED, false\)/);
  const manifest = read('android-twa/app/src/main/AndroidManifest.xml');
  assert.match(manifest, /android:name="UpdateActivity"/);
  assert.match(manifest, /android:scheme="yukkuriexosome" android:host="update"/);
  assert.match(read('android-twa/app/build.gradle'), /com\.google\.android\.play:app-update:/);
  const launcher = read('android-twa/app/src/main/java/com/kimito/link/yukkuriexosome/LauncherActivity.java');
  assert.match(launcher, /shouldLaunchImmediately\(\)\s*\{[^}]*return false;/s);
  assert.match(launcher, /"ye_play"/);
  assert.match(launcher, /removeCallbacks\(launchOnTimeout\)/);
  assert.match(launcher, /getQueryParameter\("ye_shell"\) == null/);
});

test('共通の決まり（kimito-app-update-core.js）を app-store-update.js より先に読む', () => {
  const appended = [];
  const win = { sessionStorage: storage(), localStorage: storage() };
  const ctx = {
    window: win, sessionStorage: win.sessionStorage, localStorage: win.localStorage,
    location: { search: '?ye_shell=android&ye_shell_ver=0.3.0&ye_play=available', pathname: '/', hash: '', href: 'https://exosome.kimito.link/' },
    history: { state: null, replaceState() {} },
    URLSearchParams, URL, Promise, String, Math, parseInt, isNaN, encodeURIComponent,
    navigator: {}, fetch: () => Promise.reject(new Error('offline')),
    document: {
      currentScript: { src: 'https://exosome.kimito.link/js/app-update.js' }, referrer: '',
      head: { appendChild: (el) => appended.push(el) }, body: { appendChild() {} },
      getElementById: () => null, querySelector: () => null,
      createElement: () => ({ setAttribute() {}, addEventListener() {} }), addEventListener() {},
    },
  };
  vm.createContext(ctx);
  vm.runInContext(SRC, ctx);
  assert.deepEqual(appended.map((el) => el.src), ['https://exosome.kimito.link/js/kimito-app-update-core.js']);
  appended[0].onload();
  assert.equal(appended[1].src, 'https://exosome.kimito.link/js/app-store-update.js');
});
