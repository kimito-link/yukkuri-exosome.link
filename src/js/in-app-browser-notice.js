/**
 * アプリ内ブラウザ（X / LINE / Instagram / Facebook の中のブラウザ）で開いている人に、
 * ふだんのブラウザで開き直してもらう案内（Vanilla JS 版）。
 *
 * ★正本: kimito-link/kimitolink-linktree の shared/kimito-hub/in-app-browser-notice.js
 *   姉妹サービス側のこのファイルは自動同期で上書きされる。直接編集せず、正本を直すこと
 *   （本家 main にマージされると、各姉妹リポに同期 PR が自動で立つ）。
 *   判定と言葉が本家とずれないことを shared/kimito-hub/in-app-browser-notice.test.ts が見張る。
 *
 * ★本家 kimitolink-linktree の写し。作り直していない。
 *   - 判定:   shared/kimito-hub/in-app-browser.ts（正本。isInAppBrowser / detectMobileOs / escapeStrategyFor /
 *             buildAndroidChromeIntentUrl）
 *   - 見た目と言葉: components/InAppBrowserNotice.tsx
 *   本家を直したら、ここも同じに直す。
 *
 * ★なぜ要るか:
 *   X のログインは、アプリ内ブラウザだと Cookie が分かれていて「X にログインしてください」から
 *   抜けられない（本家で実測済み）。こちらのコードでは直せず、ふだんのブラウザで開き直すのが
 *   ただ一つの現実的な回避策。X のプロフィールに貼られたリンクから来る人は、まさにここを通る。
 *   - Android: intent:// で Chrome を直接開く（失敗しても元の https に戻る）。
 *   - iPhone など: 直接は開けないので、リンクをコピーしてもらう。
 *
 * ★出さない場面:
 *   - ストアのアプリ（Capacitor）の中。あちらはアプリ内ブラウザではない。
 *   - ふつうのブラウザ。
 *
 * 使い方（ログインボタンのすぐ上に置く）:
 *   <div data-inapp-notice data-inapp-login-label="kimito.linkでログイン"></div>
 *   <script src="/js/in-app-browser-notice.js"></script>
 */
