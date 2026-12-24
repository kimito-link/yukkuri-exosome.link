/**
 * アプリ（iOS・Android）が古い版のとき、ストアでの更新を案内する。Web では何もしない。
 *
 * なぜ要る（2026-12-22 りんくの全アプリ共通ルール）:
 *   このアプリは本番の Web を読むので画面はすぐ新しくなるが、殻（ネイティブ）はストアで
 *   更新しないと古いまま。課金や通知など殻の部品は、ストアの更新でしか届かない。
 *   ※ Web の新しいデプロイの「再読み込み」案内は native-app-shell.js の担当（別物）。
 *
 * 決まり（りんくのルールの要点）:
 *   - 案内はストアで実際に入手できる版があるときだけ（審査中の版では出さない）。
 *     部品（@capawesome/capacitor-app-update）のあるビルドはストアに直接聞く。
 *     部品の無い古いビルドは、iOS は kimito.link の /api/app-version/store/（iTunes lookup）、
 *     Android は Play の公開を確かめてから app-update.json の androidLiveVersion を入れたときだけ。
 *   - 「何が良くなったか」は app-update.json の releases から一言（無い版は一言なし）。
 *   - 「あとで」で閉じた版は2度出さない（localStorage）。
 *   - 更新必須（あとで無し）は minimumVersion を入れたときだけ。
 *   - 確かめに失敗・8秒で返らないときは何も出さない（アプリはふつうに使える）。
 *
 * 手本: kimitolink-linktree の lib/native/app-update.ts（同じ決まり・同じ判定）。
 * このファイルは kimito-link-voice.com の js/modules/app-store-update.js と同じ中身（直すときは両方）。
 * ゆっくりエクソソームの殻は AppUpdate の部品を持たない（iOS は版を WKUserScript で、Android の TWA は
 * 起動 URL の ye_shell_ver で教える）ので、app-update.js が currentVersion を渡して「部品の無い」道を通る。
 * リモート WebView なので @capawesome の ESM は読まず、ネイティブが差し込む
 * Capacitor.Plugins.AppUpdate を使う（native-purchases.js と同じ取り方）。
 */
