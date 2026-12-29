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
 * 2026-12-25: 右上のアイコン＋赤いバッジの形（opts.badge・renderBadge）をここで先に足した。Voice・kimito.link は各プロジェクトで合わせる。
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

  // 「出すか・必須か」と版の比べ方はシリーズ共通の js/kimito-app-update-core.js（本家 kimito.link から自動同期）。
  // app-update.js がこのファイルより先に読む。Node（テスト）では require で読む。
  var core = root.KimitoAppUpdateCore ||
    (typeof module === 'object' && module.exports && typeof require === 'function' ? require('./kimito-app-update-core.js') : null);

  /** "1.0.10" と "1.0.9" を数字で比べる。a が新しければ正。★正本は kimito-app-update-core.js */
  function compareVersions(a, b) {
    return core ? core.compareKimitoVersions(a, b) : 0;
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

  /**
   * 「いまの版 0.2.1 → 新しい版 0.2.2」（2026-12-29 りんく「バージョンとかだせないの？」）。
   * 分からない側は出さない（Android の Play は新しい版の名前を教えない）。
   */
  function versionLine(prompt) {
    var cur = prompt && prompt.currentVersion;
    var next = prompt && prompt.storeVersion;
    if (cur && next) return 'いまの版 ' + cur + ' → 新しい版 ' + next;
    if (next) return '新しい版 ' + next;
    if (cur) return 'いまの版 ' + cur;
    return '';
  }

  function appendVersionLine(doc, parent, prompt) {
    var text = versionLine(prompt);
    if (!text) return;
    var p = doc.createElement('p');
    p.setAttribute('data-app-update-versions', '');
    p.style.cssText = 'margin:4px 0 0;font-size:13px;opacity:.75;font-variant-numeric:tabular-nums;';
    p.textContent = text;
    parent.appendChild(p);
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
    if (!core) return null; // 共通の決まりが読めないときは出さない（アプリはふつうに使える）
    var kind = core.decideKimitoUpdate({
      currentVersion: info.currentVersionName,
      // iOS は公開中の版名が分かる。Android（Play のアプリ内更新）は「新しい版あり」だけ分かる
      storeVersion: platform === 'ios' ? (info.availableVersionName || null) : null,
      // ★2026-12-29 neon レビュー: iOS で版名が空・読めないのに「新しい版あり」を信じると、版の比べ合いと
      //   最低限の版の確かめを飛ばして案内（必須にも）が出る。「新しい版あり」だけで決めてよいのは
      //   版名を返さない Android（Play のアプリ内更新）だけ。iOS は版名を比べて決める。
      storeHasNewer: platform === 'android',
      minimumVersion: minimumOf(config, platform),
      dismissed: dismissed === key
    });
    if (kind === 'none') return null;
    return {
      kind: kind,
      dismissKey: key,
      note: findNote(config, platform, info.availableVersionName, info.availableVersionCode),
      legacy: false,
      currentVersion: info.currentVersionName || null,
      // Android（Play）は新しい版の名前を教えない
      storeVersion: platform === 'ios' ? (info.availableVersionName || null) : null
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
    if (!core) return null;
    var key = platform + ':' + storeVersion;
    // 版が分からないときは「legacyMaxVersion 以下」なので、上限を渡せば比べ方がそのまま正しくなる
    var kind = core.decideKimitoUpdate({
      currentVersion: current,
      storeVersion: storeVersion,
      minimumVersion: minimumOf(config, platform),
      dismissed: dismissed === key
    });
    if (kind === 'none') return null;
    return {
      kind: kind, dismissKey: key, note: findNote(config, platform, storeVersion, null), legacy: true,
      // 版を教えない古い殻は番号が分からないので「0.2.0 以前」と出す
      currentVersion: currentVersion || (legacy ? legacy + ' 以前' : null),
      storeVersion: storeVersion
    };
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
    appendVersionLine(doc, card, prompt);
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

  var BADGE_ID = 'kimito-app-update-badge';
  var PANEL_ID = 'kimito-app-update-panel';
  var SVG_NS = 'http://www.w3.org/2000/svg';

  /** やることリストの線画アイコン（クリップボード＋チェック）。絵文字は使わない。 */
  function todoIcon(doc) {
    var svg = doc.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('width', '24');
    svg.setAttribute('height', '24');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '1.8');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true');
    ['M9 4h6v3H9z', 'M15 5.5h2.5A1.5 1.5 0 0 1 19 7v12.5a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 5 19.5V7a1.5 1.5 0 0 1 1.5-1.5H9', 'M8.5 13.5l2.3 2.3 4.7-4.8'].forEach(function (d) {
      var path = doc.createElementNS(SVG_NS, 'path');
      path.setAttribute('d', d);
      svg.appendChild(path);
    });
    return svg;
  }

  /** 右上のアイコンを置く場所を待つ（ヘッダーは別のスクリプトが後から描く）。見つからなければ null。 */
  function waitForHost(selector, tries) {
    return new Promise(function (resolve) {
      var n = 0;
      (function look() {
        var el = null;
        try { el = selector ? root.document.querySelector(selector) : null; } catch (e) { return resolve(null); }
        if (el || n++ >= tries) return resolve(el || null);
        setTimeout(look, 250);
      })();
    });
  }

  /**
   * ふだんの更新案内（2026-12-25 りんく、全アプリでそろえる形）:
   *   画面の右上に「やること」アイコンを出し、まだ見ていない版には赤いバッジを付ける。
   *   押すと「（アプリ名）のバージョンアップしてください」と一言・［あとで］［更新する］が出る。
   *   見本はココナラのアプリ右上の「やることリスト」。勝手に開かない（押したときだけ）。
   *   ［あとで］で閉じた版は赤いバッジを付けない（アイコンだけ残り、いつでも更新できる）。
   * badge: { host: ヘッダーのセレクタ, before?: その中で直前に置く要素のセレクタ, appName }
   * ヘッダーが無いページ（記事・LP・規約など。各ページの右上に別のリンクがある）には置かない。
   * アプリの画面（ヘッダーのあるページ）に戻れば出る。
   */
  function renderBadge(prompt, onUpdate, onLater, colors, badge, quiet) {
    var doc = root.document;
    if (!doc || !doc.body || doc.getElementById(BADGE_ID)) return Promise.resolve(null);
    return waitForHost(badge.host, 12).then(function (host) {
      if (!host || doc.getElementById(BADGE_ID)) return null;
      var btn = doc.createElement('button');
      btn.type = 'button';
      btn.id = BADGE_ID;
      btn.setAttribute('data-testid', 'app-update-badge');
      btn.setAttribute('aria-haspopup', 'dialog');
      btn.setAttribute('aria-expanded', 'false');
      btn.setAttribute('aria-controls', PANEL_ID);
      btn.style.cssText = 'position:relative;flex-shrink:0;display:inline-flex;align-items:center;justify-content:center;width:44px;height:44px;padding:0;' +
        'border:0;border-radius:999px;background:transparent;color:' + colors.text + ';cursor:pointer;touch-action:manipulation;';
      btn.appendChild(todoIcon(doc));
      var dot = doc.createElement('span');
      dot.setAttribute('aria-hidden', 'true');
      dot.textContent = '1';
      dot.style.cssText = 'position:absolute;top:4px;right:4px;min-width:18px;height:18px;padding:0 5px;box-sizing:border-box;border-radius:999px;' +
        'background:#d93025;color:#fff;font:700 11px/14px system-ui,sans-serif;text-align:center;border:2px solid #fff;';
      btn.appendChild(dot);
      var label = function () {
        btn.setAttribute('aria-label', dot.hidden ? 'やること' : 'やること（1件）');
      };
      dot.hidden = !!quiet;
      label();

      var panel = null;
      function close() {
        if (!panel) return;
        panel.remove();
        panel = null;
        btn.setAttribute('aria-expanded', 'false');
        doc.removeEventListener('keydown', onKey);
        doc.removeEventListener('pointerdown', onOutside, true);
      }
      function onKey(e) { if (e.key === 'Escape') { close(); btn.focus(); } }
      function onOutside(e) { if (panel && !panel.contains(e.target) && !btn.contains(e.target)) close(); }
      function open() {
        var r = btn.getBoundingClientRect();
        panel = doc.createElement('div');
        panel.id = PANEL_ID;
        panel.setAttribute('role', 'dialog');
        panel.setAttribute('aria-labelledby', PANEL_ID + '-title');
        panel.setAttribute('data-testid', 'app-update-prompt');
        panel.style.cssText = 'position:fixed;z-index:10002;top:' + Math.round(r.bottom + 8) + 'px;right:max(8px, env(safe-area-inset-right, 0px));' +
          'width:min(360px, calc(100vw - 16px));box-sizing:border-box;padding:16px;border-radius:16px;background:#fff;color:' + colors.text +
          ';border:1px solid rgb(0 0 0 / 0.08);box-shadow:0 12px 30px rgb(0 0 0 / 0.18);font-family:system-ui,sans-serif;line-height:1.5;';
        var head = doc.createElement('p');
        head.style.cssText = 'margin:0 0 8px;font-size:12px;font-weight:700;opacity:.7;';
        head.textContent = 'やること';
        panel.appendChild(head);
        var title = doc.createElement('p');
        title.id = PANEL_ID + '-title';
        title.style.cssText = 'margin:0;font-size:15px;font-weight:700;color:' + colors.accent + ';';
        title.textContent = (badge.appName || 'アプリ') + 'のバージョンアップしてください';
        panel.appendChild(title);
        appendVersionLine(doc, panel, prompt);
        if (prompt.note) {
          var note = doc.createElement('p');
          note.style.cssText = 'margin:4px 0 0;font-size:14px;';
          note.textContent = prompt.note;
          panel.appendChild(note);
        }
        var row = doc.createElement('div');
        row.style.cssText = 'display:flex;gap:8px;margin-top:12px;';
        var btnBase = 'flex:1;min-height:44px;border-radius:10px;font-size:15px;font-weight:700;cursor:pointer;';
        var later = doc.createElement('button');
        later.type = 'button';
        later.textContent = 'あとで';
        later.style.cssText = btnBase + 'background:#fff;color:' + colors.accent + ';border:1px solid rgb(0 0 0 / 0.15);';
        later.addEventListener('click', function () {
          onLater();
          dot.hidden = true;
          label();
          close();
          btn.focus();
        });
        row.appendChild(later);
        var go = doc.createElement('button');
        go.type = 'button';
        go.textContent = '更新する';
        go.style.cssText = btnBase + 'border:0;color:#fff;background:' + colors.accent + ';';
        go.addEventListener('click', function () {
          go.disabled = true;
          Promise.resolve().then(onUpdate).catch(function () { /* 開けなくても案内は残す */ }).then(function () { go.disabled = false; });
        });
        row.appendChild(go);
        panel.appendChild(row);
        doc.body.appendChild(panel);
        btn.setAttribute('aria-expanded', 'true');
        doc.addEventListener('keydown', onKey);
        doc.addEventListener('pointerdown', onOutside, true);
        go.focus();
      }
      btn.addEventListener('click', function () { if (panel) close(); else open(); });

      var before = badge.before ? host.querySelector(badge.before) : null;
      host.insertBefore(btn, before);
      return btn;
    });
  }

  /**
   * opts: { app, iosAppId, androidPackage, configUrl, storeVersionUrl, currentVersion?, platform?, colors?, avoidSelector?, androidStoreUrl?, badge? }
   * badge を渡すと、ふだんの案内は右上のアイコン＋赤いバッジ（renderBadge）。更新必須は今までどおり画面全体。
 * config.legacyMaxVersion は文字列か { ios, android }（OS ごとに違うとき）。
   * 失敗は全部飲み込む（null を返す）。
   */
  function start(opts) {
    var platform = (opts && opts.platform) || nativePlatform();
    if (!platform) return Promise.resolve(null);
    var colors = (opts && opts.colors) || { text: '#3a2f2a', accent: '#3a2f2a' };
    var p = plugin();
    var badge = opts && opts.badge;
    var dismissed = readDismissed();
    // 右上のアイコンの形では、閉じた版もアイコンは残す（赤いバッジだけ消す）ので、判定には渡さない。
    var decideDismissed = badge ? null : dismissed;
    return fetchJson(opts.configUrl)
      .catch(function () { return null; })
      .then(function (config) {
        config = config || {};
        if (p) {
          return withTimeout(p.getAppUpdateInfo({ country: 'jp' })).then(function (info) {
            return decideFromStore(platform, info, config, decideDismissed);
          });
        }
        var storeVersion = platform === 'ios'
          ? fetchJson(opts.storeVersionUrl).then(function (body) { return body && body.ios; })
          : Promise.resolve(config.androidLiveVersion || null);
        return storeVersion.then(function (v) {
          return decideWithoutPlugin(platform, opts.currentVersion || null, v, config, decideDismissed);
        });
      })
      .then(function (prompt) {
        if (!prompt) return null;
        var update = function () {
          return p ? startUpdate(platform, p, opts) : openStoreWithoutPlugin(platform, opts);
        };
        var later = function () { writeDismissed(prompt.dismissKey); };
        if (badge && prompt.kind !== 'required') {
          // アイコンはどのページのヘッダーにも置く（勝手に開かないので、ページごとに出してよい）。
          var showBadge = function () {
            try {
              renderBadge(prompt, update, later, colors, badge, dismissed === prompt.dismissKey).catch(function () { /* 出せないだけ */ });
            } catch (e) { /* 出せないだけ（アプリはふつうに使える） */ }
          };
          if (root.document.body) showBadge();
          else root.document.addEventListener('DOMContentLoaded', showBadge);
          return prompt;
        }
        if (prompt.kind !== 'required') {
          try {
            if (root.sessionStorage.getItem(SHOWN_KEY) === prompt.dismissKey) return null;
            root.sessionStorage.setItem(SHOWN_KEY, prompt.dismissKey);
          } catch (e) { /* 覚えられなくても出すだけ */ }
        }
        var show = function () {
          render(prompt, update, later, colors, opts.avoidSelector);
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
    versionLine: versionLine,
    renderBadge: renderBadge,
    start: start
  };
});
