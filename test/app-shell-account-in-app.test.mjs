// アプリの中では kimito.link へのリンクでアカウントを管理させない（2026-12-23）。
// kimito.link は allowNavigation にあるので同じ窓で開くとアプリ内で本家が開いて戻れず、
// target=_blank だと Safari に出る。アプリでは Clerk の画面をアプリ内で開く。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

test('ヘッダーの「マイページ」（本家への導線）はアプリの中では置かない', () => {
    const app = read('src/js/app.js');
    assert.match(app, /\$\{yeIsAppShell\(\) \? '' : `<span class="member-only app-brand__dashboard-link" data-kimito-dashboard-link/);
});

test('マイページの「アカウントの管理」はアプリの中では Clerk の画面を開く', () => {
    const me = read('src/js/me.js');
    assert.match(me, /const inAppShell = typeof yeIsAppShell === 'function' && yeIsAppShell\(\);/);
    assert.match(me, /\$\{inAppShell \? `[\s\S]*?id="account-manage"[\s\S]*?` : `[\s\S]*?kimito\.link\/dashboard\//);
    assert.match(me, /YEAuth\.openUserProfile\(\)/);
    const auth = read('src/js/auth.js');
    assert.match(auth, /openUserProfile: openUserProfile/);
    assert.match(auth, /Clerk\.openUserProfile\(\)/);
});
