// アプリ（殻）の更新案内（src/js/app-store-update.js）。りんくの全アプリ共通ルール（2026-12-22）。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
const U = require('../src/js/app-store-update.js');
const CORE_SRC = readFileSync(new URL('../src/js/kimito-app-update-core.js', import.meta.url), 'utf8');
const conf = JSON.parse(readFileSync(new URL('../src/app-update.json', import.meta.url), 'utf8'));
const withNote = { ...conf, releases: [{ version: '0.2.2', note: '記録の画面が軽くなりました。' }] };

test('iOS: 殻が教えた版より App Store の公開版が新しければ一言つきで出す', () => {
  assert.deepEqual(U.decideWithoutPlugin('ios', '0.2.1', '0.2.2', withNote, null), {
    kind: 'optional', dismissKey: 'ios:0.2.2', note: '記録の画面が軽くなりました。', legacy: true,
    currentVersion: '0.2.1', storeVersion: '0.2.2',
  });
});

test('最新版・審査中（公開版がまだ古い）・確認失敗では出さない', () => {
  assert.equal(U.decideWithoutPlugin('ios', '0.2.2', '0.2.2', conf, null), null);
  assert.equal(U.decideWithoutPlugin('ios', '0.2.2', '0.2.1', conf, null), null);
  assert.equal(U.decideWithoutPlugin('ios', '0.2.1', null, conf, null), null);
});

test('版を教えない古い殻は legacyMaxVersion（OS ごと）以下とみなす', () => {
  assert.ok(U.decideWithoutPlugin('ios', null, '0.2.1', conf, null)); // iOS は 0.2.0 まで
  assert.equal(U.decideWithoutPlugin('android', null, '0.2.1', conf, null), null); // Android は 0.2.1 まで
  assert.ok(U.decideWithoutPlugin('android', null, '0.2.2', conf, null));
});

test('「あとで」で閉じた版は出さない', () => {
  assert.equal(U.decideWithoutPlugin('ios', '0.2.1', '0.2.2', conf, 'ios:0.2.2'), null);
});

test('設定: 更新必須は入れず、Android の公開版は Play を確かめるまで空', () => {
  assert.deepEqual(conf.minimumVersion, { ios: null, android: null });
  assert.equal(conf.androidLiveVersion, null);
});

