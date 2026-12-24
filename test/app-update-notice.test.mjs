// アプリ共通ルール「新しい版が出たら更新を促す」（2026-12-22）の契約。
// 古い版で案内が出て、最新版・審査中の版・確認に失敗したときは出ないことを確かめる。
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
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
    _map: m,
  };
}

function el(tag) {
  const node = {
    tagName: tag, children: [], attrs: {}, listeners: {}, className: '', textContent: '', id: '',
    setAttribute(k, v) { this.attrs[k] = v; },
    appendChild(c) { this.children.push(c); c.parent = this; return c; },
    addEventListener(t, f) { this.listeners[t] = f; },
    remove() { if (this.parent) this.parent.children = this.parent.children.filter((c) => c !== this); },
  };
  return node;
}

function all(node, out = []) {
  for (const c of node.children) { out.push(c); all(c, out); }
  return out;
}

/**
 * app-update.js を偽のブラウザで動かす。
 * responses: { 'app-release.json': {...}, 'api/store-version': {...} | null }
 */
async function run({ search = '', referrer = '', session = {}, local = {}, capacitor = null, responses = {}, fail = false } = {}) {
  const body = el('body');
  const fetched = [];
  const win = {
    sessionStorage: storage(session),
    localStorage: storage(local),
    Capacitor: capacitor,
  };
  const ctx = {
    window: win,
    sessionStorage: win.sessionStorage,
    localStorage: win.localStorage,
    location: { search, pathname: '/', hash: '', href: 'https://exosome.kimito.link/' + search, reload() {}, replace() {} },
    history: { state: null, replaceState() {} },
    URLSearchParams, URL, Promise, String, Math, parseInt, isNaN, encodeURIComponent,
    navigator: {},
    document: {
      currentScript: { src: 'https://exosome.kimito.link/js/app-update.js' },
      referrer,
      body,
      visibilityState: 'visible',
      getElementById: (id) => all(body).find((n) => n.id === id) || null,
      createElement: el,
      addEventListener() {},
    },
    fetch: async (url) => {
      const key = url.replace('https://exosome.kimito.link/', '');
      fetched.push(key);
      if (fail) throw new Error('offline');
      if (!(key in responses) || responses[key] === null) return { ok: false, json: async () => null };
      return { ok: true, json: async () => responses[key] };
    },
  };
  ctx.window.document = ctx.document;
  vm.createContext(ctx);
  vm.runInContext(SRC, ctx);
  for (let i = 0; i < 10; i++) await new Promise((r) => setImmediate(r));
  const banner = all(body).find((n) => n.id === 'ye-update-banner') || null;
  const texts = banner ? all(banner).map((n) => n.textContent).filter(Boolean) : [];
  const link = banner ? all(banner).find((n) => n.tagName === 'a') : null;
  return { banner, texts, link, fetched, win, api: ctx.window.YEAppUpdate };
}

const WEB = read('src/js/app-update.js').match(/var YE_WEB_BUILD = '([^']+)'/)[1];
const release = (over = {}) => ({
  webBuild: WEB,
  shell: { ios: '0.3.0', android: '0.3.0' },
  note: { ios: '記録の画面が速くなりました', android: '記録の画面が速くなりました' },
  required: { ios: '', android: '' },
  unreported: { ios: '0.2.1', android: '0.2.0' },
  storeUrl: {
    ios: 'https://apps.apple.com/jp/app/id6775201794',
    android: 'https://play.google.com/store/apps/details?id=com.kimito.link.yukkuriexosome',
  },
  ...over,
});
const iosCap = { isNativePlatform: () => true, getPlatform: () => 'ios' };

test('iOS: 古い版で、App Store に公開済みなら案内が出る（一言＋ボタン1つ＋あとで）', async () => {
  const r = await run({
    session: { ye_shell: 'ios', ye_shell_ver: '0.2.5' },
    responses: { 'app-release.json': release(), 'api/store-version': { ios: '0.3.0' } },
  });
  assert.ok(r.banner, '案内が出ていない');
  assert.ok(r.texts.some((t) => t === 'App Store に新しい版が出ました'));
  assert.ok(r.texts.includes('記録の画面が速くなりました'));
  assert.equal(r.link.href, 'https://apps.apple.com/jp/app/id6775201794');
  assert.equal(r.link.target, '_blank', 'WKWebView の中で開かず App Store アプリへ渡す');
  assert.ok(r.texts.includes('あとで'));
});

test('iOS: 版を送らない古いアプリ（0.2.1 まで）も unreported の版とみなして案内する', async () => {
  const r = await run({
    capacitor: iosCap,
    responses: { 'app-release.json': release(), 'api/store-version': { ios: '0.3.0' } },
  });
  assert.ok(r.banner);
});

