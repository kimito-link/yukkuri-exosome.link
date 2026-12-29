/**
 * 画面の更新案内。
 *
 * Web（このサイトの新しいデプロイ）:
 *   このファイルに焼き込んだ webBuild と、no-store で取り直した /app-release.json を比べる。
 *   HTML や JS が WebView に残っていても、JSON だけ新しければ「画面が新しくなりました」［読み込み直す］を出す。
 *   ストアの更新（「新しい版のアプリがあります」［更新する］）と取り違えないよう、言葉を分けている。
 *   ストアの審査は不要。本番の Web を出したあと、いま入っている iOS / Android アプリにも届く
 *   （どちらも https://exosome.kimito.link を表示しているため）。
 *
 * ストアのアプリ本体（殻）:
 *   js/app-store-update.js に任せる（りんくの全アプリ共通ルール 2026-12-22。kimito.link・Voice と同じ部品）。
 *   ストアで実際に公開された版があるときだけ「新しい版のアプリがあります」と一言を出す（審査中は出さない）。
 *   殻の版は、iOS は WKUserScript が sessionStorage に、Android の TWA は起動 URL の ye_shell_ver で教える。
 *   版を教えない古い殻（iOS 0.2.0・Android 0.2.1 まで）は app-update.json の legacyMaxVersion 以下とみなす。
 */
