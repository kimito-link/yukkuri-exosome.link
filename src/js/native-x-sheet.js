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

  /**
   * Clerk の標準のログイン画面はそのままに、「Xで続ける」の押下だけを先に受け取ってシートへ回す。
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
      signIn(loadClerk, google ? { autoX: false } : undefined).then(function (result) {
        if (result.kind === 'signed-in') handlers.onSignedIn();
        else if (result.kind === 'failed') handlers.onFailed(result.reason);
      }, function (error) {
        handlers.onFailed('unexpected: ' + errorText(error));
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
    signIn: signIn,
    attachInterceptor: attachInterceptor
  };
})();