(function (root, factory) {
  'use strict';
  var api = factory(root);
  if (typeof module === 'object' && module.exports) module.exports = api; // node:test 用
  if (root && typeof root === 'object' && root.document) root.KimitoAppUpdate = api;
})(typeof window !== 'undefined' ? window : globalThis, function (root) {
  'use strict';

  var DISMISS_KEY = 'kimito:app-update-dismissed';
  // ページを移るたびに出し直さない（同じ起動の中で1回だけ。閉じなければ次の起動でまた出る）。
  var SHOWN_KEY = 'kimito:app-update-shown';
  var TIMEOUT_MS = 8000;
  var UPDATE_AVAILABLE = 2; // AppUpdateAvailability.UPDATE_AVAILABLE
  var ROOT_ID = 'kimito-app-update';

  /** "1.0.10" と "1.0.9" を数字で比べる。a が新しければ正。 */
  function compareVersions(a, b) {
    var pa = String(a || '').split('.');
    var pb = String(b || '').split('.');
    for (var i = 0; i < Math.max(pa.length, pb.length); i++) {
      var d = (parseInt(pa[i], 10) || 0) - (parseInt(pb[i], 10) || 0);
      if (d !== 0) return d;
    }
    return 0;
  }

  function findNote(config, platform, versionName, versionCode) {
    var list = (config && config.releases) || [];
    for (var i = 0; i < list.length; i++) {
      var r = list[i] || {};
      var hit = platform === 'ios'
        ? versionName && r.version === versionName
        : (versionCode && String(r.versionCode || '') === String(versionCode)) || (versionName && r.version === versionName);
      if (hit) {
        var note = String(r.note || '').trim();
        return note || null;
      }
    }
    return null;
  }

  function minimumOf(config, platform) {
    return (config && config.minimumVersion && config.minimumVersion[platform]) || null;
  }

  /** 部品の入ったビルド: ストアの答え（info）から案内を決める。出さないときは null。 */
  function decideFromStore(platform, info, config, dismissed) {
    if (!info || info.updateAvailability !== UPDATE_AVAILABLE) return null;
    var key = platform === 'ios'
      ? 'ios:' + (info.availableVersionName || '')
      : 'android:' + (info.availableVersionCode || '');
    var min = minimumOf(config, platform);
    var required = !!min && compareVersions(info.currentVersionName, min) < 0;
    if (!required && dismissed === key) return null;
    return {
      kind: required ? 'required' : 'optional',
      dismissKey: key,
      note: findNote(config, platform, info.availableVersionName, info.availableVersionCode),
      legacy: false
    };
  }

  /**
   * 部品の無いビルド: 自分の版（分からなければ legacyMaxVersion 以下とみなす）と、
   * ストアの公開版（storeVersion）を比べる。
   */
  function decideWithoutPlugin(platform, currentVersion, storeVersion, config, dismissed) {
    if (!storeVersion) return null;
    var legacy = config && config.legacyMaxVersion;
    if (legacy && typeof legacy === 'object') legacy = legacy[platform];
    var current = currentVersion || legacy || '';
    if (!current) return null;
    // 版が分からないときは「legacyMaxVersion 以下」なので、ストアがそれより新しければ必ず古い。
    if (compareVersions(storeVersion, current) <= 0) return null;
    var key = platform + ':' + storeVersion;
    var min = minimumOf(config, platform);
    var required = !!min && (currentVersion ? compareVersions(currentVersion, min) < 0 : compareVersions(min, current) > 0);
    if (!required && dismissed === key) return null;
    return { kind: required ? 'required' : 'optional', dismissKey: key, note: findNote(config, platform, storeVersion, null), legacy: true };
  }

  function withTimeout(promise, ms) {
    return new Promise(function (resolve, reject) {
      var t = setTimeout(function () { reject(new Error('timeout')); }, ms || TIMEOUT_MS);
      Promise.resolve(promise).then(function (v) { clearTimeout(t); resolve(v); }, function (e) { clearTimeout(t); reject(e); });
    });
  }

  function bridge() {
    return root && root.Capacitor;
  }

  function nativePlatform() {
    var b = bridge();
    try {
      if (!b || typeof b.isNativePlatform !== 'function' || !b.isNativePlatform()) return null;
      var p = typeof b.getPlatform === 'function' ? b.getPlatform() : '';
      return p === 'ios' || p === 'android' ? p : null;
    } catch (e) {
      return null;
    }
  }

  /** ★Proxy を async から素で返さない（then が呼ばれて止まる）。呼び出し側で直接メソッドを呼ぶ。 */
  function plugin() {
    var b = bridge();
    try {
      if (!b || typeof b.isPluginAvailable !== 'function' || !b.isPluginAvailable('AppUpdate')) return null;
      if (b.Plugins && b.Plugins.AppUpdate) return b.Plugins.AppUpdate;
      if (typeof b.registerPlugin === 'function') return b.registerPlugin('AppUpdate');
    } catch (e) { /* 無い扱い */ }
    return null;
  }

  function readDismissed() {
    try { return root.localStorage.getItem(DISMISS_KEY); } catch (e) { return null; }
  }

  function writeDismissed(key) {
    try { root.localStorage.setItem(DISMISS_KEY, key); } catch (e) { /* 次回また出るだけ */ }
  }

  function fetchJson(url) {
    if (!url || typeof root.fetch !== 'function') return Promise.resolve(null);
    return withTimeout(root.fetch(url, { cache: 'no-store' }).then(function (res) {
      return res && res.ok ? res.json() : null;
    }));
  }

  /**
   * 部品の無いビルドでストアを開く。
   * iOS: itms-apps:// を新しい窓で開く（Capacitor が App Store アプリに渡す。https だと WebView の中で開いてしまう）。
   * Android: Play の URL へ移動（allowNavigation に無いので Capacitor が外の Play に渡す）。
   *   TWA（Chrome）のアプリは opts.androidStoreUrl に market:// を渡す（Chrome が Play アプリに渡す）。
   */
  function openStoreWithoutPlugin(platform, opts) {
    if (platform === 'ios') {
      root.open('itms-apps://apps.apple.com/app/id' + opts.iosAppId, '_blank');
    } else {
      root.location.href = opts.androidStoreUrl || 'https://play.google.com/store/apps/details?id=' + opts.androidPackage;
    }
  }

  /** 「更新する」。iOS は App Store、Android は Play のアプリ内更新（使えなければ Play のページ）。 */
  function startUpdate(platform, p, opts) {
    if (platform === 'android') {
      return withTimeout(p.getAppUpdateInfo())
        .then(function (info) {
          if (info && info.immediateUpdateAllowed) return p.performImmediateUpdate();
          return p.openAppStore();
        })
        .catch(function () { return p.openAppStore(); });
    }
    return p.openAppStore({ appId: opts.iosAppId });
  }

  function render(prompt, onUpdate, onLater, colors, avoidSelector) {
    var doc = root.document;
    if (!doc || !doc.body || doc.getElementById(ROOT_ID)) return null;
    var required = prompt.kind === 'required';
    // 下のメニュー（タブバー）があれば、その上に出してメニューを隠さない。
    var avoid = avoidSelector ? doc.querySelector(avoidSelector) : null;
    var avoidHeight = avoid && avoid.offsetHeight ? avoid.offsetHeight : 0;
    var wrap = doc.createElement('div');
    wrap.id = ROOT_ID;
    wrap.style.cssText = required
      ? 'position:fixed;inset:0;z-index:10001;display:flex;align-items:center;justify-content:center;padding:16px;background:rgb(0 0 0 / 0.55);'
      : 'position:fixed;left:0;right:0;bottom:0;z-index:10001;display:flex;justify-content:center;padding:0 12px ' +
        (avoidHeight ? (avoidHeight + 8) + 'px' : 'calc(12px + env(safe-area-inset-bottom, 0px))') + ';';
    var card = doc.createElement('div');
    card.setAttribute('role', 'dialog');
    if (required) card.setAttribute('aria-modal', 'true');
    card.setAttribute('aria-labelledby', ROOT_ID + '-title');
    card.setAttribute('data-testid', 'app-update-prompt');
    card.style.cssText = 'width:100%;max-width:448px;box-sizing:border-box;padding:16px;border-radius:16px;background:#fff;color:' + colors.text +
      ';border:1px solid rgb(0 0 0 / 0.08);box-shadow:0 12px 30px rgb(0 0 0 / 0.18);font-family:system-ui,sans-serif;line-height:1.5;';
    var title = doc.createElement('p');
    title.id = ROOT_ID + '-title';
    title.style.cssText = 'margin:0;font-size:16px;font-weight:700;color:' + colors.accent + ';';
    title.textContent = required ? 'アプリの更新が必要です' : '新しい版のアプリがあります';
    card.appendChild(title);
    if (prompt.note) {
      var note = doc.createElement('p');
      note.style.cssText = 'margin:4px 0 0;font-size:14px;';
      note.textContent = prompt.note;
      card.appendChild(note);
    }
    if (required) {
      var must = doc.createElement('p');
      must.style.cssText = 'margin:4px 0 0;font-size:14px;opacity:.8;';
      must.textContent = 'この版のままでは使えません。';
      card.appendChild(must);
    }
    var row = doc.createElement('div');
    row.style.cssText = 'display:flex;gap:8px;margin-top:12px;';
    var btnBase = 'flex:1;min-height:44px;border-radius:10px;font-size:15px;font-weight:700;cursor:pointer;';
    if (!required) {
      var later = doc.createElement('button');
      later.type = 'button';
      later.textContent = 'あとで';
      later.style.cssText = btnBase + 'background:#fff;color:' + colors.accent + ';border:1px solid rgb(0 0 0 / 0.15);';
      later.addEventListener('click', function () { onLater(); wrap.remove(); });
      row.appendChild(later);
    }
    var go = doc.createElement('button');
    go.type = 'button';
    go.textContent = '更新する';
    go.style.cssText = btnBase + 'border:0;color:#fff;background:' + colors.accent + ';';
    go.addEventListener('click', function () {
      go.disabled = true;
      Promise.resolve().then(onUpdate).catch(function () { /* 開けなくても案内は残す */ }).then(function () { go.disabled = false; });
    });
    row.appendChild(go);
    card.appendChild(row);
    wrap.appendChild(card);
    doc.body.appendChild(wrap);
    return wrap;
  }

  /**
   * opts: { app, iosAppId, androidPackage, configUrl, storeVersionUrl, currentVersion?, platform?, colors?, avoidSelector?, androidStoreUrl? }
 * config.legacyMaxVersion は文字列か { ios, android }（OS ごとに違うとき）。
   * 失敗は全部飲み込む（null を返す）。
   */
  function start(opts) {
    var platform = (opts && opts.platform) || nativePlatform();
    if (!platform) return Promise.resolve(null);
    var colors = (opts && opts.colors) || { text: '#3a2f2a', accent: '#3a2f2a' };
    var p = plugin();
    var dismissed = readDismissed();
    return fetchJson(opts.configUrl)
      .catch(function () { return null; })
      .then(function (config) {
        config = config || {};
        if (p) {
          return withTimeout(p.getAppUpdateInfo({ country: 'jp' })).then(function (info) {
            return decideFromStore(platform, info, config, dismissed);
          });
        }
        var storeVersion = platform === 'ios'
          ? fetchJson(opts.storeVersionUrl).then(function (body) { return body && body.ios; })
          : Promise.resolve(config.androidLiveVersion || null);
        return storeVersion.then(function (v) {
          return decideWithoutPlugin(platform, opts.currentVersion || null, v, config, dismissed);
        });
      })
      .then(function (prompt) {
        if (!prompt) return null;
        if (prompt.kind !== 'required') {
          try {
            if (root.sessionStorage.getItem(SHOWN_KEY) === prompt.dismissKey) return null;
            root.sessionStorage.setItem(SHOWN_KEY, prompt.dismissKey);
          } catch (e) { /* 覚えられなくても出すだけ */ }
        }
        var show = function () {
          render(prompt, function () {
            return p ? startUpdate(platform, p, opts) : openStoreWithoutPlugin(platform, opts);
          }, function () { writeDismissed(prompt.dismissKey); }, colors, opts.avoidSelector);
        };
        if (root.document.body) show();
        else root.document.addEventListener('DOMContentLoaded', show);
        return prompt;
      })
      .catch(function () { return null; });
  }

  return {
    DISMISS_KEY: DISMISS_KEY,
    compareVersions: compareVersions,
    decideFromStore: decideFromStore,
    decideWithoutPlugin: decideWithoutPlugin,
    start: start
  };
});