(function () {
    'use strict';

    var YE_WEB_BUILD = '20261025.1';
    // ログイン用シート（SignInWithApple の webAuth）が入った最初の iOS の版
    var IOS_SHEET_SINCE = '0.2.2';
    var SELF = (document.currentScript && document.currentScript.src) || '';
    var ROOT = SELF.replace(/js\/app-update\.js(\?.*)?$/, '');

    /**
     * iOS 0.2.2 は版を教えられない（2026-12-29 りんくの iPhone で 0.2.2 なのに「0.2.0 以前 → 0.2.2」と出た）。
     * ★原因: Capacitor 8.5 のひな型では SceneDelegate が CAPBridgeViewController() を直接作るので、
     *   Main.storyboard を差し替えた YeBridgeViewController（版を sessionStorage に入れる WKUserScript）が使われない。
     *   次の版からは scripts/patch-ios-webview.mjs が SceneDelegate も直す。
     * 出ている 0.2.2 のために、ログイン用シートの部品（SignInWithApple）が入っているかで見分ける。
     * この部品は 0.2.2 で初めて入った（#128）ので、あれば 0.2.2 以上。0.2.0・0.2.1 には無い。
     */
    function guessIosShellVersion() {
        try {
            if (sessionStorage.getItem('ye_shell_ver')) return;
            var c = window.Capacitor;
            if (!c || typeof c.isNativePlatform !== 'function' || !c.isNativePlatform()) return;
            if (typeof c.getPlatform !== 'function' || c.getPlatform() !== 'ios') return;
            if (typeof c.isPluginAvailable !== 'function' || !c.isPluginAvailable('SignInWithApple')) return;
            sessionStorage.setItem('ye_shell', 'ios');
            sessionStorage.setItem('ye_shell_ver', IOS_SHEET_SINCE);
        } catch (e) {}
    }

    function captureShellHint() {
        var params;
        try { params = new URLSearchParams(location.search); }
        catch (e) { return; }
        var platform = params.get('ye_shell');
        var ver = params.get('ye_shell_ver');
        var play = params.get('ye_play');
        if (platform && ver) {
            try {
                sessionStorage.setItem('ye_shell', platform);
                sessionStorage.setItem('ye_shell_ver', ver);
                // Android の TWA が起動前に Play のアプリ内更新 API で確かめた答え（available / none）。
                // 答えが付かなかった起動（時間切れ・失敗）では、前の答えを持ち越さない。
                if (play === 'available' || play === 'none') sessionStorage.setItem('ye_play', play);
                else sessionStorage.removeItem('ye_play');
            } catch (e) {}
        }
        guessIosShellVersion();
        if (!params.has('ye_shell') && !params.has('ye_shell_ver') && !params.has('ye_fresh') && !params.has('ye_play')) return;
        params.delete('ye_shell');
        params.delete('ye_shell_ver');
        params.delete('ye_fresh');
        params.delete('ye_play');
        var next = params.toString();
        try {
            history.replaceState(null, '', location.pathname + (next ? '?' + next : '') + location.hash);
        } catch (e) {}
    }

    function shellHint() {
        try {
            return {
                platform: sessionStorage.getItem('ye_shell') || '',
                version: sessionStorage.getItem('ye_shell_ver') || ''
            };
        } catch (e) {
            return { platform: '', version: '' };
        }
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

    function showBanner(opts) {
        if (document.getElementById('ye-update-banner')) return;
        var key = opts.key || 'web';
        try {
            if (sessionStorage.getItem('ye-update-dismissed') === key) return;
        } catch (e) {}
        var bar = document.createElement('div');
        bar.id = 'ye-update-banner';
        bar.className = 'ye-update';
        bar.setAttribute('role', 'status');
        var text = document.createElement('p');
        text.className = 'ye-update__text';
        text.textContent = opts.message;
        bar.appendChild(text);
        if (opts.href) {
            var link = document.createElement('a');
            link.className = 'ye-update__go';
            link.href = opts.href;
            link.rel = 'noopener';
            link.textContent = 'ストアを開く';
            bar.appendChild(link);
        } else {
            var go = document.createElement('button');
            go.type = 'button';
            go.className = 'ye-update__go';
            go.textContent = '読み込み直す';
            go.addEventListener('click', function () {
                var url;
                try { url = new URL(location.href); }
                catch (e) { location.reload(); return; }
                url.searchParams.set('ye_fresh', String(Date.now()));
                location.replace(url.pathname + url.search + url.hash);
            });
            bar.appendChild(go);
        }
        var later = document.createElement('button');
        later.type = 'button';
        later.className = 'ye-update__later';
        later.textContent = 'あとで';
        later.addEventListener('click', function () {
            try { sessionStorage.setItem('ye-update-dismissed', key); } catch (e) {}
            bar.remove();
        });
        bar.appendChild(later);
        document.body.appendChild(bar);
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
                        showBanner({
                            key: 'sw',
                            message: '画面が新しくなりました'
                        });
                    }
                });
            });
        }).catch(function () {});
    }

    function checkRelease() {
        if (!ROOT) return;
        fetch(ROOT + 'app-release.json', { cache: 'no-store', credentials: 'same-origin' })
            .then(function (res) { return res.ok ? res.json() : null; })
            .then(function (data) {
                if (!data) return;
                if (data.webBuild && data.webBuild !== YE_WEB_BUILD) {
                    showBanner({
                        key: 'web:' + data.webBuild,
                        message: '画面が新しくなりました'
                    });
                }
            })
            .catch(function () {});
    }

    /** アプリの中か・どの OS か。版を教えない古い殻も拾う（iOS は Capacitor、Android の TWA は参照元）。 */
    function shellPlatform(hint) {
        if (hint.platform === 'ios' || hint.platform === 'android') return hint.platform;
        try {
            var c = window.Capacitor;
            if (c && typeof c.isNativePlatform === 'function' && c.isNativePlatform() && c.getPlatform() === 'ios') return 'ios';
        } catch (e) {}
        if (String(document.referrer || '').indexOf('android-app://com.kimito.link.yukkuriexosome') === 0) {
            try { sessionStorage.setItem('ye_shell', 'android'); } catch (e) {}
            return 'android';
        }
        return '';
    }

    function checkStoreUpdate() {
        var hint = shellHint();
        var platform = shellPlatform(hint);
        if (!platform || !ROOT) return;
        var play = '';
        try { play = sessionStorage.getItem('ye_play') || ''; } catch (e) {}
        // Play が「この端末にはまだ届いていない」と言うときは出さない（押しても更新できない）
        if (platform === 'android' && play === 'none') return;
        var playUrl = 'https://play.google.com/store/apps/details?id=com.kimito.link.yukkuriexosome';
        // 版を教える TWA には yukkuriexosome://update（UpdateActivity → Play のアプリ内更新）がある。
        // 入口の無い古い TWA では、Chrome が browser_fallback_url（Play のページ）を開く。
        var androidStoreUrl = hint.version
            ? 'intent://update#Intent;scheme=yukkuriexosome;package=com.kimito.link.yukkuriexosome;S.browser_fallback_url=' + encodeURIComponent(playUrl) + ';end'
            : 'market://details?id=com.kimito.link.yukkuriexosome';
        // 先にシリーズ共通の決まり（kimito-app-update-core.js）を読み、そのあと app-store-update.js を読む
        var core = document.createElement('script');
        core.src = ROOT + 'js/kimito-app-update-core.js';
        core.defer = true;
        core.onload = function () { document.head.appendChild(s); };
        var s = document.createElement('script');
        s.src = ROOT + 'js/app-store-update.js';
        s.defer = true;
        s.onload = function () {
            if (!window.KimitoAppUpdate) return;
            window.KimitoAppUpdate.start({
                app: 'exosome',
                platform: platform,
                currentVersion: hint.version || null,
                iosAppId: '6775201794',
                androidPackage: 'com.kimito.link.yukkuriexosome',
                androidStoreUrl: androidStoreUrl,
                configUrl: ROOT + 'app-update.json',
                storeVersionUrl: 'https://kimito.link/api/app-version/store/?app=exosome',
                colors: { text: '#2e2622', accent: '#2e2622' },
                avoidSelector: '.app-tabs',
                // ふだんの案内は右上（アカウントの左）のアイコン＋赤いバッジ（2026-12-25 りんく、全アプリ共通の形）
                badge: { host: '.app-brand', before: '.app-brand__account', appName: 'ゆっくりエクソソーム' }
            });
        };
        document.head.appendChild(core);
    }

    captureShellHint();
    watchServiceWorker();
    checkRelease();
    try { checkStoreUpdate(); } catch (e) {}
    document.addEventListener('visibilitychange', function () {
        if (document.visibilityState === 'visible') checkRelease();
    });

    window.YEAppUpdate = {
        webBuild: YE_WEB_BUILD,
        compareVersions: compareVersions
    };
})();
