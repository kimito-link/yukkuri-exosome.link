// シリーズの仲間をさがす（X 風のアカウント検索）。
// 打つ前の「最近の検索」は端末だけ・消せる。候補は無料の出どころだけ（有料の X Search は呼ばない）。
// 公開ページが無い人は返さない。押した先は kimito.link のページ（X へ直接飛ばさない）。用語集の検索は残す。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const H = require('../src/js/x-account-search-history.js');
const F = await import('../functions/api/kimito-public-person.js');

function fakeStorage() {
  const m = new Map();
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => { m.set(k, String(v)); },
    removeItem: (k) => { m.delete(k); },
  };
}

test('最近見た人・最近の検索語を覚え、同じ人は先頭へ、消すで全部消える', () => {
  globalThis.localStorage = fakeStorage();
  H.rememberRecentPerson({ username: '@yukkurikonta', name: 'こん太', profileImage: 'https://pbs.twimg.com/a.jpg' });
  H.rememberRecentPerson({ username: 'yukkurilink', name: 'ゆっくりりんく' });
  H.rememberRecentPerson({ username: 'yukkurikonta', name: 'こん太' });
  assert.deepEqual(H.loadRecentPeople().map((p) => p.username), ['yukkurikonta', 'yukkurilink']);
  H.rememberRecentQuery('@yukkuri');
  H.rememberRecentQuery('こん太');
  H.rememberRecentQuery('yukkuri');
  assert.deepEqual(H.loadRecentQueries().map((q) => q.text), ['yukkuri', 'こん太']);
  H.forgetRecentPeople(['YUKKURILINK']);
  assert.deepEqual(H.loadRecentPeople().map((p) => p.username), ['yukkurikonta']);
  H.clearRecentSearchHistory();
  assert.deepEqual(H.loadRecentPeople(), []);
  assert.deepEqual(H.loadRecentQueries(), []);
});

test('公開ページの HTML から表示名と写真を読む', async () => {
  const html = '<meta property="og:title" content="こん太 (@yukkurikonta) | kimito.link">'
    + '<script type="application/ld+json">{"@type":"Person","name":"こん太","alternateName":"@yukkurikonta","url":"https://kimito.link/yukkurikonta/","image":"https://pbs.twimg.com/profile_images/1/a_400x400.jpg"}</script>';
  assert.deepEqual(F.parsePublicPersonHtml(html, 'yukkurikonta'), {
    username: 'yukkurikonta',
    name: 'こん太',
    profileImage: 'https://pbs.twimg.com/profile_images/1/a_400x400.jpg',
  });
  assert.equal(F.parsePublicPersonHtml(html, 'someoneelse'), null);
  assert.deepEqual(F.parseNames('@YukkuriLink, bad name,, yukkurikonta'), ['yukkurilink', 'yukkurikonta']);
});

test('公開ページが無い人は読まない・返さない', async () => {
  const fetched = [];
  const fake = async (url) => {
    fetched.push(url);
    if (url.startsWith('https://kimito.link/api/public-page/exists')) {
      return { ok: true, json: async () => ({ pages: { yukkurikonta: true, hidden_person: false } }) };
    }
    return { ok: true, text: async () => '<meta property="og:title" content="こん太 (@yukkurikonta) | kimito.link">' };
  };
  const people = await F.lookupPublicPeople(['yukkurikonta', 'hidden_person', 'unknown_x'], fake);
  assert.deepEqual(Object.keys(people.people), ['yukkurikonta']);
  assert.deepEqual(people.open, ['yukkurikonta']);
  assert.deepEqual(people.checked.sort(), ['hidden_person', 'yukkurikonta']);
  assert.ok(!fetched.some((u) => u.includes('/hidden_person/')));
  assert.ok(!fetched.some((u) => u.includes('/unknown_x/')));
});

