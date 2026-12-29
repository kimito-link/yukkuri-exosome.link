// 2026-12-29: iOS 0.2.2 は殻が版を教えられず、最新版なのに「0.2.0 以前 → 0.2.2」と案内が出た。
// app-update.js が SignInWithApple の部品の有無で 0.2.2 以上と見分けることを確かめる。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const SRC = readFileSync(new URL('../src/js/app-update.js', import.meta.url), 'utf8');

function run({ capacitor, preset = {} }) {
  const store = new Map(Object.entries(preset));
  const appended = [];
  const sessionStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  };
  const document = {
    currentScript: { src: 'https://exosome.kimito.link/js/app-update.js' },
    referrer: '',
    createElement: () => ({}),
    head: { appendChild: (el) => appended.push(el) },
    addEventListener: () => {},
  };
  const window = { Capacitor: capacitor };
  const sandbox = {
    window, document, sessionStorage,
    location: { search: '', pathname: '/me/', hash: '', href: 'https://exosome.kimito.link/me/' },
    history: { replaceState() {} },
    navigator: {},
    fetch: () => Promise.resolve({ ok: false }),
    URLSearchParams, URL,
  };
  sandbox.window = Object.assign(window, sandbox);
  vm.createContext(sandbox);
  vm.runInContext(SRC, sandbox);
  return { store, appended };
}

const ios = (plugins) => ({
  isNativePlatform: () => true,
  getPlatform: () => 'ios',
  isPluginAvailable: (name) => plugins.includes(name),
});

test('ログイン用シートの部品がある iOS（0.2.2）は 0.2.2 とみなす', () => {
  const { store } = run({ capacitor: ios(['SignInWithApple', 'SplashScreen']) });
  assert.equal(store.get('ye_shell'), 'ios');
  assert.equal(store.get('ye_shell_ver'), '0.2.2');
  // 横スワイプで戻れるのは YeBridgeViewController が効く版だけ。0.2.2 では入れない
  assert.equal(store.has('ye_shell_back'), false);
});

test('部品の無い古い iOS（0.2.0・0.2.1）は分からないまま（0.2.0 以前の扱い）', () => {
  const { store } = run({ capacitor: ios(['SplashScreen']) });
  assert.equal(store.has('ye_shell_ver'), false);
});

test('殻が版を教えたときは、そちらを使う', () => {
  const { store } = run({ capacitor: ios(['SignInWithApple']), preset: { ye_shell: 'ios', ye_shell_ver: '0.2.3' } });
  assert.equal(store.get('ye_shell_ver'), '0.2.3');
});

test('Web では何も入れない', () => {
  const { store } = run({ capacitor: undefined });
  assert.equal(store.size, 0);
});
