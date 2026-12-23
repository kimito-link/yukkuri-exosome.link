/**
 * 画面の更新案内（アプリ共通ルール「新しい版が出たら更新を促す」2026-12-22）。
 *
 * 1) ストアのアプリ本体が古いとき（iOS / Android）:
 *    「App Store（Google Play）に新しい版があります」＋何が良くなったかの一言＋ボタン1つ。
 *    - 最新の版・一言・必須の下限は /app-release.json（shell / note / required）。
 *    - iOS は /api/store-version（App Store の公開中の版を Apple の lookup から読む）が
 *      その版に届いているときだけ出す＝審査中の版では出さない。
 *    - Android は起動時に Play のアプリ内更新 API で確かめた結果（ye_play=available|none）を
 *      TWA が起動 URL に付けてくる。none のときは出さない。ボタンはアプリ内更新を開き、
 *      使えない端末・古い版では Google Play のページを開く。
 *    - 版を送ってこない古いアプリ（iOS 0.2.1 まで・Android 0.2.0 まで）は
 *      app-release.json の unreported の版とみなす。
 *    - 「あとで」で閉じた版は、その版のあいだは二度と出さない（localStorage）。
 *    - required より古いときだけ、閉じられない「更新が必要です」を出す。
 *
 * 2) Web（このサイトの新しいデプロイ）:
 *    このファイルに焼き込んだ webBuild と /app-release.json の webBuild を比べ、
 *    違えば「新しいバージョンがあります」→ 再読み込み。ストアの審査は要らない。
 *
 * どの確認も、失敗したら何も出さずに終わる（アプリはふつうに使える）。
 */
