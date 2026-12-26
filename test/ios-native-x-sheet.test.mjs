// iOS アプリの「Xで続ける」をアプリ内のログイン用シートで通す（src/js/native-x-sheet.js）。
// ★2026-12-24 確定: WKWebView の中の X ログインは、X の「Google でログイン」で Safari に飛ばされ真っ白に止まる。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import vm from 'node:vm';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(ROOT, p), 'utf8');
const STATE = 'AbCdEfGhIjKlMnOpQrStUv';

function load(extra = {}) {
  const ctx = { console, URLSearchParams, Promise, crypto: globalThis.crypto, btoa, ...extra };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(read('src/js/native-x-sheet.js'), ctx);
  return ctx.ExosomeNativeXSheet;
}

function cap({ platform = 'ios', plugin = true, instance = {} } = {}) {
  return {
    isNativePlatform: () => true,
    getPlatform: () => platform,
    isPluginAvailable: (n) => plugin && n === 'SignInWithApple',
    Plugins: plugin ? { SignInWithApple: instance } : {},
  };
}

function clerk() {
  const calls = { create: [], setActive: [] };
  return {
    calls,
    client: { signIn: { create(p) { calls.create.push(p); return Promise.resolve({ status: 'complete', createdSessionId: 'sess_1' }); } } },
    setActive(p) { calls.setActive.push(p); return Promise.resolve(); },
  };
}

test('使うのは iOS アプリで、シートの部品が入っている版だけ（Android は TWA なので対象外）', () => {
  assert.equal(load({ Capacitor: cap() }).isAvailable(), true);
  assert.equal(load({}).isAvailable(), false, 'ウェブ');
  assert.equal(load({ Capacitor: cap({ platform: 'android' }) }).isAvailable(), false, 'Android');
  assert.equal(load({ Capacitor: cap({ plugin: false }) }).isAvailable(), false, '部品の無い古い版');
});

test('kimito.link の入口を、エクソソームだと伝えて開き、戻った ticket でセッションを確定する', async () => {
  const opened = [];
  const instance = { webAuth: (o) => { opened.push(o); return Promise.resolve({ url: `com.kimito.link.yukkuriexosome://callback?ticket=tkt&state=${STATE}` }); } };
  const api = load({ Capacitor: cap({ instance }) });
  const c = clerk();
  const result = await api.signIn(() => Promise.resolve(c), { state: STATE });
  assert.equal(result.kind, 'signed-in');
  assert.equal(opened[0].callbackScheme, 'com.kimito.link.yukkuriexosome');
  assert.equal(opened[0].url, `https://kimito.link/native-x/start/?state=${STATE}&auto=x&app=exosome`);
  assert.equal(c.calls.create[0].strategy, 'ticket');
  assert.equal(c.calls.create[0].ticket, 'tkt');
  assert.equal(c.calls.setActive[0].session, 'sess_1');
});

test('state が違えば ticket を使わない。閉じただけならキャンセル', async () => {
  const bad = load({ Capacitor: cap({ instance: { webAuth: () => Promise.resolve({ url: 'com.kimito.link.yukkuriexosome://callback?ticket=t&state=other' }) } }) });
  const c = clerk();
  assert.equal((await bad.signIn(() => Promise.resolve(c), { state: STATE })).kind, 'failed');
  assert.equal(c.calls.create.length, 0);
  const closed = load({ Capacitor: cap({ instance: { webAuth: () => Promise.reject(new Error('com.apple.AuthenticationServices.WebAuthenticationSession 1: キャンセル')) } }) });
  assert.equal((await closed.signIn(() => Promise.resolve(clerk()), { state: STATE })).kind, 'cancelled');
});

test('ログイン画面で「Xで続ける」だけを横取りする', () => {
  const listeners = [];
  const doc = { addEventListener: (_t, fn) => listeners.push(fn), removeEventListener() {} };
  const api = load({ Capacitor: cap({ instance: { webAuth: () => new Promise(() => {}) } }), document: doc });
  api.attachInterceptor(() => Promise.resolve(clerk()), { onSignedIn() {}, onFailed() {} });
  const click = (cls) => {
    let prevented = false;
    listeners[0]({ target: { closest: (s) => (s.includes(cls) ? {} : null) }, preventDefault() { prevented = true; }, stopPropagation() {} });
    return prevented;
  };
  assert.equal(click('__apple'), false, 'Apple は Clerk の画面のまま');
  assert.equal(click('__x'), true, 'X はシートへ');
});

