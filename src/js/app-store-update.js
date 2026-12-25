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
 *   - 見せ方は右上のアイコン＋赤いバッジ。押すと「(アプリ名)のバージョンアップしてください」（2026-12-25 りんく）。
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

  var BADGE_ID = 'kimito-app-update-badge';
  var STYLE_ID = 'kimito-app-update-style';
  var ICON = '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" ' +
    'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="4" width="14" height="17" rx="2"/>' +
    '<path d="M9 4h6v3H9z"/><path d="m9 13 2 2 4-4"/></svg>';

  function ensureStyle(doc, colors) {
    if (doc.getElementById(STYLE_ID) || !doc.head) return;
    var st = doc.createElement('style');
    st.id = STYLE_ID;
    st.textContent = [
      '#' + BADGE_ID + '{position:relative;flex:0 0 auto;display:inline-flex;align-items:center;justify-content:center;width:44px;height:44px;',
      'padding:0;border:0;border-radius:999px;background:transparent;color:' + colors.text + ';cursor:pointer;-webkit-tap-highlight-color:transparent;touch-action:manipulation;}',
      // 帯の中では、アイコンの余白のぶん左右を詰めて、アプリ名が切れないようにする（押せる幅は 40×44 のまま）。
      '#' + BADGE_ID + ':not([data-floating]){width:40px;margin:0 -4px;}',
      '#' + BADGE_ID + '[data-floating]{position:fixed;z-index:10000;top:calc(8px + env(safe-area-inset-top, 0px));right:12px;',
      'background:#fff;border:1px solid rgb(0 0 0 / 0.1);box-shadow:0 4px 12px rgb(0 0 0 / 0.12);}',
      '#' + BADGE_ID + ' .kimito-app-update-dot{position:absolute;top:2px;right:0;min-width:18px;height:18px;padding:0 5px;box-sizing:border-box;',
      'border-radius:999px;background:rgb(220 38 38);color:#fff;font:700 11px/18px system-ui,sans-serif;text-align:center;box-shadow:0 0 0 2px #fff;}',
      '#' + ROOT_ID + '[data-kind="optional"]{position:fixed;z-index:10001;right:12px;width:min(288px, calc(100vw - 24px));box-sizing:border-box;',
      'padding:14px 16px;border-radius:14px;background:#fff;color:' + colors.text + ';border:1px solid rgb(0 0 0 / 0.1);',
      'box-shadow:0 12px 30px rgb(0 0 0 / 0.18);font-family:system-ui,sans-serif;line-height:1.5;}'
    ].join('');
    doc.head.appendChild(st);
  }

  function button(doc, label, css, onClick) {
    var b = doc.createElement('button');
    b.type = 'button';
    b.textContent = label;
    b.style.cssText = 'flex:1;min-height:44px;border-radius:10px;font-size:15px;font-weight:700;cursor:pointer;' + css;
    b.addEventListener('click', onClick);
    return b;
  }

  /** 更新が必須のときだけ。画面を覆い「あとで」を出さない（ルール5）。 */
  function renderRequired(doc, prompt, onUpdate, colors) {
    var wrap = doc.createElement('div');
    wrap.id = ROOT_ID;
    wrap.setAttribute('data-kind', 'required');
    wrap.style.cssText = 'position:fixed;inset:0;z-index:10001;display:flex;align-items:center;justify-content:center;padding:16px;background:rgb(0 0 0 / 0.55);';
    var card = doc.createElement('div');
    card.setAttribute('role', 'dialog');
    card.setAttribute('aria-modal', 'true');
    card.setAttribute('aria-labelledby', ROOT_ID + '-title');
    card.setAttribute('data-testid', 'app-update-prompt');
    card.style.cssText = 'width:100%;max-width:448px;box-sizing:border-box;padding:16px;border-radius:16px;background:#fff;color:' + colors.text +
      ';border:1px solid rgb(0 0 0 / 0.08);box-shadow:0 12px 30px rgb(0 0 0 / 0.18);font-family:system-ui,sans-serif;line-height:1.5;';
    var title = doc.createElement('p');
    title.id = ROOT_ID + '-title';
    title.style.cssText = 'margin:0;font-size:16px;font-weight:700;color:' + colors.accent + ';';
    title.textContent = 'アプリの更新が必要です';
    card.appendChild(title);
    [prompt.note, 'この版のままでは使えません。'].forEach(function (line) {
      if (!line) return;
      var p = doc.createElement('p');
      p.style.cssText = 'margin:4px 0 0;font-size:14px;';
      p.textContent = line;
      card.appendChild(p);
    });
    var row = doc.createElement('div');
    row.style.cssText = 'display:flex;gap:8px;margin-top:12px;';
    var go = button(doc, '更新する', 'border:0;color:#fff;background:' + colors.accent + ';', function () {
      Promise.resolve().then(onUpdate).catch(function () { /* 開けなくても画面は残す */ });
    });
    row.appendChild(go);
    card.appendChild(row);
    wrap.appendChild(card);
    doc.body.appendChild(wrap);
    return wrap;
  }

  /**
   * ふだんの更新（2026-12-25 りんく、全アプリ共通）: 画面右上のアイコンに赤いバッジを付け、
   * 押すと「(アプリ名)のバージョンアップしてください」が出る。見本はココナラの右上の「やることリスト」。
   * 勝手に開く下のカードはやめた。バッジは opts.badgeHost（ヘッダー）の中、無ければ右上に浮かせる。
   */
  function renderBadge(doc, prompt, onUpdate, onLater, colors, opts) {
    ensureStyle(doc, colors);
    var badge = doc.createElement('button');
    badge.type = 'button';
    badge.id = BADGE_ID;
    badge.setAttribute('data-testid', 'app-update-badge');
    badge.setAttribute('aria-label', 'やること 1件');
    badge.setAttribute('aria-expanded', 'false');
    badge.setAttribute('aria-controls', ROOT_ID);
    badge.innerHTML = ICON + '<span class="kimito-app-update-dot">1</span>';

    var panel = doc.createElement('div');
    panel.id = ROOT_ID;
    panel.hidden = true;
    panel.setAttribute('data-kind', 'optional');
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-labelledby', ROOT_ID + '-title');
    panel.setAttribute('data-testid', 'app-update-prompt');
    var label = doc.createElement('p');
    label.style.cssText = 'margin:0;font-size:12px;opacity:.7;';
    label.textContent = 'やること';
    panel.appendChild(label);
    var title = doc.createElement('p');
    title.id = ROOT_ID + '-title';
    title.style.cssText = 'margin:2px 0 0;font-size:15px;font-weight:700;color:' + colors.accent + ';';
    title.textContent = (opts.appName || 'アプリ') + 'のバージョンアップしてください';
    panel.appendChild(title);
    if (prompt.note) {
      var note = doc.createElement('p');
      note.style.cssText = 'margin:4px 0 0;font-size:14px;';
      note.textContent = prompt.note;
      panel.appendChild(note);
    }
    var row = doc.createElement('div');
    row.style.cssText = 'display:flex;gap:8px;margin-top:12px;';
    var close = function () {
      panel.hidden = true;
      badge.setAttribute('aria-expanded', 'false');
    };
    row.appendChild(button(doc, 'あとで', 'background:#fff;color:' + colors.accent + ';border:1px solid rgb(0 0 0 / 0.15);', function () {
      onLater();
      badge.remove();
      panel.remove();
    }));
    var go = button(doc, '更新する', 'border:0;color:#fff;background:' + colors.accent + ';', function () {
      go.disabled = true;
      Promise.resolve().then(onUpdate).catch(function () { /* 開けなくても案内は残す */ }).then(function () { go.disabled = false; });
    });
    row.appendChild(go);
    panel.appendChild(row);

    badge.addEventListener('click', function () {
      if (!panel.hidden) { close(); return; }
      var r = badge.getBoundingClientRect();
      panel.style.top = Math.round(r.bottom + 6) + 'px';
      panel.hidden = false;
      badge.setAttribute('aria-expanded', 'true');
    });
    doc.addEventListener('pointerdown', function (e) {
      if (panel.hidden || panel.contains(e.target) || badge.contains(e.target)) return;
      close();
    });

    var host = opts.badgeHost ? doc.querySelector(opts.badgeHost) : null;
    if (host) {
      var before = opts.badgeBefore ? host.querySelector(opts.badgeBefore) : null;
      host.insertBefore(badge, before && before.parentNode === host ? before : null);
    } else {
      badge.setAttribute('data-floating', '');
      doc.body.appendChild(badge);
    }
    doc.body.appendChild(panel);
    return badge;
  }

  function render(prompt, onUpdate, onLater, colors, opts) {
    var doc = root.document;
    if (!doc || !doc.body || doc.getElementById(ROOT_ID)) return null;
    return prompt.kind === 'required'
      ? renderRequired(doc, prompt, onUpdate, colors)
      : renderBadge(doc, prompt, onUpdate, onLater, colors, opts || {});
  }

  /**
   * opts: { app, appName, iosAppId, androidPackage, configUrl, storeVersionUrl, currentVersion?, platform?, colors?,
   *         badgeHost?（バッジを入れるヘッダー）, badgeBefore?（その中でこの要素の前に入れる）, androidStoreUrl? }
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
        var tries = 0;
        var show = function () {
          // ヘッダーは app.js が描く。まだ無ければ少し待つ（最後は右上に浮かせる）。
          var doc = root.document;
          if (prompt.kind !== 'required' && opts.badgeHost && !doc.querySelector(opts.badgeHost) && tries++ < 10) {
            setTimeout(show, 200);
            return;
          }
          render(prompt, function () {
            return p ? startUpdate(platform, p, opts) : openStoreWithoutPlugin(platform, opts);
          }, function () { writeDismissed(prompt.dismissKey); }, colors, opts);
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