(function () {
    'use strict';

    var YE_WEB_BUILD = '20261222.1';
    var ANDROID_PACKAGE = 'com.kimito.link.yukkuriexosome';
    var SELF = (document.currentScript && document.currentScript.src) || '';
    var ROOT = SELF.replace(/js\/app-update\.js(\?.*)?$/, '');

    function ss(op, k, v) {
        try {
            if (op === 'get') return sessionStorage.getItem(k) || '';
            sessionStorage.setItem(k, v);
        } catch (e) {}
        return '';
    }

    function ls(op, k, v) {
        try {
            if (op === 'get') return localStorage.getItem(k) || '';
            localStorage.setItem(k, v);
        } catch (e) {}
        return '';
    }

    /** 起動 URL に乗ってきたシェルの情報を sessionStorage に移し、URL からは消す。 */
    function captureShellHint() {
        var params;
        try { params = new URLSearchParams(location.search); }
        catch (e) { return; }
        var platform = params.get('ye_shell');
        var ver = params.get('ye_shell_ver');
        var play = params.get('ye_play');
        if (platform && ver) {
            ss('set', 'ye_shell', platform);
            ss('set', 'ye_shell_ver', ver);
        }
        if (play === 'available' || play === 'none') ss('set', 'ye_play', play);
        // 起動し直して Play の答えが付かなかった（時間切れ・失敗）ときは、前の答えを持ち越さない
        else if (platform) ss('set', 'ye_play', '');
        // 版を送らない古い Android アプリ（TWA）は、最初のページの referrer で分かる。
        try {
            if (!ss('get', 'ye_shell') && String(document.referrer).indexOf('android-app://' + ANDROID_PACKAGE) === 0) {
                ss('set', 'ye_shell', 'android');
            }
        } catch (e) {}
        var keys = ['ye_shell', 'ye_shell_ver', 'ye_fresh', 'ye_play'];
        var had = false;
        for (var i = 0; i < keys.length; i++) {
            if (params.has(keys[i])) { had = true; params.delete(keys[i]); }
        }
        if (!had) return;
        var next = params.toString();
        try {
            history.replaceState(history.state, '', location.pathname + (next ? '?' + next : '') + location.hash);
        } catch (e) {}
    }

    /** いま動いているストアのアプリ。ブラウザなら platform は ''。 */
    function shellInfo() {
        var platform = ss('get', 'ye_shell');
        var version = ss('get', 'ye_shell_ver');
        if (!platform) {
            try {
                var cap = window.Capacitor;
                if (cap && cap.isNativePlatform && cap.isNativePlatform() && cap.getPlatform && cap.getPlatform() === 'ios') {
                    platform = 'ios';
                }
            } catch (e) {}
        }
        if (platform !== 'ios' && platform !== 'android') platform = '';
        return { platform: platform, version: version, play: ss('get', 'ye_play') };
    }

    /** "1.2.3" を比較。a < b なら -1。 */
    function compareVersions(a, b) {
        var pa = String(a || '').split('.');
        var pb = String(b || '').split('.');
        var n = Math.max(pa.length, pb.length, 3);
        for (var i = 0; i < n; i++) {
            var da = parseInt(pa[i], 10);
            var db = parseInt(pb[i], 10);
            if (isNaN(da)) da = 0;
            if (isNaN(db)) db = 0;
            if (da < db) return -1;
            if (da > db) return 1;
        }
        return 0;
    }

    function pick(obj, key) {
        return obj && typeof obj === 'object' && typeof obj[key] === 'string' ? obj[key] : '';
    }

    /**
     * ストアのアプリの案内を出すか決める（画面に触らない。テストから呼ぶ）。
     * shell: { platform, version, play }  release: app-release.json  liveIos: App Store の公開中の版（不明なら ''）
     * 返り値: null（出さない）か { mode: 'notice'|'required', platform, latest, note, href }
     */
    function decideStoreNotice(shell, release, liveIos) {
        if (!shell || !shell.platform || !release) return null;
        var p = shell.platform;
        var latest = pick(release.shell, p);
        if (!latest) return null;
        var current = shell.version || pick(release.unreported, p);
        if (!current) return null;
        var required = pick(release.required, p);
        var mustUpdate = !!required && compareVersions(current, required) < 0;
        if (!mustUpdate && compareVersions(current, latest) >= 0) return null;
        // 審査中の版で出さない（iOS は App Store で公開中の版がそこまで届いているか見る）
        var need = mustUpdate ? required : latest;
        if (p === 'ios' && (!liveIos || compareVersions(liveIos, need) < 0)) return null;
        // Play が「この端末にはまだ届いていない」と言うときは、必須でも出さない（押しても更新できず閉じ込めてしまう）
        if (p === 'android' && shell.play === 'none') return null;
        var storeUrl = pick(release.storeUrl, p);
        var href = storeUrl;
        if (p === 'android' && shell.version) {
            // 版を送ってくる TWA にはアプリ内更新の入口（yukkuriexosome://update）がある。
            // 入口の無い版・端末では Chrome が browser_fallback_url（Play のページ）を開く。
            href = 'intent://update#Intent;scheme=yukkuriexosome;package=' + ANDROID_PACKAGE +
                ';S.browser_fallback_url=' + encodeURIComponent(storeUrl) + ';end';
        }
        if (!href) return null;
        return {
            mode: mustUpdate ? 'required' : 'notice',
            platform: p,
            latest: latest,
            note: pick(release.note, p),
            href: href
        };
    }

    function dismissedKey(key) { return 'ye-update-dismissed:' + key; }

    /** 出したら true。「あとで」済み・すでに出ているときは false。 */
    function showBanner(opts) {
        var existing = document.getElementById('ye-update-banner');
        if (existing) {
            // 必須の案内は、先に出ていたふつうの案内（Web の更新など）を置きかえる
            if (!opts.required || /ye-update--required/.test(existing.className)) return false;
            existing.remove();
        }
        var key = opts.key || 'web';
        if (!opts.required && ls('get', dismissedKey(key))) return false;
        var bar = document.createElement('div');
        bar.id = 'ye-update-banner';
        bar.className = opts.required ? 'ye-update ye-update--required' : 'ye-update';
        bar.setAttribute('role', opts.required ? 'alertdialog' : 'status');
        if (opts.required) bar.setAttribute('aria-modal', 'true');
        var body = document.createElement('div');
        body.className = 'ye-update__body';
        var text = document.createElement('p');
        text.className = 'ye-update__text';
        text.textContent = opts.message;
        body.appendChild(text);
        if (opts.note) {
            var note = document.createElement('p');
            note.className = 'ye-update__note';
            note.textContent = opts.note;
            body.appendChild(note);
        }
        bar.appendChild(body);
        var actions = document.createElement('div');
        actions.className = 'ye-update__actions';
        if (opts.href) {
            var link = document.createElement('a');
            link.className = 'ye-update__go';
            link.href = opts.href;
            link.rel = 'noopener';
            // iOS の WKWebView は apps.apple.com を中で開いてしまうので、新しい窓にして App Store アプリへ渡す
            if (opts.newWindow) link.target = '_blank';
            link.textContent = '更新する';
            actions.appendChild(link);
        } else {
            var go = document.createElement('button');
            go.type = 'button';
            go.className = 'ye-update__go';
            go.textContent = '更新する';
            go.addEventListener('click', function () {
                var url;
                try { url = new URL(location.href); }
                catch (e) { location.reload(); return; }
                url.searchParams.set('ye_fresh', String(Date.now()));
                location.replace(url.pathname + url.search + url.hash);
            });
            actions.appendChild(go);
        }
        if (!opts.required) {
            var later = document.createElement('button');
            later.type = 'button';
            later.className = 'ye-update__later';
            later.textContent = 'あとで';
            later.addEventListener('click', function () {
                ls('set', dismissedKey(key), '1');
                bar.remove();
            });
            actions.appendChild(later);
        }
        bar.appendChild(actions);
        document.body.appendChild(bar);
        return true;
    }

    function watchServiceWorker() {
        if (!('serviceWorker' in navigator) || !ROOT) return;
        navigator.serviceWorker.register(ROOT + 'sw.js', { scope: ROOT || '/' }).then(function (reg) {
            if (reg.update) reg.update().catch(function () {});
            reg.addEventListener('updatefound', function () {
                var worker = reg.installing;
                if (!worker) return;
                worker.addEventListener('statechange', function () {
                    if (worker.state === 'installed' && navigator.serviceWorker.controller) {
                        showBanner({ key: 'sw:' + YE_WEB_BUILD, message: '新しいバージョンがあります' });
                    }
                });
            });
        }).catch(function () {});
    }

    function fetchJson(path) {
        return fetch(ROOT + path, { cache: 'no-store', credentials: 'same-origin' })
            .then(function (res) { return res.ok ? res.json() : null; })
            .catch(function () { return null; });
    }

    function showStoreNotice(d) {
        var storeName = d.platform === 'android' ? 'Google Play' : 'App Store';
        return showBanner({
            key: 'shell:' + d.platform + ':' + d.latest,
            required: d.mode === 'required',
            message: d.mode === 'required'
                ? 'この版のアプリは使えなくなりました。' + storeName + ' で更新してください'
                : storeName + ' に新しい版（' + d.latest + '）があります',
            note: d.note,
            href: d.href,
            newWindow: d.platform === 'ios'
        });
    }

    function checkRelease() {
        if (!ROOT) return;
        fetchJson('app-release.json').then(function (data) {
            if (!data) return;
            var shell = shellInfo();
            var store = shell.platform
                ? (shell.platform === 'ios' ? fetchJson('api/store-version') : Promise.resolve(null))
                : Promise.resolve(null);
            return store.then(function (live) {
                var d = decideStoreNotice(shell, data, pick(live, 'ios'));
                // ストアの案内を出したら Web の案内は重ねない。「あとで」済みなら Web の案内は出してよい
                if (d && showStoreNotice(d)) return;
                if (data.webBuild && data.webBuild !== YE_WEB_BUILD) {
                    showBanner({ key: 'web:' + data.webBuild, message: '新しいバージョンがあります' });
                }
            });
        }).catch(function () {});
    }

    captureShellHint();
    watchServiceWorker();
    checkRelease();
    document.addEventListener('visibilitychange', function () {
        if (document.visibilityState === 'visible') checkRelease();
    });

    window.YEAppUpdate = {
        webBuild: YE_WEB_BUILD,
        compareVersions: compareVersions,
        decideStoreNotice: decideStoreNotice
    };
})();