test('auth.js は iOS アプリでログイン画面を開くときに部品を読み、iOS 版の組み立てでシートの部品を入れる', () => {
  const auth = read('src/js/auth.js');
  assert.match(auth, /attachNativeXSheet\(\)\]\)/);
  assert.match(auth, /native-x-sheet\.js/);
  const yml = read('.github/workflows/ios-appstore-release.yml');
  assert.match(yml, /@capacitor-community\/apple-sign-in@7\.1\.0/);
  assert.ok(yml.indexOf('patch-apple-sign-in-spm.mjs') < yml.indexOf('npx cap add ios'), 'cap add ios より前に差し替える');
});

// 案内の中身を、ログイン画面のボタンがあるふりをして確かめる（ブラウザの DOM は使わない）。
function makeDoc() {
  const capture = [];
  function matches(el, selector) {
    return String(selector).split(',').some((part) => {
      const sel = part.trim();
      if (!sel) return false;
      if (sel.charAt(0) === '#') return el.id === sel.slice(1);
      if (sel.charAt(0) === '.') return String(el.className || '').split(/\s+/).includes(sel.slice(1));
      if (sel === 'button') return el.tagName === 'BUTTON';
      const attr = sel.match(/^button\[data-provider='([^']+)'\]$/);
      return !!(attr && el.tagName === 'BUTTON' && el.getAttribute('data-provider') === attr[1]);
    });
  }
  function collect(root, selector, out) {
    if (matches(root, selector)) out.push(root);
    for (const child of root.children) collect(child, selector, out);
  }
  function textOf(el) {
    return (el._text || '') + el.children.map(textOf).join('');
  }
  function createElement(tag) {
    const el = {
      tagName: String(tag).toUpperCase(),
      id: '',
      className: '',
      _text: '',
      style: {},
      parentElement: null,
      parentNode: null,
      children: [],
      attrs: {},
      _clicks: [],
      ownerDocument: null,
    };
    Object.defineProperty(el.style, 'cssText', {
      get() { return el.style._css || ''; },
      set(v) { el.style._css = String(v); },
    });
    Object.defineProperty(el, 'textContent', {
      get() { return textOf(el); },
      set(v) { el._text = String(v); el.children = []; },
    });
    el.setAttribute = (k, v) => { el.attrs[k] = String(v); };
    el.getAttribute = (k) => (el.attrs[k] == null ? null : el.attrs[k]);
    el.appendChild = (child) => {
      child.parentElement = el;
      child.parentNode = el;
      el.children.push(child);
      return child;
    };
    el.removeChild = (child) => {
      const i = el.children.indexOf(child);
      if (i >= 0) el.children.splice(i, 1);
      child.parentElement = null;
      child.parentNode = null;
      return child;
    };
    el.addEventListener = (type, fn) => { if (type === 'click') el._clicks.push(fn); };
    el.closest = (sel) => {
      for (let n = el; n; n = n.parentElement) if (matches(n, sel)) return n;
      return null;
    };
    el.click = () => {
      const event = { target: el, preventDefault() {}, stopPropagation() {} };
      const caps = (el.ownerDocument && el.ownerDocument._capture) || [];
      for (const fn of caps) fn(event);
      for (const fn of el._clicks) fn(event);
    };
    return el;
  }
  const body = createElement('body');
  const document = {
    body,
    _capture: capture,
    createElement,
    getElementById(id) {
      const all = [];
      collect(body, '*', all);
      return all.find((e) => e.id === id) || null;
    },
    querySelectorAll(sel) {
      const out = [];
      collect(body, sel, out);
      return out;
    },
    addEventListener(type, fn) { if (type === 'click') capture.push(fn); },
    removeEventListener(type, fn) {
      const i = capture.indexOf(fn);
      if (i >= 0) capture.splice(i, 1);
    },
  };
  // '*' は全要素。getElementById 用。
  const realMatches = matches;
  document._matches = realMatches;
  body.ownerDocument = document;
  const origCreate = createElement;
  document.createElement = (tag) => {
    const el = origCreate(tag);
    el.ownerDocument = document;
    return el;
  };
  // body は createElement より前に作ったので owner を付け直す。
  (function stamp(node) {
    node.ownerDocument = document;
    for (const child of node.children) stamp(child);
  })(body);
  return document;
}

// getElementById が '*' を全要素として集めるための matches。makeDoc の matches は '*' を知らない。
// querySelectorAll はクラスだけで足りるので、id 検索は木を歩く。
function walk(node, out) {
  out.push(node);
  for (const child of node.children) walk(child, out);
}

function bindIdLookup(document) {
  document.getElementById = (id) => {
    const all = [];
    walk(document.body, all);
    return all.find((e) => e.id === id) || null;
  };
}