test('画面: 入口はわたし、共通の上の帯と下のタブ、押した先は kimito.link、有料の X 検索を呼ばない', () => {
  const page = fs.readFileSync(new URL('../src/people/index.html', import.meta.url), 'utf8');
  const js = fs.readFileSync(new URL('../src/js/people-search.js', import.meta.url), 'utf8');
  const fn = fs.readFileSync(new URL('../functions/api/kimito-public-person.js', import.meta.url), 'utf8');
  const me = fs.readFileSync(new URL('../src/js/me.js', import.meta.url), 'utf8');
  assert.match(page, /injectAppShell\('me', 1\)/);
  assert.match(page, /noindex/);
  assert.match(page, /最近の検索|people-search-panel/);
  assert.match(me, /href="\.\.\/people\/"/);
  assert.match(js, /最近の検索/);
  assert.match(js, /消す/);
  assert.match(js, /kimitoProfileHref/);
  assert.match(js, /kimito-public-person/);
  for (const src of [js, fn]) {
    assert.doesNotMatch(src, /api\.x\.com|api\.twitter\.com|\/2\/users\/search|api\/x-api/);
    assert.doesNotMatch(src, /x\.com\/['"]?\s*\+/);
  }
});

test('用語集の検索は残っている', () => {
  const g = fs.readFileSync(new URL('../src/glossary/index.html', import.meta.url), 'utf8');
  const gj = fs.readFileSync(new URL('../src/js/glossary.js', import.meta.url), 'utf8');
  assert.match(g, /id="glossary-search"/);
  assert.match(gj, /currentSearch = e\.target\.value/);
});

test('最近見た人のフォロワー数は 0 以上の整数だけ覚え、それ以外は null にする', () => {
  globalThis.localStorage = fakeStorage();
  H.rememberRecentPerson({ username: 'streamerfunch', name: '君斗りんく', followersCount: 1234.9 });
  H.rememberRecentPerson({ username: 'yukkurikonta', name: 'こん太', followersCount: -5 });
  H.rememberRecentPerson({ username: 'tanunee_yukkuri', name: 'たぬ姉' });
  const list = H.loadRecentPeople();
  assert.equal(list.find((p) => p.username === 'streamerfunch')?.followersCount, 1234);
  assert.equal(list.find((p) => p.username === 'yukkurikonta')?.followersCount, null);
  assert.equal(list.find((p) => p.username === 'tanunee_yukkuri')?.followersCount, null);
});

test('部分一致検索: kimito.link の公開検索受け口を使い、フォロワー数と失敗案内を出し、Clerk の鍵は置かない', () => {
  const js = fs.readFileSync(new URL('../src/js/people-search.js', import.meta.url), 'utf8');
  assert.match(js, /https:\/\/kimito\.link\/api\/public-page\/search/);
  assert.match(js, /formatFollowers\(cleanFollowersCount\(p\.followersCount\)\)/);
  assert.match(js, /候補を読み込めませんでした/);
  assert.doesNotMatch(js, /CLERK_SECRET_KEY|sk_live_|sk_test_/);
});


test('同じ人をフォロワー数なしで覚え直しても、保存済みのフォロワー数は消さない', () => {
  globalThis.localStorage = fakeStorage();
  H.rememberRecentPerson({ username: 'streamerfunch', name: '君斗りんく', followersCount: 1234 });
  H.rememberRecentPerson({ username: 'streamerfunch', name: '君斗りんく', followersCount: null });
  assert.equal(H.loadRecentPeople()[0]?.followersCount, 1234);
});


test('公開検索が通信失敗・上限のときは、完全一致の写しへ回さず「読み込めませんでした」を出す（404 のときだけ回す）', () => {
  const js = fs.readFileSync(new URL('../src/js/people-search.js', import.meta.url), 'utf8');
  assert.match(js, /var canExactFallback = res\.status === 'not_found' &&/);
});

test('さがす画面は kimito-person-core.js を person-link.js より先に読む（無いと person-link が止まり検索が動かない。2026-12-29）', () => {
    const html = fs.readFileSync(new URL('../src/people/index.html', import.meta.url), 'utf8');
    const core = html.indexOf('js/kimito-person-core.js');
    const link = html.indexOf('js/person-link.js');
    assert.ok(core !== -1 && link !== -1 && core < link);
});
