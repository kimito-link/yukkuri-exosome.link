/**
 * iOS アプリ（Capacitor 殻）の中でだけ、「Xで続ける」をアプリ内のログイン用シートで通す。
 *
 * なぜ要る（2026-12-24 本家 kimito.link の Android 実機と、iOS 0.1.7(55) の却下で確定した型）:
 *   WKWebView の中で X のログイン画面を開くと、X の「Google でログイン」がポップアップ（window.open）で
 *   Google を開く。Capacitor の iOS は window.open を必ず Safari で開くので、結果を返す相手（X の画面）が
 *   いなくなり、accounts.google.com/gsi/transform が白いまま止まる（window.opener is null）。
 *   アプリ自身の Google ボタンを隠しても、X の画面の中のボタンはこちらから消せない。
 *
 * ★本家 kimito.link・Voice と同じ方式・同じ入口（新しく作らない）:
 *   1. シート（ASWebAuthenticationSession＝Safari）で https://kimito.link/native-x/start/?app=exosome を開く
 *   2. X でログインすると kimito.link が Clerk の ticket（120 秒・1回限り）を作り、
 *      com.kimito.link.yukkuriexosome://callback?ticket=…&state=… でシートを閉じる
 *   3. この WebView で signIn.create({ strategy: 'ticket' }) してセッションを確定する
 * ★シートを開く部品（SignInWithApple の webAuth）が入っている版だけ使う。入っていない版・ウェブ・
 *   Android（TWA＝Chrome そのものなので問題ない）は今までどおり。
 * ★ticket と state の値は画面にもログにも出さない。
 * ★部品（Proxy）を Promise の解決値にしない（then が「ネイティブ呼び出し」に化けて await が終わらない）。
 * ★シートを閉じた（cancelled / closed）ときも、失敗したときも、案内を出して行き止まりにしない（2026-12-26）。
 *   X のアプリに横取りされるとシートに Clerk の生の JSON が出て、✕ で閉じるしかなく、閉じた後に何も出なかった。
 */