function buttonNamed(doc, name) {
  return doc.querySelectorAll('button').filter((b) => b.textContent === name);
}

async function flush() {
  for (let i = 0; i < 8; i++) await new Promise((r) => setTimeout(r, 0));
}

function sheetDoc() {
  const document = makeDoc();
  bindIdLookup(document);
  return document;
}

test('シートを閉じたときと失敗したときに案内が出て、「もう一度」で同じ方法がもう一度動く', async () => {
  const document = sheetDoc();
  const x = document.createElement('button');
  x.className = 'cl-socialButtonsBlockButton__x';
  x.textContent = 'Xで続ける';
  const apple = document.createElement('button');
  apple.className = 'cl-socialButtonsBlockButton__apple';
  apple.textContent = 'Appleで続ける';
  const wrap = document.createElement('div');
  wrap.style.display = 'none';
  const google = document.createElement('button');
  google.className = 'cl-socialButtonsBlockButton__google';
  google.textContent = 'Googleで続ける';
  wrap.appendChild(google);
  document.body.appendChild(x);
  document.body.appendChild(apple);
  document.body.appendChild(wrap);

  let opened = 0;
  const instance = {
    webAuth: () => {
      opened += 1;
      return Promise.reject(new Error('canceledLogin'));
    },
  };
  const api = load({
    Capacitor: cap({ instance }),
    document,
    getComputedStyle: (el) => ({ display: (el.style && el.style.display) || '', visibility: (el.style && el.style.visibility) || '' }),
  });
  let failed = 0;
  api.attachInterceptor(() => Promise.resolve(clerk()), { onSignedIn() {}, onFailed() { failed += 1; } });
  x.click();
  await flush();

  const panel = document.getElementById('ye-native-x-error');
  assert.ok(panel, '閉じたあとに案内がある');
  assert.equal(panel.getAttribute('role'), 'status');
  assert.match(panel.style.cssText, /position:\s*fixed/);
  assert.match(panel.style.cssText, /max-height:/);
  assert.match(panel.style.cssText, /overflow-y:\s*auto/);
  assert.match(panel.textContent, /ログインはまだ完了していません。/);
  assert.match(panel.textContent, /X のアプリに切り替わると/);
  assert.equal(buttonNamed(document, 'もう一度（Xで続ける）').length, 1);
  assert.match(buttonNamed(document, 'もう一度（Xで続ける）')[0].style.cssText, /rgb\(0 66 123\)/);
  assert.equal(buttonNamed(document, 'Appleで続ける').filter((b) => b.closest('#ye-native-x-error')).length, 1);
  assert.equal(buttonNamed(document, 'Googleで続ける').length, 1, '隠れている Google は案内に出さない');
  assert.equal(buttonNamed(document, 'デモアカウントでログイン').length, 0);
  assert.equal(failed, 0, '自分で閉じたときは失敗扱いにしない');

  buttonNamed(document, 'もう一度（Xで続ける）')[0].click();
  await flush();
  assert.equal(opened, 2, 'もう一度で同じ X のシートを開く');

  // 失敗（ticket が無い）でも案内を出し、見出しと role が変わる。既存の案内は置き換えて1つ。
  opened = 0;
  const bad = {
    webAuth: () => {
      opened += 1;
      return Promise.resolve({ url: `com.kimito.link.yukkuriexosome://callback?state=${STATE}` });
    },
  };
  const document2 = sheetDoc();
  const x2 = document2.createElement('button');
  x2.className = 'cl-socialButtonsBlockButton__x';
  document2.body.appendChild(x2);
  const api2 = load({
    Capacitor: cap({ instance: bad }),
    document: document2,
    getComputedStyle: (el) => ({ display: (el.style && el.style.display) || '', visibility: (el.style && el.style.visibility) || '' }),
  });
  let reasons = 0;
  api2.attachInterceptor(() => Promise.resolve(clerk()), { onSignedIn() {}, onFailed() { reasons += 1; } });
  x2.click();
  await flush();
  const failedPanel = document2.getElementById('ye-native-x-error');
  assert.equal(failedPanel.getAttribute('role'), 'alert');
  assert.match(failedPanel.textContent, /ログインを完了できませんでした。/);
  assert.equal(reasons, 1);
  buttonNamed(document2, 'もう一度（Xで続ける）')[0].click();
  await flush();
  assert.equal(opened, 2);
  assert.equal(document2.querySelectorAll('#ye-native-x-error').length, 1);

  // kind が closed のときも、閉じた案内（失敗の見出しではない）。
  const closed = api2.showLoginNotice(api2.incompleteNotice({ kind: 'closed' }, 'x'));
  assert.equal(closed.getAttribute('role'), 'status');
  assert.match(closed.textContent, /ログインはまだ完了していません。/);
  assert.equal(api2.incompleteNotice({ kind: 'cancelled' }, 'google').kind, 'cancelled');
  assert.equal(api2.incompleteNotice({ kind: 'failed', reason: 'ticket: missing' }, 'google').kind, 'failed');
});

