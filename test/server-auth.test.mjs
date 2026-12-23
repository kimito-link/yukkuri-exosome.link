// ログイン中かをサーバーの答えで決める部品（auth-state.mjs）と、その配線の検査。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { resolveAuthState, nextAuthState, authView, AUTH } from '../src/js/auth-state.mjs';

const ok = (body) => async () => ({ status: 200, json: async () => body });

test('先頭に auth-state: canonical の印がある', () => {
  assert.match(readFileSync('src/js/auth-state.mjs', 'utf8'), /^\/\/ auth-state: canonical/);
});

test('200 で人が返ればログイン中', async () => {
  const r = await resolveAuthState({ fetchMe: ok({ user: { id: 'u1' } }) });
  assert.equal(r.status, AUTH.SIGNED_IN);
});

test('401/403 だけがゲスト', async () => {
  for (const status of [401, 403]) {
    const r = await resolveAuthState({ fetchMe: async () => ({ status }) });
    assert.equal(r.status, AUTH.SIGNED_OUT);
    assert.equal(authView(r).showGuestCta, true);
  }
});

test('通信失敗・5xx・404・時間切れは unknown でゲストの入口を出さない', async () => {
  const cases = [
    async () => { throw new Error('offline'); },
    async () => ({ status: 503 }),
    async () => ({ status: 404 }),
    () => new Promise(() => {}),
  ];
  for (const fetchMe of cases) {
    const r = await resolveAuthState({ fetchMe, timeoutMs: 20 });
    assert.equal(r.status, AUTH.UNKNOWN);
    assert.equal(authView(r).showGuestCta, false);
  }
});

test('unknown のとき前のログイン中を消さない', () => {
  const prev = { status: AUTH.SIGNED_IN, user: { id: 'u1' } };
  assert.equal(nextAuthState(prev, { status: AUTH.UNKNOWN, user: null }), prev);
});

test('全ページで server-auth.js が auth-mode.js より前に読まれる', () => {
  const walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? walk(join(d, e.name)) : e.name === 'index.html' ? [join(d, e.name)] : []);
  for (const f of walk('src')) {
    const t = readFileSync(f, 'utf8');
    const a = t.indexOf('js/auth-mode.js');
    if (a < 0) continue;
    const b = t.indexOf('js/server-auth.js');
    assert.ok(b >= 0 && b < a, `${f}: server-auth.js が auth-mode.js の前に無い`);
  }
});