test('TWA は起動 URL で殻の版を教える', () => {
  const gradle = readFileSync(new URL('../android-twa/app/build.gradle', import.meta.url), 'utf8');
  assert.match(gradle, /\?ye_shell=android&ye_shell_ver=" \+ versionName/);
});

test('app-update.js が kimito.link の窓口で App Store の公開版を見る', () => {
  const js = readFileSync(new URL('../src/js/app-update.js', import.meta.url), 'utf8');
  assert.match(js, /https:\/\/kimito\.link\/api\/app-version\/store\/\?app=exosome/);
  assert.match(js, /market:\/\/details\?id=com\.kimito\.link\.yukkuriexosome/);
});

test('ふだんの案内は右上のアイコン＋赤いバッジ（2026-12-25 りんく、全アプリ共通の形）', () => {
  const src = readFileSync(new URL('../src/js/app-store-update.js', import.meta.url), 'utf8');
  assert.match(src, /'のバージョンアップしてください'/);
  assert.equal(typeof U.renderBadge, 'function');
  const js = readFileSync(new URL('../src/js/app-update.js', import.meta.url), 'utf8');
  assert.match(js, /badge: \{ host: '\.app-brand', before: '\.app-brand__account', appName: 'ゆっくりエクソソーム' \}/);
});

test('「何が良くなったか」の一言に打ち間違いの括弧を残さない', () => {
  for (const r of conf.releases) assert.doesNotMatch(r.note, /（。|\(。/);
});

// 更新案内の「右上のアイコン＋赤いバッジ」（src/js/app-store-update.js の opts.badge）を、小さな偽の DOM で動かして確かめる。
// 2026-12-25 りんく: 全アプリでそろえる形。見本はココナラのアプリ右上の「やることリスト」。

const SRC = readFileSync(new URL('../src/js/app-store-update.js', import.meta.url), 'utf8');

class El {
  constructor(tag, doc) { this.tagName = tag; this.doc = doc; this.children = []; this.parent = null; this.attrs = {}; this.style = {}; this.listeners = {}; this.hidden = false; this.textContent = ''; this.disabled = false; this.id = ''; }
  set cssText(v) { this.style.cssText = v; }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
  appendChild(c) { c.parent = this; this.children.push(c); return c; }
  insertBefore(c, ref) { c.parent = this; const i = ref ? this.children.indexOf(ref) : -1; if (i < 0) this.children.push(c); else this.children.splice(i, 0, c); return c; }
  remove() { if (this.parent) this.parent.children = this.parent.children.filter((x) => x !== this); this.parent = null; }
  contains(x) { for (let n = x; n; n = n.parent) if (n === this) return true; return false; }
  addEventListener(t, f) { (this.listeners[t] ||= []).push(f); }
  removeEventListener(t, f) { this.listeners[t] = (this.listeners[t] || []).filter((g) => g !== f); }
  fire(t, e = {}) { for (const f of [...(this.listeners[t] || [])]) f({ target: this, ...e }); }
  focus() {}
  getBoundingClientRect() { return { bottom: 50 }; }
  all() { return [this, ...this.children.flatMap((c) => c.all())]; }
  querySelector(sel) { return this.all().slice(1).find((e) => matches(e, sel)) || null; }
  text() { return [this.textContent, ...this.children.map((c) => c.text())].join(''); }
}
function matches(e, sel) {
  if (sel.startsWith('#')) return e.id === sel.slice(1);
  if (sel.startsWith('.')) return (e.attrs.class || '').split(' ').includes(sel.slice(1));
  return false;
}

function setup({ storeVersion = '0.2.2', current = '0.2.1', withHeader = true, dismissed = null, config = {} } = {}) {
  const doc = { listeners: {} };
  doc.createElement = (t) => new El(t, doc);
  doc.createElementNS = (_ns, t) => new El(t, doc);
  doc.body = new El('body', doc);
  doc.getElementById = (id) => doc.body.all().find((e) => e.id === id) || null;
  doc.querySelector = (sel) => doc.body.querySelector(sel);
  doc.addEventListener = (t, f) => { (doc.listeners[t] ||= []).push(f); };
  doc.removeEventListener = (t, f) => { doc.listeners[t] = (doc.listeners[t] || []).filter((g) => g !== f); };
  let header = null;
  if (withHeader) {
    header = doc.body.appendChild(new El('header', doc)); header.attrs.class = 'app-brand';
    const acc = header.appendChild(new El('div', doc)); acc.attrs.class = 'app-brand__account';
  }
  const store = {}; if (dismissed) store['kimito:app-update-dismissed'] = dismissed;
  const opened = [];
  const win = {
    document: doc,
    localStorage: { getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = String(v); } },
    sessionStorage: { getItem: () => null, setItem() {} },
    fetch: async (url) => ({ ok: true, json: async () => (/store/.test(url) ? { ios: storeVersion } : config) }),
    open: (u) => opened.push(u),
    setTimeout, clearTimeout, Promise,
  };
  // 画面と同じく、先にシリーズ共通の決まり（kimito-app-update-core.js）を読む
  const sandbox = { window: win, globalThis: win, setTimeout, clearTimeout, Promise };
  vm.createContext(sandbox);
  vm.runInContext(CORE_SRC, sandbox);
  vm.runInContext(SRC, sandbox);
  const api = win.KimitoAppUpdate;
  const run = () => api.start({ platform: 'ios', currentVersion: current, iosAppId: '1', configUrl: 'c', storeVersionUrl: 'store',
    badge: { host: '.app-brand', before: '.app-brand__account', appName: 'ゆっくりエクソソーム' } });
  return { doc, header, store, opened, run };
}
const tick = () => new Promise((r) => setTimeout(r, 30));

test('古い版: 右上（アカウントの左）にアイコン＋赤いバッジ。勝手には開かない', async () => {
  const t = setup();
  await t.run(); await tick();
  const btn = t.doc.getElementById('kimito-app-update-badge');
  assert.ok(btn);
  assert.equal(t.header.children[0], btn); // アカウントの前
  assert.equal(btn.getAttribute('aria-label'), 'やること（1件）');
  assert.equal(btn.children[1].hidden, false);
  assert.equal(t.doc.getElementById('kimito-app-update-panel'), null);
});

test('押すと「ゆっくりエクソソームのバージョンアップしてください」。更新するで App Store、あとでで赤いバッジだけ消える', async () => {
  const t = setup();
  await t.run(); await tick();
  const btn = t.doc.getElementById('kimito-app-update-badge');
  btn.fire('click');
  const panel = t.doc.getElementById('kimito-app-update-panel');
  assert.match(panel.text(), /ゆっくりエクソソームのバージョンアップしてください/);
  const [later, go] = panel.children.at(-1).children;
  go.fire('click'); await tick();
  assert.deepEqual(t.opened, ['itms-apps://apps.apple.com/app/id1']);
  later.fire('click');
  assert.equal(t.doc.getElementById('kimito-app-update-panel'), null);
  assert.equal(btn.children[1].hidden, true);
  assert.equal(btn.getAttribute('aria-label'), 'やること');
  assert.equal(t.store['kimito:app-update-dismissed'], 'ios:0.2.2');
});

test('外をタップ・Esc で閉じる', async () => {
  const t = setup();
  await t.run(); await tick();
  const btn = t.doc.getElementById('kimito-app-update-badge');
  btn.fire('click');
  for (const f of t.doc.listeners.pointerdown) f({ target: t.doc.body });
  assert.equal(t.doc.getElementById('kimito-app-update-panel'), null);
  btn.fire('click');
  for (const f of t.doc.listeners.keydown) f({ key: 'Escape' });
  assert.equal(t.doc.getElementById('kimito-app-update-panel'), null);
});

test('あとでで閉じた版はアイコンだけ（赤いバッジなし）。新しい版が出ればまた赤いバッジ', async () => {
  const quiet = setup({ dismissed: 'ios:0.2.2' });
  await quiet.run(); await tick();
  assert.equal(quiet.doc.getElementById('kimito-app-update-badge').children[1].hidden, true);
  const next = setup({ dismissed: 'ios:0.2.2', storeVersion: '0.2.3' });
  await next.run(); await tick();
  assert.equal(next.doc.getElementById('kimito-app-update-badge').children[1].hidden, false);
});

test('最新版・確認の失敗・ヘッダーの無いページでは何も出さない', async () => {
  const latest = setup({ current: '0.2.2' });
  assert.equal(await latest.run(), null);
  const failed = setup({ storeVersion: null });
  assert.equal(await failed.run(), null);
  const noHeader = setup({ withHeader: false });
  await noHeader.run();
  await new Promise((r) => setTimeout(r, 3400)); // ヘッダーを待つ時間（250ms×12）より長く
  assert.equal(noHeader.doc.getElementById('kimito-app-update-badge'), null);
});

test('更新必須（minimumVersion）は今までどおり画面全体の案内', async () => {
  const t = setup({ config: { minimumVersion: { ios: '0.2.2' } } });
  const prompt = await t.run(); await tick();
  assert.equal(prompt.kind, 'required');
  assert.equal(t.doc.getElementById('kimito-app-update-badge'), null);
  assert.match(t.doc.getElementById('kimito-app-update').text(), /アプリの更新が必要です/);
});

test('案内にいまの版と新しい版を出す（2026-12-29 りんく）。分からない側は出さない', () => {
  assert.equal(U.versionLine({ currentVersion: '0.2.1', storeVersion: '0.2.2' }), 'いまの版 0.2.1 → 新しい版 0.2.2');
  assert.equal(U.versionLine(U.decideWithoutPlugin('ios', null, '0.2.2', conf, null)), 'いまの版 0.2.0 以前 → 新しい版 0.2.2');
  assert.equal(U.versionLine({ currentVersion: '0.2.1', storeVersion: null }), 'いまの版 0.2.1');
  assert.equal(U.versionLine({}), '');
});

test('マイページの下に、いま使っている版を出す（手書きの「v0.1.0」は使わない）', () => {
  const me = readFileSync(new URL('../src/js/me.js', import.meta.url), 'utf8');
  assert.doesNotMatch(me, /v0\.1\.0 — 2026年5月/);
  assert.match(me, /id="me-app-version"/);
  assert.match(me, /アプリの版 \$\{version\}/);
});

// ★2026-12-29 neon レビュー（本家 kimito.link #747）: iOS で版名が空・読めないのに「新しい版あり」だけで
//   案内（必須にも）が出ていた。iOS は版名を比べて決め、読めなければ出さない。Android は「新しい版あり」で決める。
test('iOS: ストアの版名が空・読めないときは、必須の設定があっても出さない。Android は版名なしでも出す', () => {
  const required = { minimumVersion: { ios: '0.2.2', android: null } };
  const info = (name) => ({ updateAvailability: 2, currentVersionName: '0.2.1', availableVersionName: name });
  assert.equal(U.decideFromStore('ios', info(''), required, null), null);
  assert.equal(U.decideFromStore('ios', info('0.2.2 (12)'), required, null), null);
  assert.equal(U.decideFromStore('ios', info('0.2.2'), required, null).kind, 'required');
  const android = U.decideFromStore('android', { updateAvailability: 2, currentVersionName: '0.2.1', availableVersionCode: '30' }, conf, null);
  assert.equal(android.kind, 'optional');
});