test('画面に無い方法は案内に出さない。デモアカウントは画面の本物を1回だけ押す', async () => {
  const document = sheetDoc();
  const x = document.createElement('button');
  x.className = 'cl-socialButtonsBlockButton__x';
  document.body.appendChild(x);
  const demo = document.createElement('button');
  demo.textContent = 'デモアカウントでログイン（Demo account）';
  let demoClicks = 0;
  demo.addEventListener('click', () => { demoClicks += 1; });
  document.body.appendChild(demo);
  const api = load({
    Capacitor: cap({ instance: { webAuth: () => Promise.reject(new Error('canceledLogin')) } }),
    document,
    getComputedStyle: (el) => ({ display: (el.style && el.style.display) || '', visibility: (el.style && el.style.visibility) || '' }),
  });
  api.attachInterceptor(() => Promise.resolve(clerk()), { onSignedIn() {}, onFailed() {} });
  x.click();
  await flush();
  assert.equal(buttonNamed(document, 'Appleで続ける').length, 0);
  assert.equal(buttonNamed(document, 'Googleで続ける').length, 0);
  assert.equal(buttonNamed(document, 'デモアカウントでログイン').length, 1);
  buttonNamed(document, 'デモアカウントでログイン')[0].click();
  await flush();
  assert.equal(demoClicks, 1);
  assert.equal(document.getElementById('ye-native-x-error'), null);

  // 入口が画面に無ければ案内にも出さない。
  const document3 = sheetDoc();
  const only = document3.createElement('button');
  only.className = 'cl-socialButtonsBlockButton__google';
  document3.body.appendChild(only);
  const api3 = load({
    Capacitor: cap({ instance: { webAuth: (o) => Promise.reject(Object.assign(new Error('canceledLogin'), { url: o && o.url })) } }),
    document: document3,
    getComputedStyle: () => ({ display: '', visibility: '' }),
  });
  api3.attachInterceptor(() => Promise.resolve(clerk()), { onSignedIn() {}, onFailed() {} });
  only.click();
  await flush();
  const gpanel = document3.getElementById('ye-native-x-error');
  assert.match(gpanel.textContent, /もう一度押すか、ほかの方法で入れます。/);
  assert.doesNotMatch(gpanel.textContent, /X のアプリに切り替わると/);
  assert.equal(buttonNamed(document3, 'もう一度（Googleで続ける）').length, 1);
  assert.equal(buttonNamed(document3, 'Xで続ける').length, 0);
  assert.equal(buttonNamed(document3, 'デモアカウントでログイン').length, 0);
  buttonNamed(document3, '閉じる')[0].click();
  assert.equal(document3.getElementById('ye-native-x-error'), null);
});

test('auth.js は古い失敗の箱を出さず、シート側の案内に任せる', () => {
  const auth = read('src/js/auth.js');
  assert.doesNotMatch(auth, /showNativeXError/);
  assert.doesNotMatch(auth, /少し待ってから、もう一度/);
  assert.match(auth, /onFailed:\s*function/);
  const sheet = read('src/js/native-x-sheet.js');
  assert.match(sheet, /result\.kind === 'cancelled' \|\| result\.kind === 'closed'/);
  assert.match(sheet, /showLoginNotice\(notice\)/);
});

test('Google もシートで開く。auto=x を付けず kimito.link のログイン画面ごと（2026-12-25）', async () => {
  const opened = [];
  const instance = { webAuth: (o) => { opened.push(o); return Promise.resolve({ url: `com.kimito.link.yukkuriexosome://callback?ticket=tkt&state=${STATE}` }); } };
  const api = load({ Capacitor: cap({ instance }) });
  const result = await api.signIn(() => Promise.resolve(clerk()), { state: STATE, autoX: false });
  assert.equal(result.kind, 'signed-in');
  assert.equal(opened[0].url, `https://kimito.link/native-x/start/?state=${STATE}&app=exosome`);
  assert.ok(api.findGoogleButton({ closest: (s) => (s.includes('__google') ? {} : null) }));
  assert.equal(api.findGoogleButton({ closest: () => null }), null);
  assert.match(read('src/js/native-x-sheet.js'), /signIn\(loadClerk, google \? \{ autoX: false \} : undefined\)/);
});