(function () {
  'use strict';

  var PLUGIN = 'SignInWithApple';
  var CALLBACK_SCHEME = 'com.kimito.link.yukkuriexosome';
  var HUB_START = 'https://kimito.link/native-x/start/';
  var APP_NAME = 'exosome';
  var X_BUTTON_SELECTOR = [
    '.cl-socialButtonsBlockButton__x',
    '.cl-socialButtonsIconButton__x',
    '.cl-socialButtonsBlockButton__twitter',
    '.cl-socialButtonsIconButton__twitter',
    "button[data-provider='x']",
    "button[data-provider='twitter']"
  ].join(', ');

  function bridge() {
    return typeof window !== 'undefined' ? window.Capacitor || null : null;
  }

  /** ネイティブが差し込む window.Capacitor.Plugins から部品を取る（このページは @capacitor/core を読まない）。 */
  function nativePlugin() {
    try {
      var b = bridge();
      if (!b) return null;
      var injected = b.Plugins && b.Plugins[PLUGIN];
      if (injected) return injected;
      if (typeof b.registerPlugin === 'function') return b.registerPlugin(PLUGIN);
    } catch (e) { /* 使えない扱い */ }
    return null;
  }

  /** iOS アプリで、シートを開く部品が入っているか。 */
  function isAvailable() {
    try {
      var b = bridge();
      if (!b || typeof b.isNativePlatform !== 'function' || !b.isNativePlatform()) return false;
      if (typeof b.getPlatform !== 'function' || b.getPlatform() !== 'ios') return false;
      if (typeof b.isPluginAvailable !== 'function' || !b.isPluginAvailable(PLUGIN)) return false;
      return !!nativePlugin();
    } catch (e) {
      return false;
    }
  }

  function newState() {
    var bytes = new Uint8Array(16);
    window.crypto.getRandomValues(bytes);
    var bin = '';
    for (var i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return window.btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  // ★Google も同じシートで kimito.link のログイン画面ごと開く（auto=x なし＝そこで選べる。2026-12-25、本家 #711 と同じ）。
  var GOOGLE_BUTTON_SELECTOR = '.cl-socialButtonsBlockButton__google, .cl-socialButtonsIconButton__google';
  var APPLE_BUTTON_SELECTOR = [
    '.cl-socialButtonsBlockButton__apple',
    '.cl-socialButtonsIconButton__apple',
    "button[data-provider='apple']"
  ].join(', ');
  var METHOD_SELECTOR = { x: X_BUTTON_SELECTOR, google: GOOGLE_BUTTON_SELECTOR, apple: APPLE_BUTTON_SELECTOR };
  var METHOD_LABEL = { x: 'Xで続ける', google: 'Googleで続ける', apple: 'Appleで続ける' };
  var NOTICE_ID = 'ye-native-x-error';
  var DEMO_LABEL = 'デモアカウントでログイン';
  var NOTICE_COPY = {
    failedTitle: 'ログインを完了できませんでした。',
    closedTitle: 'ログインはまだ完了していません。',
    xBody: 'X のアプリに切り替わると、ログインが途中で止まることがあります。もう一度押すと、この画面の中で X の「アプリを承認」が出て進めます。続くときは、ほかの方法で入れます。',
    otherBody: 'もう一度押すか、ほかの方法で入れます。'
  };

  function startUrl(state, auto) {
    return HUB_START + '?state=' + encodeURIComponent(state) + (auto === false ? '' : '&auto=x') +
      '&app=' + encodeURIComponent(APP_NAME);
  }

  function findGoogleButton(target) {
    try {
      return target && typeof target.closest === 'function' ? target.closest(GOOGLE_BUTTON_SELECTOR) : null;
    } catch (e) {
      return null;
    }
  }

  function findXButton(target) {
    try {
      return target && typeof target.closest === 'function' ? target.closest(X_BUTTON_SELECTOR) : null;
    } catch (e) {
      return null;
    }
  }

  function errorText(error) {
    var clerk = error && error.errors && error.errors[0];
    if (clerk && clerk.code) return String(clerk.code + ': ' + (clerk.longMessage || '')).slice(0, 300);
    return String((error && error.message) || error || '').slice(0, 300);
  }

  /** 利用者がシートを閉じた（ASWebAuthenticationSessionError.canceledLogin = 1）。 */
  function isCancel(error) {
    return /WebAuthenticationSession\w* 1:|canceledLogin|cancel/i.test(errorText(error));
  }

  /** 戻り URL から ticket と state を読む（カスタムスキームは URL で読めない環境があるのでクエリだけ切り出す）。 */
  function parseCallback(url) {
    var out = { ticket: null, state: null };
    try {
      var text = String(url || '');
      var q = text.indexOf('?');
      if (q === -1) return out;
      var hash = text.indexOf('#', q);
      var params = new URLSearchParams(text.slice(q + 1, hash === -1 ? undefined : hash));
      out.ticket = params.get('ticket');
      out.state = params.get('state');
    } catch (e) { /* 空のまま */ }
    return out;
  }

  /**
   * シートで X にログインし、受け取った ticket でこの WebView のセッションを確定する。
   * @param {() => Promise<object>} loadClerk
   * @param {{ plugin?: object, state?: string, autoX?: boolean }} [opts] autoX=false で X へ直行させない（Google 用）。plugin・state はテスト用
   */
  function signIn(loadClerk, opts) {
    var options = opts || {};
    var state = options.state || newState();
    var plugin = options.plugin || nativePlugin();
    if (!plugin) return Promise.resolve({ kind: 'failed', reason: 'plugin: SignInWithApple not available' });
    return Promise.resolve()
      .then(function () {
        return plugin.webAuth({ url: startUrl(state, options.autoX !== false), callbackScheme: CALLBACK_SCHEME });
      })
      .then(function (res) {
        var cb = parseCallback(res && res.url);
        if (cb.state !== state) return { kind: 'failed', reason: 'state: mismatch' };
        if (!cb.ticket) return { kind: 'failed', reason: 'ticket: missing' };
        return loadClerk().then(function (clerk) {
          if (!clerk || !clerk.client) return { kind: 'failed', reason: 'clerk: client not loaded' };
          return clerk.client.signIn.create({ strategy: 'ticket', ticket: cb.ticket }).then(function (attempt) {
            if (attempt && attempt.status === 'complete' && attempt.createdSessionId) {
              return Promise.resolve(clerk.setActive({ session: attempt.createdSessionId })).then(function () {
                return { kind: 'signed-in' };
              });
            }
            return { kind: 'failed', reason: 'clerk-ticket: status=' + (attempt && attempt.status) };
          });
        }).catch(function (error) {
          return { kind: 'failed', reason: 'clerk-ticket: ' + errorText(error) };
        });
      }, function (error) {
        if (isCancel(error)) return { kind: 'cancelled' };
        return { kind: 'failed', reason: 'sheet: ' + errorText(error) };
      });
  }

  /** 閉じた（cancelled / closed）は静かな案内。それ以外の未完了は失敗の案内。 */
  function incompleteNotice(result, method) {
    var closed = result && (result.kind === 'cancelled' || result.kind === 'closed');
    var m = method === 'google' || method === 'apple' ? method : 'x';
    return {
      kind: closed ? 'cancelled' : 'failed',
      method: m,
      reason: (result && result.reason) ? String(result.reason) : ''
    };
  }

  function computedStyle(el) {
    try {
      if (typeof window.getComputedStyle === 'function') return window.getComputedStyle(el) || {};
    } catch (e) { /* style を見る */ }
    return (el && el.style) || {};
  }

  /** 画面で見えているか。自分か祖先が display:none / visibility:hidden なら見えていない。案内の中は数えない。 */
  function isUsable(el) {
    if (!el || typeof el.closest !== 'function') return false;
    if (el.closest('#' + NOTICE_ID)) return false;
    var n = el;
    while (n) {
      var st = computedStyle(n);
      if (st.display === 'none' || st.visibility === 'hidden') return false;
      n = n.parentElement;
    }
    return true;
  }

  function findMethodButton(method) {
    var sel = METHOD_SELECTOR[method];
    var doc = window.document;
    if (!sel || !doc || typeof doc.querySelectorAll !== 'function') return null;
    var nodes = doc.querySelectorAll(sel);
    for (var i = 0; i < nodes.length; i++) {
      if (isUsable(nodes[i])) return nodes[i];
    }
    return null;
  }

  /** ログイン画面の「デモアカウントでログイン」。このリポに入口が無く、画面にも無ければ null（案内にも出さない）。 */
  function findDemoButton() {
    var doc = window.document;
    if (!doc || typeof doc.querySelectorAll !== 'function') return null;
    var nodes = doc.querySelectorAll('button');
    for (var i = 0; i < nodes.length; i++) {
      var text = nodes[i].textContent || '';
      if (text.indexOf(DEMO_LABEL) !== -1 && isUsable(nodes[i])) return nodes[i];
    }
    return null;
  }

  function dismissLoginNotice() {
    try {
      var doc = window.document;
      var old = doc && typeof doc.getElementById === 'function' && doc.getElementById(NOTICE_ID);
      if (old && old.parentNode) old.parentNode.removeChild(old);
    } catch (e) { /* 消せなくても先へ */ }
  }

  function makeButton(doc, text, css, onClick) {
    var btn = doc.createElement('button');
    btn.type = 'button';
    btn.textContent = text;
    btn.style.cssText = css;
    btn.addEventListener('click', onClick);
    return btn;
  }

  /**
   * シートを閉じた・失敗したときの案内。既存の案内は消してから出す（二重にしない）。
   * やり直しもほかの方法も、ログイン画面にある本物のボタンを click する（自前でログインしない）。
   */
  function showLoginNotice(notice) {
    var doc = window.document;
    if (!doc || !doc.body || typeof doc.createElement !== 'function') return null;
    dismissLoginNotice();
    var failed = notice && notice.kind === 'failed';
    var method = notice && METHOD_LABEL[notice.method] ? notice.method : 'x';
    var box = doc.createElement('div');
    box.id = NOTICE_ID;
    box.setAttribute('role', failed ? 'alert' : 'status');
    box.style.cssText = 'position:fixed;left:16px;right:16px;bottom:max(16px,env(safe-area-inset-bottom));' +
      'z-index:2147483647;margin:0 auto;max-width:28rem;max-height:calc(100dvh - 2rem);overflow-y:auto;' +
      '-webkit-overflow-scrolling:touch;padding:16px;border-radius:16px;border:1px solid rgb(220 210 200);' +
      'background:rgb(255 255 255);color:rgb(46 38 34);font-size:.9rem;line-height:1.7;' +
      'box-shadow:0 12px 40px rgb(46 38 34 / 0.12);';
    var title = doc.createElement('p');
    title.style.cssText = 'margin:0;font-weight:700;color:' + (failed ? 'rgb(164 48 40)' : 'rgb(46 38 34)') + ';';
    title.textContent = failed ? NOTICE_COPY.failedTitle : NOTICE_COPY.closedTitle;
    var text = doc.createElement('p');
    text.style.cssText = 'margin:4px 0 0;';
    text.textContent = method === 'x' ? NOTICE_COPY.xBody : NOTICE_COPY.otherBody;
    box.appendChild(title);
    box.appendChild(text);

    function press(next) {
      dismissLoginNotice();
      var target = findMethodButton(next);
      if (target && typeof target.click === 'function') target.click();
    }

    var stack = doc.createElement('div');
    stack.style.cssText = 'margin-top:12px;';
    var againCss = 'display:block;width:100%;box-sizing:border-box;min-height:48px;padding:12px 16px;border:0;border-radius:12px;' +
      'background:rgb(0 66 123);color:rgb(255 255 255);font:inherit;font-size:1rem;font-weight:700;line-height:1.4;';
    var otherCss = 'display:block;width:100%;box-sizing:border-box;min-height:44px;margin-top:8px;padding:10px 16px;' +
      'border:1px solid rgb(220 210 200);border-radius:12px;background:rgb(255 255 255);color:rgb(46 38 34);' +
      'font:inherit;font-size:.95rem;font-weight:700;line-height:1.4;';
    if (findMethodButton(method)) {
      stack.appendChild(makeButton(doc, 'もう一度（' + METHOD_LABEL[method] + '）', againCss, function () { press(method); }));
    }
    var order = ['apple', 'google', 'x'];
    for (var i = 0; i < order.length; i++) {
      if (order[i] === method) continue;
      if (!findMethodButton(order[i])) continue;
      stack.appendChild(makeButton(doc, METHOD_LABEL[order[i]], otherCss, (function (m) {
        return function () { press(m); };
      })(order[i])));
    }
    box.appendChild(stack);

    var demo = findDemoButton();
    if (demo) {
      box.appendChild(makeButton(doc, DEMO_LABEL,
        'display:inline;min-height:44px;margin-top:8px;padding:0;border:0;background:none;color:rgb(74 55 48);' +
        'font:inherit;font-size:.85rem;font-weight:700;text-decoration:underline;text-align:left;',
        function () {
          // 先に案内を消してから探す。案内の中の同じ文言を押して、自分を押し続けない。
          dismissLoginNotice();
          var live = findDemoButton();
          if (live && typeof live.scrollIntoView === 'function') {
            try { live.scrollIntoView({ block: 'center' }); } catch (e) { /* 動けばよい */ }
          }
          if (live && typeof live.click === 'function') live.click();
        }));
    }
    box.appendChild(makeButton(doc, '閉じる',
      'display:inline;min-height:44px;margin-top:8px;padding:0;border:0;background:none;color:rgb(74 55 48);' +
      'font:inherit;font-size:.9rem;font-weight:700;text-decoration:underline;text-align:left;',
      function () { dismissLoginNotice(); }));
    doc.body.appendChild(box);
    return box;
  }

  function reportIncomplete(handlers, result, method) {
    var notice = incompleteNotice(result, method);
    showLoginNotice(notice);
    if (notice.kind === 'failed' && handlers && typeof handlers.onFailed === 'function') {
      handlers.onFailed(notice.reason || '');
    }
  }

  /**
   * Clerk の標準のログイン画面はそのままに、「Xで続ける」と「Googleで続ける」の押下だけを先に受け取ってシートへ回す。
   * 閉じたとき（cancelled / closed）も失敗したときも案内を出す。
   * @param {() => Promise<object>} loadClerk
   * @param {{ onSignedIn: () => void, onFailed: (reason: string) => void }} handlers
   * @returns {() => void} 取り外す関数
   */
  function attachInterceptor(loadClerk, handlers) {
    var doc = window.document;
    var busy = false;
    function onClick(e) {
      var x = findXButton(e.target);
      var google = x ? null : findGoogleButton(e.target);
      if (!x && !google) return;
      e.preventDefault();
      e.stopPropagation();
      if (busy) return;
      busy = true;
      var method = x ? 'x' : 'google';
      signIn(loadClerk, google ? { autoX: false } : undefined).then(function (result) {
        if (result && result.kind === 'signed-in') {
          dismissLoginNotice();
          handlers.onSignedIn();
        } else {
          reportIncomplete(handlers, result, method);
        }
      }, function (error) {
        reportIncomplete(handlers, { kind: 'failed', reason: 'unexpected: ' + errorText(error) }, method);
      }).then(function () { busy = false; });
    }
    doc.addEventListener('click', onClick, true);
    return function () { doc.removeEventListener('click', onClick, true); };
  }

  window.ExosomeNativeXSheet = {
    CALLBACK_SCHEME: CALLBACK_SCHEME,
    isAvailable: isAvailable,
    startUrl: startUrl,
    parseCallback: parseCallback,
    isCancel: isCancel,
    findXButton: findXButton,
    findGoogleButton: findGoogleButton,
    incompleteNotice: incompleteNotice,
    showLoginNotice: showLoginNotice,
    signIn: signIn,
    attachInterceptor: attachInterceptor
  };
})();
