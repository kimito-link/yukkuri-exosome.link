// Web（ブラウザ）のトップで「ようこそ」を自動で出さない。アプリの初回だけ。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const src = fs.readFileSync(new URL('../src/js/onboarding.js', import.meta.url), 'utf8');

function run(isShell) {
  let shown = 0;
  const ctx = {
    YEStorage: { get: () => false, set() {}, remove() {} },
    yeIsAppShell: () => isShell,
    getBasePath: () => '',
    setTimeout: (fn) => { fn(); },
    document: {}, window: {},
  };
  vm.createContext(ctx);
  vm.runInContext(src + '\nshowOnboarding = () => { __shown(); };', ctx);
  ctx.__shown = () => { shown++; };
  const r = ctx.autoShowOnboardingIfNeeded(0);
  return { r, shown };
}

test('ブラウザの Web では自動表示しない', () => {
  assert.deepEqual(run(false), { r: false, shown: 0 });
});
test('アプリでは初回に表示する', () => {
  assert.deepEqual(run(true), { r: true, shown: 1 });
});
