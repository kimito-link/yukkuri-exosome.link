// 記録の持ち主（src/js/sync.js、2026-12-23 全アプリ点検で発見）。
// A がログインして記録 → ログアウト（記録は端末に残る）→ 同じ端末で B がログイン、のとき
// 端末の A の記録を B のアカウントへ送らない。消さずに A の預かりへ移し、A が戻ったら端末へ戻す。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const syncSrc = readFileSync(new URL('../src/js/sync.js', import.meta.url), 'utf8');

function memStorage(map) {
  return {
    get length() { return map.size; },
    key: (i) => [...map.keys()][i] ?? null,
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
  };
}

/** server: ユーザーID → { 日付: JSON文字列 } */
function load({ local, server, who }) {
  const posts = [];
  const state = { uid: who };
  const ctx = {
    window: {},
    localStorage: memStorage(local),
    YEStorage: {
      get: (k, d = null) => { const r = local.get('ye_' + k); return r ? JSON.parse(r) : d; },
      set: (k, v) => { local.set('ye_' + k, JSON.stringify(v)); return true; },
    },
    getTodayKey: () => '2026-12-23',
    YEAuth: {
      isSignedIn: () => !!state.uid,
      getUserId: () => Promise.resolve(state.uid),
      getSyncToken: () => Promise.resolve(state.uid ? 'token-' + state.uid : null),
    },
    fetch: (url, opts) => {
      const uid = opts.headers.Authorization.replace('Bearer token-', '');
      if (opts.method === 'GET') {
        return Promise.resolve({ ok: true, json: () => Promise.resolve({ ok: true, days: server[uid] || {} }) });
      }
      const body = JSON.parse(opts.body);
      posts.push({ uid, url, body });
      if (body.days) server[uid] = Object.assign(server[uid] || {}, body.days);
      return Promise.resolve({ ok: true, json: () => Promise.resolve({ ok: true }) });
    },
  };
  runInNewContext(syncSrc, ctx);
  return { YESync: ctx.window.YESync, posts, state };
}

const rec = (v) => JSON.stringify({ done: v });

test('A の記録を持ち主の印つきで送り、ログアウト後に B がログインしても B へは送らない', async () => {
  const local = new Map([['ye_selfcare_2026-12-20', rec('A1')]]);
  const server = {};

  const a = load({ local, server, who: 'user_A' });
  await a.YESync.sync();
  assert.deepEqual(Object.keys(server.user_A), ['2026-12-20']);
  assert.equal(local.get('ye_records_owner'), JSON.stringify('user_A'));

  // A がログアウトしたあとも端末に記録は残る。A は送り切る前にもう1日付けていた（未送信）。
  local.set('ye_selfcare_2026-12-21', rec('A2-unsent'));

  // B が同じ端末でログイン。B のサーバーにも1日ある。
  server.user_B = { '2026-12-01': JSON.stringify({ selfcare: { done: 'B1' } }) };
  const b = load({ local, server, who: 'user_B' });
  const res = await b.YESync.sync();

  assert.equal(res.switched, true, '持ち主が変わったので画面を描き直す合図を返す');
  assert.ok(!b.posts.some((p) => p.uid === 'user_B' && p.body.days && (p.body.days['2026-12-20'] || p.body.days['2026-12-21'])),
    'A の記録を B のアカウントへ送っていない');
  assert.equal(local.get('ye_selfcare_2026-12-20'), undefined, '画面（端末の記録）から A の分を外した');
  assert.equal(local.get('ye_selfcare_2026-12-01'), JSON.stringify({ done: 'B1' }), 'B の記録はサーバーから入った');
  const stash = JSON.parse(local.get('ye_records_stash_user_A'));
  assert.equal(stash['ye_selfcare_2026-12-21'], rec('A2-unsent'), 'A の未送信の記録は消さずに預かった');
  assert.equal(local.get('ye_records_owner'), JSON.stringify('user_B'));

  // A がまたログインすると、預かりが端末へ戻り、未送信の日が A のアカウントへ送られる。
  const a2 = load({ local, server, who: 'user_A' });
  const res2 = await a2.YESync.sync();
  assert.equal(res2.switched, true);
  assert.equal(local.get('ye_selfcare_2026-12-21'), rec('A2-unsent'));
  assert.ok(server.user_A['2026-12-21'], 'A の未送信分は A のアカウントへ届いた');
  assert.ok(!server.user_A['2026-12-01'], 'B の記録は A へ送っていない');
  assert.equal(local.has('ye_records_stash_user_A'), false, '戻し終えた預かりは片づけた');
  assert.ok(local.has('ye_records_stash_user_B'), 'B の記録は B の預かりへ移った');
});

test('ログインせずに付けた記録（印なし）は、最初にログインした人のものとして送る（今までどおり）', async () => {
  const local = new Map([['ye_sleep_2026-12-22', rec('guest')]]);
  const server = {};
  const a = load({ local, server, who: 'user_A' });
  const res = await a.YESync.sync();
  assert.equal(res.switched, false);
  assert.ok(server.user_A['2026-12-22']);
});

test('持ち主が違うあいだは、記録した直後の送信（pushToday）とパスポートの送信もしない', async () => {
  const local = new Map([
    ['ye_records_owner', JSON.stringify('user_A')],
    ['ye_selfcare_2026-12-23', rec('A-today')],
  ]);
  const server = {};
  const b = load({ local, server, who: 'user_B' });
  const r1 = await b.YESync.pushToday();
  assert.equal(r1.skipped, true);
  const r2 = await b.YESync.pushHubSummary();
  assert.equal(r2.skipped, true);
  assert.equal(b.posts.length, 0);
});

test('預かりに書けない（容量不足）ときは、端末の記録を外さず送受信もしない', async () => {
  const map = new Map([
    ['ye_records_owner', JSON.stringify('user_A')],
    ['ye_selfcare_2026-12-20', rec('A1')],
  ]);
  const storage = memStorage(map);
  const origSet = storage.setItem;
  storage.setItem = (k, v) => { if (k.startsWith('ye_records_stash_')) throw new Error('QuotaExceeded'); origSet(k, v); };
  const server = {};
  const posts = [];
  const ctx = {
    window: {}, localStorage: storage,
    YEStorage: { get: () => null, set: () => true },
    getTodayKey: () => '2026-12-23',
    YEAuth: { isSignedIn: () => true, getUserId: () => Promise.resolve('user_B'), getSyncToken: () => Promise.resolve('t') },
    fetch: (u, o) => { posts.push(o); return Promise.resolve({ ok: true, json: () => Promise.resolve({ ok: true, days: {} }) }); },
  };
  runInNewContext(syncSrc, ctx);
  const res = await ctx.window.YESync.sync();
  assert.equal(res.skipped, true);
  assert.equal(map.get('ye_selfcare_2026-12-20'), rec('A1'), '記録は残っている');
  assert.equal(map.get('ye_records_owner'), JSON.stringify('user_A'), '持ち主の印も変えていない');
  assert.equal(posts.length, 0);
});