test('iOS: 審査中（App Store の公開版がまだ古い）なら出さない', async () => {
  const r = await run({
    session: { ye_shell: 'ios', ye_shell_ver: '0.2.5' },
    responses: { 'app-release.json': release(), 'api/store-version': { ios: '0.2.5' } },
  });
  assert.equal(r.banner, null);
});

test('iOS: App Store の版が読めないときは出さない', async () => {
  const r = await run({
    session: { ye_shell: 'ios', ye_shell_ver: '0.2.5' },
    responses: { 'app-release.json': release(), 'api/store-version': null },
  });
  assert.equal(r.banner, null);
});

test('最新版では出ない（iOS・Android）', async () => {
  const a = await run({
    session: { ye_shell: 'ios', ye_shell_ver: '0.3.0' },
    responses: { 'app-release.json': release(), 'api/store-version': { ios: '0.3.0' } },
  });
  assert.equal(a.banner, null);
  const b = await run({
    search: '?ye_shell=android&ye_shell_ver=0.3.0&ye_play=none',
    responses: { 'app-release.json': release() },
  });
  assert.equal(b.banner, null);
});

test('Android: 古い版はアプリ内更新の入口へ、入口が無ければ Play のページへ', async () => {
  const r = await run({
    search: '?ye_shell=android&ye_shell_ver=0.2.5&ye_play=available',
    responses: { 'app-release.json': release() },
  });
  assert.ok(r.banner);
  assert.ok(r.texts.some((t) => t === 'Google Play に新しい版が出ました'));
  assert.match(r.link.href, /^intent:\/\/update#Intent;scheme=yukkuriexosome;package=com\.kimito\.link\.yukkuriexosome;/);
  assert.match(r.link.href, /S\.browser_fallback_url=https%3A%2F%2Fplay\.google\.com%2Fstore%2Fapps%2Fdetails%3Fid%3Dcom\.kimito\.link\.yukkuriexosome;end$/);
  assert.equal(r.fetched.includes('api/store-version'), false, 'Android は Apple に聞かない');
});

test('Android: Play が「この端末にはまだ無い」と言うときは出さない', async () => {
  const r = await run({
    search: '?ye_shell=android&ye_shell_ver=0.2.5&ye_play=none',
    responses: { 'app-release.json': release() },
  });
  assert.equal(r.banner, null);
});

test('Android: 版を送らない古い TWA は referrer で見分け、Play のページを開く', async () => {
  const r = await run({
    referrer: 'android-app://com.kimito.link.yukkuriexosome/',
    responses: { 'app-release.json': release() },
  });
  assert.ok(r.banner);
  assert.equal(r.link.href, 'https://play.google.com/store/apps/details?id=com.kimito.link.yukkuriexosome');
});

test('「あとで」で閉じた版は二度と出さない。次の版ではまた出る', async () => {
  const opts = {
    session: { ye_shell: 'ios', ye_shell_ver: '0.2.5' },
    responses: { 'app-release.json': release(), 'api/store-version': { ios: '0.3.0' } },
  };
  const first = await run(opts);
  const later = all(first.banner).find((n) => n.textContent === 'あとで');
  later.listeners.click();
  const local = Object.fromEntries(first.win.localStorage._map);
  assert.ok(Object.keys(local).some((k) => k.includes('shell:ios:0.3.0')));
  const again = await run({ ...opts, local });
  assert.equal(again.banner, null);
  const next = await run({
    ...opts,
    local,
    responses: { 'app-release.json': release({ shell: { ios: '0.4.0', android: '0.3.0' } }), 'api/store-version': { ios: '0.4.0' } },
  });
  assert.ok(next.banner);
});

test('必須の更新は required より古いときだけ。閉じるボタンが無い', async () => {
  const rel = release({ required: { ios: '0.3.0', android: '' } });
  const r = await run({
    session: { ye_shell: 'ios', ye_shell_ver: '0.2.5' },
    local: { 'ye-update-dismissed:shell:ios:0.3.0': '1' },
    responses: { 'app-release.json': rel, 'api/store-version': { ios: '0.3.0' } },
  });
  assert.ok(r.banner, '必須は「あとで」済みでも出る');
  assert.equal(r.banner.className, 'ye-update ye-update--required');
  assert.equal(r.texts.includes('あとで'), false);
  // 必須でない（required が空）ときは通常の案内
  const n = await run({
    session: { ye_shell: 'ios', ye_shell_ver: '0.2.5' },
    responses: { 'app-release.json': release(), 'api/store-version': { ios: '0.3.0' } },
  });
  assert.equal(n.banner.className, 'ye-update');
});

test('版の確認に失敗しても何も出さず、例外も投げない', async () => {
  const r = await run({ session: { ye_shell: 'ios', ye_shell_ver: '0.2.5' }, fail: true });
  assert.equal(r.banner, null);
  assert.ok(r.api && typeof r.api.decideStoreNotice === 'function');
});

test('ブラウザ（アプリでない）ではストアの案内を出さない', async () => {
  const r = await run({ responses: { 'app-release.json': release(), 'api/store-version': { ios: '0.3.0' } } });
  assert.equal(r.banner, null);
  assert.equal(r.fetched.includes('api/store-version'), false);
});

test('いまの app-release.json では、現行のストア版に案内は出ない（審査中の版を書いていない）', async () => {
  const rel = JSON.parse(read('src/app-release.json'));
  for (const p of ['ios', 'android']) {
    assert.equal(rel.unreported[p], rel.shell[p], `${p}: 版を送らない現行アプリに案内が出てしまう`);
    assert.equal(rel.required[p], '', `${p}: 必須の更新を勝手に有効にしない`);
  }
});

test('App Store の公開版を読む Pages Function と Android のアプリ内更新がある', () => {
  const fn = read('functions/api/store-version.js');
  assert.match(fn, /export async function onRequestGet/);
  assert.match(fn, /APP_ID = '6775201794'/);
  assert.match(fn, /itunes\.apple\.com\/lookup\?id=\$\{APP_ID\}/);
  const upd = read('android-twa/app/src/main/java/com/kimito/link/yukkuriexosome/UpdateActivity.java');
  assert.match(upd, /startUpdateFlowForResult/);
  assert.match(upd, /market:\/\/details\?id=/);
  const manifest = read('android-twa/app/src/main/AndroidManifest.xml');
  assert.match(manifest, /android:name="UpdateActivity"/);
  assert.match(manifest, /android:scheme="yukkuriexosome" android:host="update"/);
  assert.match(read('android-twa/app/build.gradle'), /com\.google\.android\.play:app-update:/);
  const launcher = read('android-twa/app/src/main/java/com/kimito/link/yukkuriexosome/LauncherActivity.java');
  assert.match(launcher, /shouldLaunchImmediately\(\)\s*\{[^}]*return false;/s);
  assert.match(launcher, /"ye_play"/);
  assert.match(read('scripts/patch-ios-webview.mjs'), /ye_shell_ver/);
});

// 別の AI のレビュー（2026-12-23 neon・grok）の指摘で足した分
test('Android: Play が「まだ届いていない」なら、必須でも閉じ込める全画面を出さない', async () => {
  const r = await run({
    search: '?ye_shell=android&ye_shell_ver=0.2.5&ye_play=none',
    responses: { 'app-release.json': release({ required: { ios: '', android: '0.3.0' } }) },
  });
  assert.equal(r.banner, null);
});

test('Android: 起動し直して Play の答えが付かなければ、前の「none」を持ち越さない', async () => {
  const r = await run({
    search: '?ye_shell=android&ye_shell_ver=0.2.5',
    session: { ye_shell: 'android', ye_shell_ver: '0.2.5', ye_play: 'none' },
    responses: { 'app-release.json': release() },
  });
  assert.equal(r.win.sessionStorage.getItem('ye_play'), '');
  assert.ok(r.banner, 'Play の答えが分からないときは app-release.json（Play 公開後に上げる）に従う');
});

test('ストアの案内を「あとで」済みなら、Web の更新案内は出してよい', async () => {
  const r = await run({
    session: { ye_shell: 'ios', ye_shell_ver: '0.2.5' },
    local: { 'ye-update-dismissed:shell:ios:0.3.0': '1' },
    responses: { 'app-release.json': release({ webBuild: '20990101.1' }), 'api/store-version': { ios: '0.3.0' } },
  });
  assert.ok(r.banner);
  assert.ok(r.texts.includes('画面が新しくなりました') && r.texts.includes('読み込み直す'));
});

test('必須の案内は、先に出ていたふつうの案内を置きかえる', () => {
  const src = read('src/js/app-update.js');
  assert.match(src, /if \(!opts\.required \|\| \/ye-update--required\/\.test\(existing\.className\)\) return false;\s*existing\.remove\(\);/);
  const upd = read('android-twa/app/src/main/java/com/kimito/link/yukkuriexosome/UpdateActivity.java');
  // 更新の画面を開いたあとの作り直しだけ待つ。確認の途中なら確かめ直す（2026-12-24 grok の指摘）
  assert.match(upd, /savedInstanceState != null && savedInstanceState\.getBoolean\(STATE_FLOW_STARTED, false\)/);
  assert.match(upd, /outState\.putBoolean\(STATE_FLOW_STARTED, flowStarted\)/);
  assert.match(upd, /RESULT_IN_APP_UPDATE_FAILED/);
  assert.match(read('android-twa/app/src/main/java/com/kimito/link/yukkuriexosome/LauncherActivity.java'), /removeCallbacks\(launchOnTimeout\)/);
  assert.match(read('.github/workflows/deploy-pages.yml'), /- "functions\/\*\*"/);
});
