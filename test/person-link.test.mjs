// 人の表示（りんく 2026-12-23 20:07 JST、kimito.link シリーズ共通）: 「押すと、その人の kimito.link のプロフィールページを開く。
// いきなり X へは飛ばさない。…フォロワー数が無いときは『フォロワー未取得』と出す」。部品 src/js/person-link.js と、リポ全体の見張り。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { personDisplayReport } from '../scripts/check-person-display.mjs';

const require = createRequire(import.meta.url);
const { xProfileHref, personCard, formatFollowers, detectShell, kimitoProfileHref, DEMO_PEOPLE, DEMO_BADGE, isDemoUsername, fetchKimitoPages } = require('../src/js/person-link.js');

test('kimito.link のページは小文字・末尾 /。X の URL は x.com だけ（Capacitor の Android だけ X アプリ）', () => {
    assert.equal(kimitoProfileHref('@Kimito_Link'), 'https://kimito.link/kimito_link/'); // 共通の決まり（kimito-person-core）で末尾 / が付く
    assert.equal(xProfileHref('kimito_link'), 'https://x.com/kimito_link');
    assert.equal(xProfileHref('kimito_link', 'capacitor-android'), 'twitter://user?screen_name=kimito_link');
    assert.equal(xProfileHref('bad name'), null);
});

test('殻の判定: Capacitor が無ければ Web（Android は TWA なので Web）', () => {
    assert.equal(detectShell({}), 'web');
    assert.equal(detectShell({ Capacitor: { getPlatform: () => 'ios' } }), 'capacitor-ios');
});

test('自分の札: ページがあれば kimito.link、無ければ押せずに「ページを作る」。X へは行かない', () => {
    const base = { iconUrl: 'https://pbs.twimg.com/a.jpg', name: 'りんく', username: 'kimito_link', followers: 1520, isSelf: true };
    const has = personCard({ ...base, hasKimitoPage: true });
    assert.deepEqual(has.missing, []);
    assert.equal(has.href, 'https://kimito.link/kimito_link/');
    assert.equal(has.createPage, false);
    const none = personCard({ ...base, hasKimitoPage: false });
    assert.equal(none.clickable, false);
    assert.equal(none.createPage, true);
});

test('フォロワー数は作らない。無いときは「フォロワー未取得」', () => {
    assert.equal(formatFollowers(0), 'フォロワー 0人');
    assert.equal(formatFollowers(undefined), 'フォロワー未取得');
    assert.equal(formatFollowers(23456), 'フォロワー 2.3万人');
});

test('見本はゆっくり3人だけ・【デモ】付き', () => {
    assert.deepEqual(DEMO_PEOPLE.map((p) => p.username), ['yukkurilink', 'yukkurikonta', 'yukkuritanunee']);
    assert.equal(DEMO_BADGE, '【デモ】');
    assert.equal(isDemoUsername('someone'), false);
});

test('公開ページの有無は1回で聞き、聞けなければ分からないまま', async () => {
    const m = await fetchKimitoPages(['Kimito_Link'], async () => ({ ok: true, json: async () => ({ pages: { kimito_link: true } }) }));
    assert.equal(m.get('kimito_link'), true);
    const down = await fetchKimitoPages(['kimito_link'], async () => { throw new Error('offline'); });
    assert.equal(down.size, 0);
});

test('マイページの自分の札は部品で組み、@ID・フォロワー数を出し、行き先を kimito.link にする', () => {
    const me = fs.readFileSync(new URL('../src/js/me.js', import.meta.url), 'utf8');
    assert.match(me, /function renderMePerson\(user\)/);
    assert.match(me, /PL\.personCard\(/);
    assert.match(me, /isSelf: true/);
    assert.match(me, /card\.createPage/);
    assert.match(me, /PL\.fetchKimitoPages\(/);
    assert.match(me, /card\.handleLabel/);
    assert.match(me, /followers\.textContent = card\.followersLabel/, '数が無くても「フォロワー未取得」を出す');
    assert.doesNotMatch(me, /xProfileHref/, '自分の札から X へ直接飛ばさない');
    const html = fs.readFileSync(new URL('../src/me/index.html', import.meta.url), 'utf8');
    assert.ok(html.indexOf('js/person-link.js') < html.indexOf('js/me.js'), 'person-link.js を me.js より先に読む');
    assert.ok(html.indexOf('js/kimito-passport.js') < html.indexOf('js/me.js'), 'フォロワー数を読む kimito-passport.js も me.js より先に読む');
    const auth = fs.readFileSync(new URL('../src/js/auth.js', import.meta.url), 'utf8');
    assert.match(auth, /xUsername: xUsernameOf\(u\)/);
    assert.match(auth, /imageUrl: xImageUrlOf\(u\) \|\| u\.imageUrl/, 'アイコンは X 連携の方を先に（Clerk.user.imageUrl は 48px の写しで大きくできない。2026-12-29）');
    assert.match(auth, /readFollowers\(u\.publicMetadata\)/, 'フォロワー数は本家が残した数だけ読む');
});

test('リポ全体: 部品は今の版で、X のプロフィールの URL を部品の外で組んでいない（check-person-display）', () => {
    const r = personDisplayReport(fileURLToPath(new URL('..', import.meta.url)));
    assert.equal(r.status, 'ok', r.detail);
});

test('アイコンは大きい版（2026-12-29 iPhone「わたし」の丸がピンボケ: X の 48px を拡大していた）', () => {
    const x = 'https://pbs.twimg.com/profile_images/123/abc_normal.jpg';
    const clerk = 'https://img.clerk.com/' + Buffer.from(JSON.stringify({ type: 'proxy', src: x })).toString('base64url');
    const card = personCard({ iconUrl: clerk, name: 'A', username: 'abc', followers: 1 });
    assert.equal(card.iconUrl, 'https://pbs.twimg.com/profile_images/123/abc_400x400.jpg');
    assert.equal(personCard({ iconUrl: 'https://example.com/a.png', name: 'A', username: 'abc' }).iconUrl, 'https://example.com/a.png');
});
