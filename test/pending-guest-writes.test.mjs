// ログイン前に押した記録を、ログイン後に残す（common.js の yePendingWrites）。
// ゲストの間は localStorage の ye_ 記録キーを増やさず、タブの sessionStorage に預かり、
// member で開き直したときに「まだ無いキーだけ」書く。
// ★2026-12-20 から、ゲストは最初の3日間は端末に記録できる（yeGuestTrial）。預かりが働くのは
//   3日間が終わったあと。下の預かりのテストは「3日間が終わったゲスト」で見る。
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

function load({ auth, tap = true, local, session, now = 1_700_000_000_000, trialEnded = true }) {
  if (trialEnded && !local.has('ye_guest_trial_start')) local.set('ye_guest_trial_start', JSON.stringify('2000-01-01'));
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
    Date: class extends Date {
      constructor(...a) { if (a.length) super(...a); else super(now); }
      static now() { return now; }
    },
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
  local.delete('ye_guest_trial_start'); // ログイン後の流れだけを見る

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
  assert.match(today, /!yeCanRecord\(\{ start: true \}\)\) \{\s*\/\/[^\n]*\n\s*if \(typeof yePendingWrites !== 'undefined'\) yePendingWrites\.holdAction\('today-care', id\)/);
  assert.match(today, /TodayScreen\.render\(\);\s*TodayScreen\.replayPendingCare\(\);/);
  // つけるだけ（toggle で外さない）
  assert.match(today, /const add = ids\.filter\(id => !checkedItems\.has\(id\)\)/);
});

// ── ログインなしで記録できる3日間 ─────────────────────────────

function dayKey(ms) {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
const DAY = 86_400_000;
const T0 = 1_700_000_000_000;

test('3日間: ゲストがタップで記録すると端末に書け、ログインは開かない', () => {
  const local = new Map();
  const session = new Map();
  const g = load({ auth: 'guest', local, session, trialEnded: false, now: T0 });
  assert.equal(g.YEStorage.set('selfcare_x', ['sleep']), true);
  assert.equal(local.get('ye_selfcare_x'), JSON.stringify(['sleep']));
  assert.equal(JSON.parse(local.get('ye_guest_trial_start')), dayKey(T0));
  assert.equal(g.signInOpened(), 0);
  assert.equal(session.size, 0, '書けたものは預からない');
});

test('3日間: ページを開いただけ（タップなし）では始まらない', () => {
  const local = new Map();
  const g = load({ auth: 'guest', tap: false, local, session: new Map(), trialEnded: false });
  assert.equal(g.YEStorage.set('app_last_active', 'x'), false);
  assert.equal(local.has('ye_guest_trial_start'), false);
  assert.equal(local.has('ye_app_last_active'), false);
});

test('3日間: 3日目までは書け、4日目からはログインを求める（記録は消さない）', () => {
  const local = new Map([['ye_guest_trial_start', JSON.stringify(dayKey(T0))], ['ye_sleep_d1', '{"h":7}']]);
  const day3 = load({ auth: 'guest', tap: false, local, session: new Map(), trialEnded: false, now: T0 + 2 * DAY + 3600_000 });
  assert.equal(day3.YEStorage.set('sleep_d3', { h: 6 }), true);
  const day4 = load({ auth: 'guest', local, session: new Map(), trialEnded: false, now: T0 + 3 * DAY + 3600_000 });
  assert.equal(day4.YEStorage.set('sleep_d4', { h: 6 }), false);
  assert.equal(day4.signInOpened(), 1);
  assert.equal(local.get('ye_sleep_d1'), '{"h":7}');
  assert.equal(local.has('ye_sleep_d3'), true);
});

test('3日間: 端末の時計が始まりより前に戻ったら、終わった側に倒す', () => {
  const local = new Map([['ye_guest_trial_start', JSON.stringify(dayKey(T0 + 10 * DAY))]]);
  const g = load({ auth: 'guest', local, session: new Map(), trialEnded: false, now: T0 });
  assert.equal(g.YEStorage.set('sleep_x', 1), false);
});

test('3日間: 書いた記録はサーバーへ送らない（sync.js は member 限定のまま）', () => {
  const sync = readFileSync(new URL('../src/js/sync.js', import.meta.url), 'utf8');
  assert.match(sync, /if \(typeof YEAuth === 'undefined' \|\| !YEAuth\.isSignedIn\(\)\) \{\s*return Promise\.resolve\(\{ skipped: true \}\);/);
});
