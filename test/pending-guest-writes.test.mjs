// ログイン前に押した記録を、ログイン後に残す（common.js の yePendingWrites）。
// ゲストの間は localStorage の ye_ 記録キーを増やさず、タブの sessionStorage に預かり、
// member で開き直したときに「まだ無いキーだけ」書く。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const common = readFileSync(new URL('../src/js/common.js', import.meta.url), 'utf8');
const today = readFileSync(new URL('../src/js/today.js', import.meta.url), 'utf8');

function memStorage(map) {
  return {
    get length() { return map.size; },
    key: (i) => [...map.keys()][i] ?? null,
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
  };
}

function load({ auth, tap = true, local, session, now = 1_700_000_000_000 }) {
  let signInOpened = 0;
  const appended = [];
  const context = {
    localStorage: memStorage(local),
    sessionStorage: memStorage(session),
    navigator: { userActivation: { isActive: tap } },
    document: {
      documentElement: { getAttribute: (n) => (n === 'data-auth' ? auth : null) },
      body: { appendChild: (el) => appended.push(el) },
      createElement: () => ({ style: {}, setAttribute() {}, parentNode: null }),
      addEventListener() {},
    },
    YEAuth: { openSignIn: () => { signInOpened++; } },
    Date: { now: () => now },
    setTimeout: (fn) => { fn(); return 0; },
    console,
  };
  runInNewContext(`${common}\n;this.YEStorage = YEStorage; this.pending = yePendingWrites;`, context);
  return { YEStorage: context.YEStorage, pending: context.pending, appended, signInOpened: () => signInOpened };
}

test('ゲストが押した記録は localStorage に書かず、ログインして戻ると残る', () => {
  const local = new Map();
  const session = new Map();
  const guest = load({ auth: 'guest', local, session });
  assert.equal(guest.YEStorage.set('selfcare_2026-12-20', { sleep: true }), false);
  assert.equal(guest.signInOpened(), 1);
  assert.equal([...local.keys()].some((k) => k.startsWith('ye_selfcare')), false);

  const member = load({ auth: 'member', local, session, now: 1_700_000_060_000 });
  assert.deepEqual(JSON.parse(local.get('ye_selfcare_2026-12-20')), { sleep: true });
  assert.equal(session.size, 0, '預かり分は1度書いたら消える');
  assert.equal(member.appended.length, 1, '残したことを短く知らせる');
});

test('同じ日の記録を続けて押したら、両方を合わせて預かる', () => {
  const local = new Map();
  const session = new Map();
  const guest = load({ auth: 'guest', local, session });
  guest.YEStorage.set('selfcare_2026-12-20', { sleep: true });
  guest.YEStorage.set('selfcare_2026-12-20', { skin: true });
  load({ auth: 'member', local, session });
  assert.deepEqual(JSON.parse(local.get('ye_selfcare_2026-12-20')), { sleep: true, skin: true });
});

test('端末にすでにある記録は上書きしない', () => {
  const local = new Map([['ye_selfcare_2026-12-20', JSON.stringify({ water: true })]]);
  const session = new Map();
  load({ auth: 'guest', local, session }).YEStorage.set('selfcare_2026-12-20', { sleep: true });
  const member = load({ auth: 'member', local, session });
  assert.deepEqual(JSON.parse(local.get('ye_selfcare_2026-12-20')), { water: true });
  assert.equal(member.appended.length, 0);
});

test('タップでない書き込み（ページを開いただけ）は預からない', () => {
  const local = new Map();
  const session = new Map();
  load({ auth: 'guest', tap: false, local, session }).YEStorage.set('advice_seen', 1);
  assert.equal(session.size, 0);
  load({ auth: 'member', local, session });
  assert.equal(local.has('ye_advice_seen'), false);
});

test('30分たった預かり分は捨てる', () => {
  const local = new Map();
  const session = new Map();
  load({ auth: 'guest', local, session }).YEStorage.set('sleep_2026-12-20', { hours: 7 });
  load({ auth: 'member', local, session, now: 1_700_000_000_000 + 31 * 60 * 1000 });
  assert.equal(local.has('ye_sleep_2026-12-20'), false);
});

test('ホームの「からだに合図」は押した項目を預け、ログイン後にその画面が受け取る', () => {
  const local = new Map();
  const session = new Map();
  const guest = load({ auth: 'guest', local, session });
  guest.pending.holdAction('today-care', 'sleep');
  guest.pending.holdAction('today-care', 'sleep'); // 同じものを2回押しても1つ
  guest.pending.holdAction('today-care', 'skin');
  assert.deepEqual([...guest.pending.takeActions('today-care')], [], 'ゲストのままでは渡さない');

  const member = load({ auth: 'member', local, session });
  assert.equal(member.appended.length, 0, '値の預かりが無ければ共通側では知らせない');
  assert.deepEqual([...member.pending.takeActions('today-care')], ['sleep', 'skin']);
  assert.deepEqual([...member.pending.takeActions('today-care')], [], '受け取った分は消える');
});

test('today.js がゲストの合図を預け、ログイン後につけ直す配線になっている', () => {
  assert.match(today, /yeIsGuest\(\)\) \{\s*\/\/[^\n]*\n\s*if \(typeof yePendingWrites !== 'undefined'\) yePendingWrites\.holdAction\('today-care', id\)/);
  assert.match(today, /TodayScreen\.render\(\);\s*TodayScreen\.replayPendingCare\(\);/);
  // つけるだけ（toggle で外さない）
  assert.match(today, /const add = ids\.filter\(id => !checkedItems\.has\(id\)\)/);
});