(function () {
    'use strict';

    var TEXT = {
        title: 'この画面のままだとログインできないことがあります',
        body: 'いまアプリの中のブラウザで開いています。X のログインは、ふだんお使いのブラウザ（Chrome や Safari）で開くと、うまくいきます。',
        open: 'ふだんのブラウザで開く',
        copy: 'このページのリンクをコピー',
        copied: 'コピーしました！',
        afterCopy: 'Safari を開いて、上のアドレス欄に貼り付けて移動してください。',
        help: 'うまくいかないときは（手順を見る）',
        step1: '画面の右上のメニュー（「…」や「⋮」）を押す',
        step2: '「ブラウザで開く」「外部ブラウザで開く」を選ぶ',
        loginLabel: 'X で続ける',
    };

    /** X / LINE / Instagram / Facebook などのアプリ内ブラウザか。 */
    function isInAppBrowser(ua) {
        return /\b(Line|Instagram|FBAN|FBAV|Twitter)\b/i.test(ua || '');
    }

    function detectMobileOs(ua) {
        var s = ua || '';
        if (/iPhone|iPad|iPod/i.test(s)) return 'ios';
        if (/Android/i.test(s)) return 'android';
        return 'other';
    }

    function escapeStrategyFor(ua) {
        return detectMobileOs(ua) === 'android' ? 'android-intent' : 'copy-link';
    }

    /** Android の Chrome を直接開く intent:// を組む。http/https 以外は null。 */
    function buildAndroidChromeIntentUrl(targetUrl) {
        var parsed;
        try {
            parsed = new URL(targetUrl);
        } catch (e) {
            return null;
        }
        if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
        // # 以降（hash）も入れる（正本 shared/kimito-hub/in-app-browser.ts と同じ。動員 #224）。
        var hostAndPath = parsed.host + parsed.pathname + parsed.search + parsed.hash;
        var fallback = encodeURIComponent(parsed.toString());
        return 'intent://' + hostAndPath + '#Intent;scheme=' + parsed.protocol.replace(':', '') + ';' +
            'package=com.android.chrome;S.browser_fallback_url=' + fallback + ';end';
    }

    /**
     * 出すかどうかを決める（純関数）。
     * @param {{ua?:string, native?:boolean, url?:string}} env
     * @returns {{action:'none'}|{action:'render', strategy:string, url:string, intentUrl:string|null}}
     */
    function resolveInAppNotice(env) {
        var e = env || {};
        if (e.native) return { action: 'none' };
        if (!isInAppBrowser(e.ua)) return { action: 'none' };
        var strategy = escapeStrategyFor(e.ua);
        var url = String(e.url || '');
        var intentUrl = strategy === 'android-intent' ? buildAndroidChromeIntentUrl(url) : null;
        // intent が組めないときは、コピーに切り替える（押しても何も起きないボタンを出さない）。
        if (strategy === 'android-intent' && !intentUrl) strategy = 'copy-link';
        return { action: 'render', strategy: strategy, url: url, intentUrl: intentUrl };
    }

    var CSS = '' +
        '.inapp-notice{box-sizing:border-box;width:100%;margin:0 0 16px;padding:16px;border:2px solid var(--accent,#dd6500);' +
        'border-radius:12px;background:rgba(221,101,0,.08);color:inherit;font-size:1rem;line-height:1.7;text-align:left}' +
        '.inapp-notice__title{margin:0;font-weight:700;color:var(--accent-text,#b45309)}' +
        '.inapp-notice__body{margin:8px 0 0}' +
        '.inapp-notice__btn{display:flex;align-items:center;justify-content:center;width:100%;min-height:48px;margin:12px 0 0;' +
        'padding:12px 20px;border:0;border-radius:12px;background:var(--accent,#dd6500);color:#fff;font:inherit;font-weight:700;' +
        'cursor:pointer;touch-action:manipulation}' +
        '.inapp-notice__after{margin:8px 0 0;font-weight:500}' +
        '.inapp-notice__help{margin:12px 0 0}' +
        '.inapp-notice__help summary{cursor:pointer;font-weight:600;color:var(--accent-text,#b45309)}' +
        '.inapp-notice__help ol{margin:8px 0 0;padding-left:1.4em}' +
        '.inapp-notice__help li{margin:6px 0 0}';

    function ensureStyle(doc) {
        if (doc.getElementById('inapp-notice-style')) return;
        var style = doc.createElement('style');
        style.id = 'inapp-notice-style';
        style.textContent = CSS;
        (doc.head || doc.documentElement).appendChild(style);
    }

    function el(doc, tag, className, text) {
        var node = doc.createElement(tag);
        if (className) node.className = className;
        if (text) node.textContent = text;
        return node;
    }

    function render(host, decision, win) {
        var doc = host.ownerDocument;
        while (host.firstChild) host.removeChild(host.firstChild);
        if (!decision || decision.action !== 'render') return;
        ensureStyle(doc);
        var loginLabel = host.getAttribute('data-inapp-login-label') || TEXT.loginLabel;

        var box = el(doc, 'section', 'inapp-notice');
        box.setAttribute('role', 'alert');
        box.appendChild(el(doc, 'p', 'inapp-notice__title', TEXT.title));
        box.appendChild(el(doc, 'p', 'inapp-notice__body', TEXT.body));

        var btn = el(doc, 'button', 'inapp-notice__btn');
        btn.type = 'button';
        var after = null;
        if (decision.strategy === 'android-intent') {
            btn.textContent = TEXT.open;
            btn.setAttribute('data-inapp-escape', 'android');
            btn.addEventListener('click', function () {
                if (decision.intentUrl) win.location.href = decision.intentUrl;
            });
        } else {
            btn.textContent = TEXT.copy;
            btn.setAttribute('data-inapp-escape', 'copy');
            after = el(doc, 'p', 'inapp-notice__after', TEXT.afterCopy);
            after.hidden = true;
            btn.addEventListener('click', function () {
                var clip = win.navigator && win.navigator.clipboard;
                if (!clip || typeof clip.writeText !== 'function') return; // 手順の案内に任せる
                clip.writeText(decision.url).then(function () {
                    btn.textContent = TEXT.copied;
                    after.hidden = false;
                    win.setTimeout(function () { btn.textContent = TEXT.copy; }, 2400);
                }).catch(function () { /* 手順の案内に任せる */ });
            });
        }
        box.appendChild(btn);
        if (after) box.appendChild(after);

        var help = el(doc, 'details', 'inapp-notice__help');
        help.appendChild(el(doc, 'summary', '', TEXT.help));
        var list = el(doc, 'ol', '');
        list.appendChild(el(doc, 'li', '', TEXT.step1));
        list.appendChild(el(doc, 'li', '', TEXT.step2));
        list.appendChild(el(doc, 'li', '', '開いたブラウザで、もう一度「' + loginLabel + '」を押す'));
        help.appendChild(list);
        box.appendChild(help);

        host.appendChild(box);
    }

    function isNative(win) {
        try {
            var c = win.Capacitor;
            return !!(c && typeof c.isNativePlatform === 'function' && c.isNativePlatform());
        } catch (e) {
            return false;
        }
    }

    function attach(win) {
        var w = win || (typeof window !== 'undefined' ? window : null);
        if (!w || !w.document) return;
        var hosts = w.document.querySelectorAll('[data-inapp-notice]');
        if (!hosts.length) return;
        var decision = resolveInAppNotice({
            ua: (w.navigator && w.navigator.userAgent) || '',
            native: isNative(w),
            url: w.location ? w.location.href : '',
        });
        for (var i = 0; i < hosts.length; i++) render(hosts[i], decision, w);
    }

    var api = {
        resolve: resolveInAppNotice,
        isInAppBrowser: isInAppBrowser,
        detectMobileOs: detectMobileOs,
        escapeStrategyFor: escapeStrategyFor,
        buildAndroidChromeIntentUrl: buildAndroidChromeIntentUrl,
        render: render,
        attach: attach,
        TEXT: TEXT,
    };

    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    if (typeof window !== 'undefined') {
        window.InAppBrowserNotice = api;
        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', function () { attach(window); });
        } else {
            attach(window);
        }
    }
})();
