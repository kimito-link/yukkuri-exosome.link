// iOS アプリの「Xで続ける」をアプリ内のログイン用シートで通す（src/js/native-x-sheet.js）。
// ★2026-12-24 確定: WKWebView の中の X ログインは、X の「Google でログイン」で Safari に飛ばされ真っ白に止まる。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import vm from 'node:vm';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(ROOT, p), 'utf8');
const STATE = 'AbCdEfGhIjKlMnOpQrStUv';

function load(extra = {}) {
  const ctx = { console, URLSearchParams, Promise, crypto: globalThis.crypto, btoa, ...extra };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(read('src/js/native-x-sheet.js'), ctx);
  return ctx.ExosomeNativeXSheet;
}

function cap({ platform = 'ios', plugin = true, instance = {} } = {}) {
  return {
    isNativePlatform: () => true,
    getPlatform: () => platform,
    isPluginAvailable: (n) => plugin && n === 'SignInWithApple',
    Plugins: plugin ? { SignInWithApple: instance } : {},
  };
}

function clerk() {
  const calls = { create: [], setActive: [] };
  return {
    calls,
    client: { signIn: { create(p) { calls.create.push(p); return Promise.resolve({ status: 'complete', createdSessionId: 'sess_1' }); } } },
    setActive(p) { calls.setActive.push(p); return Promise.resolve(); },
  };
}

test('使うのは iOS アプリで、シートの部品が入っている版だけ（Android は TWA なので対象外）', () => {
  assert.equal(load({ Capacitor: cap() }).isAvailable(), true);
  assert.equal(load({}).isAvailable(), false, 'ウェブ');
  assert.equal(load({ Capacitor: cap({ platform: 'android' }) }).isAvailable(), false, 'Android');
  assert.equal(load({ Capacitor: cap({ plugin: false }) }).isAvailable(), false, '部品の無い古い版');
});

test('kimito.link の入口を、エクソソームだと伝えて開き、戻った ticket でセッションを確定する', async () => {
  const opened = [];
  const instance = { webAuth: (o) => { opened.push(o); return Promise.resolve({ url: `com.kimito.link.yukkuriexosome://callback?ticket=tkt&state=${STATE}` }); } };
  const api = load({ Capacitor: cap({ instance }) });
  const c = clerk();
  const result = await api.signIn(() => Promise.resolve(c), { state: STATE });
  assert.equal(result.kind, 'signed-in');
  assert.equal(opened[0].callbackScheme, 'com.kimito.link.yukkuriexosome');
  assert.equal(opened[0].url, `https://kimito.link/native-x/start/?state=${STATE}&auto=x&app=exosome`);
  assert.equal(c.calls.create[0].strategy, 'ticket');
  assert.equal(c.calls.create[0].ticket, 'tkt');
  assert.equal(c.calls.setActive[0].session, 'sess_1');
});

test('state が違えば ticket を使わない。閉じただけならキャンセル', async () => {
  const bad = load({ Capacitor: cap({ instance: { webAuth: () => Promise.resolve({ url: 'com.kimito.link.yukkuriexosome://callback?ticket=t&state=other' }) } }) });
  const c = clerk();
  assert.equal((await bad.signIn(() => Promise.resolve(c), { state: STATE })).kind, 'failed');
  assert.equal(c.calls.create.length, 0);
  const closed = load({ Capacitor: cap({ instance: { webAuth: () => Promise.reject(new Error('com.apple.AuthenticationServices.WebAuthenticationSession 1: キャンセル')) } }) });
  assert.equal((await closed.signIn(() => Promise.resolve(clerk()), { state: STATE })).kind, 'cancelled');
});

test('ログイン画面で「Xで続ける」だけを横取りする', () => {
  const listeners = [];
  const doc = { addEventListener: (_t, fn) => listeners.push(fn), removeEventListener() {} };
  const api = load({ Capacitor: cap({ instance: { webAuth: () => new Promise(() => {}) } }), document: doc });
  api.attachInterceptor(() => Promise.resolve(clerk()), { onSignedIn() {}, onFailed() {} });
  const click = (cls) => {
    let prevented = false;
    listeners[0]({ target: { closest: (s) => (s.includes(cls) ? {} : null) }, preventDefault() { prevented = true; }, stopPropagation() {} });
    return prevented;
  };
  assert.equal(click('__apple'), false, 'Apple は Clerk の画面のまま');
  assert.equal(click('__x'), true, 'X はシートへ');
});

test('auth.js は iOS アプリでログイン画面を開くときに部品を読み、iOS 版の組み立てでシートの部品を入れる', () => {
  const auth = read('src/js/auth.js');
  assert.match(auth, /attachNativeXSheet\(\)\]\)/);
  assert.match(auth, /native-x-sheet\.js/);
  const yml = read('.github/workflows/ios-appstore-release.yml');
  assert.match(yml, /@capacitor-community\/apple-sign-in@7\.1\.0/);
  assert.ok(yml.indexOf('patch-apple-sign-in-spm.mjs') < yml.indexOf('npx cap add ios'), 'cap add ios より前に差し替える');
});

test('Google もシートで開く。auto=x を付けず kimito.link のログイン画面ごと（2026-12-25）', async () => {
  const opened = [];
  const instance = { webAuth: (o) => { opened.push(o); return Promise.resolve({ url: `com.kimito.link.yukkuriexosome://callback?ticket=tkt&state=${STATE}` }); } };
  const api = load({ Capacitor: cap({ instance }) });
  const result = await api.signIn(() => Promise.resolve(clerk()), { state: STATE, autoX: false });
  assert.equal(result.kind, 'signed-in');
  assert.equal(opened[0].url, `https://kimito.link/native-x/start/?state=${STATE}&app=exosome`);
  assert.ok(api.findGoogleButton({ closest: (s) => (s.includes('__google') ? {} : null) }));
  assert.equal(api.findGoogleButton({ closest: () => null }), null);
  assert.match(read('src/js/native-x-sheet.js'), /signIn\(loadClerk, google \? \{ autoX: false \} : undefined\)/);
});
