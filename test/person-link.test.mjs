// 人の表示（りんく 2026-12-23「人を出すところは全部、アイコン・アカウント名・@ID・フォロワー数をセットで出す。
// 押すと、その人のアカウントに直接飛べるようにする」）。部品 src/js/person-link.js と、リポ全体の見張り。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { personDisplayReport } from '../scripts/check-person-display.mjs';

const require = createRequire(import.meta.url);
const { xProfileHref, personCard, formatFollowers, detectShell } = require('../src/js/person-link.js');

test('X のプロフィールの URL は x.com だけ。Capacitor の Android だけ X アプリへ渡す', () => {
    assert.equal(xProfileHref('@kimito_link'), 'https://x.com/kimito_link');
    assert.equal(xProfileHref('kimito_link', 'capacitor-ios'), 'https://x.com/kimito_link');
    assert.equal(xProfileHref('kimito_link', 'capacitor-android'), 'twitter://user?screen_name=kimito_link');
    assert.equal(xProfileHref('bad name'), null);
    assert.equal(xProfileHref(''), null);
});

test('殻の判定: Capacitor が無ければ Web（Android は TWA なので Web）', () => {
    assert.equal(detectShell({}), 'web');
    assert.equal(detectShell({ Capacitor: { getPlatform: () => 'ios' } }), 'capacitor-ios');
});

test('4つそろう人は missing が空。フォロワー数が分からない人は数を作らない', () => {
    const full = personCard({ iconUrl: 'https://pbs.twimg.com/a.jpg', name: 'りんく', username: 'kimito_link', followers: 1520 });
    assert.deepEqual(full.missing, []);
    assert.equal(full.followersLabel, 'フォロワー 1,520人');
    assert.equal(full.handleLabel, '@kimito_link');
    assert.equal(full.href, 'https://x.com/kimito_link');

    const noCount = personCard({ iconUrl: 'https://pbs.twimg.com/a.jpg', name: 'りんく', username: 'kimito_link', followers: null });
    assert.equal(noCount.followersLabel, null);
    assert.deepEqual(noCount.missing, ['followersLabel']);
    assert.equal(formatFollowers(0), 'フォロワー 0人');
    assert.equal(formatFollowers(undefined), null);
    assert.equal(formatFollowers(23456), 'フォロワー 2.3万人');
});

test('マイページの自分の札: 押すと kimito.link のページ・無ければ本人に「ページを作る」・数が無ければ「フォロワー未取得」', () => {
    const me = fs.readFileSync(new URL('../src/js/me.js', import.meta.url), 'utf8');
    assert.match(me, /function renderMePerson\(user\)/);
    assert.match(me, /PL\.personCard\(/);
    assert.match(me, /card\.handleLabel/);
    assert.match(me, /page\.state === 'public'/, '公開ページのときだけ札をリンクにする');
    assert.doesNotMatch(me, /card\.href/, 'いきなり X へは飛ばさない');
    assert.match(me, /'フォロワー未取得'/);
    assert.match(me, /kimito\.link でページを作る/);
    const html = fs.readFileSync(new URL('../src/me/index.html', import.meta.url), 'utf8');
    assert.ok(html.indexOf('js/person-link.js') < html.indexOf('js/me.js'), 'person-link.js を me.js より先に読む');
    assert.ok(html.indexOf('js/kimito-passport.js') < html.indexOf('js/me.js'), 'フォロワー数とページを読む kimito-passport.js も me.js より先に読む');
    const auth = fs.readFileSync(new URL('../src/js/auth.js', import.meta.url), 'utf8');
    assert.match(auth, /xUsername: xUsernameOf\(u\)/);
    assert.match(auth, /KP\.resolve\(\{ isLoaded: true, user: u \}, \{ part: 'page' \}\)/, 'フォロワー数とページは本家と同じ読み方');
});

test('リポ全体: X のプロフィールの URL を部品の外で組んでいない（check-person-display）', () => {
    const r = personDisplayReport(fileURLToPath(new URL('..', import.meta.url)));
    assert.equal(r.status, 'ok', r.detail);
});
