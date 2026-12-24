/**
 * ★正本: kimito-link/kimitolink-linktree の shared/kimito-hub/kimito-sibling-apps.js
 *   姉妹サービス側のこのファイルは自動同期で上書きされる。直接編集せず、正本を直すこと
 *   （本家 main にマージされると、各姉妹リポに同期 PR が自動で立つ）。
 *
 * 「kimito.link のほかのアプリ」の並び（素の JS・依存なし）。ログインしていなくても出す。
 * 名簿と決め方は React 版 kimito-sibling-apps-list.ts と同じ（kimito-sibling-apps.test.ts が見張る）。
 *
 * ★なぜ要るか（2026-12-24 りんく「全部のアプリに置いて、いろんなアプリに行けるような導線を」）:
 *   エクソソームには姉妹アプリへの入口が無く、Voice はログイン中のマイページにだけあり、
 *   アプリの中では押せない文字だった。
 *
 * ★決め方（kimito-sibling-apps-list.ts と同じ）:
 *   - アプリの中（Capacitor の iOS / Android）: その OS のストアのページを開く。iOS で Google Play は出さない。
 *     その OS のストアに出ていないアプリは並べない。
 *   - Web: そのサービスの Web 版を開く。ストアのボタンは端末に合わせる（PC は両方）。
 *   - 自分自身は並べない。価格・購入の言葉は出さない。
 *
 * ★アプリの中のストアのリンクは target="_blank" にする:
 *   エクソソームと Voice の capacitor の allowNavigation には Apple ログイン用の *.apple.com があり、
 *   ふつうのリンクだと apps.apple.com がアプリの中に開いて戻れない。Capacitor iOS は新しい窓の要求
 *   （target=_blank）を UIApplication.open に渡すので、App Store のアプリが開く
 *   （@capacitor/ios 8 WebViewDelegationHandler の createWebViewWith）。Android は play.google.com が
 *   allowNavigation に無いので、どちらでも Google Play のアプリへ渡る。
 *
 * ★設計:
 *   1. 判定は純関数 resolveKimitoSiblingApps に分離（契約テスト対象）。
 *   2. innerHTML は使わず createElement で組む。
 *   3. Capacitor の橋があるのに OS が分からないときは何も出さない（fail-closed: 別 OS のストアを見せない）。
 *
 * 使い方:
 *   <div data-kimito-sibling-apps data-kimito-self="exosome"></div>
 *   <script defer src="/js/kimito-sibling-apps.js"></script>
 *   画面を JS で後から組むときは、組んだあとに window.KimitoSiblingApps && window.KimitoSiblingApps.render();
 */
(function () {
    'use strict';

    var CONTAINER_SELECTOR = '[data-kimito-sibling-apps]';
    var STYLE_ID = 'kimito-sibling-apps-style';
    var TITLE = 'kimito.link のほかのアプリ';
    var STORE_LABEL = { ios: 'App Store', android: 'Google Play' };
    var OPEN_LABEL = 'ひらく';

    /** 本家 app.config.json の写し（★正本は本家。kimito-sibling-apps-list.ts と同じ中身）。 */
    var APPS = [
        {
            key: 'kimito',
            name: 'kimito.link（キミトリンク）',
            tagline: 'Xのプロフィールに貼る、あなた公式のリンクまとめページ。',
            webUrl: 'https://kimito.link/',
            iconUrl: 'https://kimito.link/icons/icon-512.png',
            iosAppStoreUrl: 'https://apps.apple.com/jp/app/id6782380276',
            playStoreUrl: 'https://play.google.com/store/apps/details?id=com.kimito.link.linktree'
        },
        {
            key: 'surechigai',
            name: '君斗りんくのすれ違ひ通信',
            tagline: '歩いた足あとが消えずに残る。すれ違った推しやクリエイターと出会い、思い出の場所をたどれる。',
            webUrl: 'https://surechigai.kimito.link/',
            iconUrl: 'https://surechigai.kimito.link/pwa-icon-512.png',
            iosAppStoreUrl: 'https://apps.apple.com/jp/app/id6796909175',
            playStoreUrl: 'https://play.google.com/store/apps/details?id=com.kimito.link.surechigai'
        },
        {
            key: 'exosome',
            name: 'ゆっくりエクソソーム',
            tagline: 'ゆっくり3人組と毎日のセルフケアを積み上げる。点滴・サプリ・習慣を体内シグナルマップで見える化。',
            webUrl: 'https://exosome.kimito.link/',
            iconUrl: 'https://exosome.kimito.link/icons/icon-512.png',
            iosAppStoreUrl: 'https://apps.apple.com/jp/app/id6775201794',
            playStoreUrl: 'https://play.google.com/store/apps/details?id=com.kimito.link.yukkuriexosome'
        },
        {
            key: 'doin',
            name: '君斗りんくの動員ちゃれんじ',
            tagline: 'ライブに人を呼ぶまでを、ひとりで抱えずに進める。声かけの記録がそのまま実績になる。',
            webUrl: 'https://doin.kimito.link/',
            iconUrl: 'https://doin.kimito.link/logo512.png',
            iosAppStoreUrl: 'https://apps.apple.com/jp/app/id6808515868',
            playStoreUrl: 'https://play.google.com/store/apps/details?id=com.kimito.link.doinchallenge'
        },
        {
            key: 'voice',
            name: 'Kimito Link Voice',
            tagline: '推しの声で、そばに。声を届ける人と受け取る人をつなぐ。',
            webUrl: 'https://voice.kimito.link/',
            iconUrl: 'https://voice.kimito.link/images/pwa/icon-512.png',
            iosAppStoreUrl: 'https://apps.apple.com/jp/app/kimito-link-voice/id6809058070',
            playStoreUrl: 'https://play.google.com/store/apps/details?id=com.kimito.link.voice'
        }
    ];

    var IOS_STORE_RE = /^https:\/\/apps\.apple\.com\/[^\s"'<>]+$/;
    var PLAY_STORE_RE = /^https:\/\/play\.google\.com\/store\/apps\/[^\s"'<>]+$/;

    var CSS = [
        '.kimito-apps{margin:0;padding:16px;border:1px solid var(--line,#e2e8f0);border-radius:var(--radius,12px);',
        'background:var(--surface,#fff);color:var(--ink,#1e293b)}',
        '.kimito-apps__title{margin:0 0 8px;font-size:1rem;font-weight:700;line-height:1.5;color:var(--ink,#1e293b)}',
        '.kimito-apps__list{list-style:none;margin:0;padding:0}',
        '.kimito-apps__row{display:flex;align-items:center;gap:12px;padding:8px 0;border-top:1px solid var(--line,#e2e8f0)}',
        '.kimito-apps__row:first-child{border-top:0}',
        '.kimito-apps__main{display:flex;align-items:center;gap:12px;flex:1;min-width:0;min-height:48px;',
        'color:inherit;text-decoration:none;-webkit-tap-highlight-color:transparent}',
        '.kimito-apps__icon{width:44px;height:44px;flex:none;border-radius:10px;object-fit:cover;background:#f1f5f9}',
        '.kimito-apps__text{display:block;min-width:0}',
        '.kimito-apps__name{display:block;font-weight:700;font-size:.9rem;line-height:1.4;overflow-wrap:anywhere}',
        '.kimito-apps__tagline{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;',
        'font-size:.75rem;line-height:1.5;color:var(--ink-soft,#475569)}',
        '.kimito-apps__stores{display:flex;flex-direction:column;gap:6px;flex:none}',
        '.kimito-apps__store{display:inline-flex;align-items:center;justify-content:center;min-height:44px;min-width:44px;',
        'box-sizing:border-box;padding:0 12px;border-radius:999px;border:1px solid #00427b;background:#fff;',
        'color:#00427b;font-weight:700;font-size:.75rem;text-decoration:none;white-space:nowrap}',
        '.kimito-apps__main:focus-visible,.kimito-apps__store:focus-visible{outline:3px solid #00427b;outline-offset:2px}'
    ].join('');

    function text(v) { return typeof v === 'string' ? v : ''; }

    function storeUrl(app, store) {
        var url = store === 'ios' ? app.iosAppStoreUrl : app.playStoreUrl;
        return (store === 'ios' ? IOS_STORE_RE : PLAY_STORE_RE).test(text(url)) ? url : null;
    }

    function webStoresFor(ua) {
        var s = text(ua);
        if (/iPhone|iPad|iPod/i.test(s)) return ['ios'];
        if (/Android/i.test(s)) return ['android'];
        return ['ios', 'android'];
    }

    /**
     * 純関数（kimito-sibling-apps-list.ts の resolveKimitoSiblingApps と同じ契約）。
     * @param {string} self このアプリの key
     * @param {'ios'|'android'|'web'} platform
     * @param {string} [ua]
     */
    function resolveKimitoSiblingApps(self, platform, ua) {
        var out = [];
        APPS.forEach(function (app) {
            if (app.key === self) return;
            var item = {};
            Object.keys(app).forEach(function (k) { item[k] = app[k]; });
            if (platform === 'web') {
                item.href = app.webUrl;
                item.opensStore = false;
                item.stores = webStoresFor(ua).map(function (store) {
                    var href = storeUrl(app, store);
                    return href ? { store: store, href: href, label: STORE_LABEL[store] } : null;
                }).filter(Boolean);
                out.push(item);
                return;
            }
            var href = storeUrl(app, platform);
            if (!href) return;
            item.href = href;
            item.opensStore = true;
            item.stores = [{ store: platform, href: href, label: STORE_LABEL[platform] }];
            out.push(item);
        });
        return out;
    }

    /** アプリの中か。Capacitor の橋があるのに OS が取れないときは null（何も出さない）。 */
    function detectPlatform(win) {
        var cap = win && win.Capacitor;
        if (!cap) return 'web';
        try {
            var p = typeof cap.getPlatform === 'function' ? cap.getPlatform() : null;
            if (p === 'ios' || p === 'android' || p === 'web') return p;
        } catch (e) { /* 下へ */ }
        return null;
    }

    function el(doc, tag, className, content) {
        var node = doc.createElement(tag);
        if (className) node.setAttribute('class', className);
        if (content) node.textContent = content;
        return node;
    }

    function anchor(doc, className, href, newWindow) {
        var a = el(doc, 'a', className);
        a.setAttribute('href', href);
        if (newWindow) {
            a.setAttribute('target', '_blank');
            a.setAttribute('rel', 'noopener noreferrer');
        } else {
            a.setAttribute('rel', 'noopener');
        }
        return a;
    }

    function ensureStyle(doc) {
        if (!doc.head || doc.getElementById(STYLE_ID)) return;
        var style = doc.createElement('style');
        style.setAttribute('id', STYLE_ID);
        style.textContent = CSS;
        doc.head.appendChild(style);
    }

    function render(doc, container, items) {
        while (container.firstChild) container.removeChild(container.firstChild);
        if (!items.length) return;
        ensureStyle(doc);
        var box = el(doc, 'section', 'kimito-apps');
        box.setAttribute('aria-label', TITLE);
        box.appendChild(el(doc, 'h3', 'kimito-apps__title', TITLE));
        var list = el(doc, 'ul', 'kimito-apps__list');
        items.forEach(function (item) {
            var row = el(doc, 'li', 'kimito-apps__row');
            row.setAttribute('data-kimito-app', item.key);
            var main = anchor(doc, 'kimito-apps__main', item.href, item.opensStore);
            main.setAttribute('data-kimito-app-open', item.opensStore ? 'store' : 'web');
            var icon = el(doc, 'img', 'kimito-apps__icon');
            icon.setAttribute('src', item.iconUrl);
            icon.setAttribute('alt', '');
            icon.setAttribute('width', '44');
            icon.setAttribute('height', '44');
            icon.setAttribute('loading', 'lazy');
            main.appendChild(icon);
            var txt = el(doc, 'span', 'kimito-apps__text');
            txt.appendChild(el(doc, 'span', 'kimito-apps__name', item.name));
            txt.appendChild(el(doc, 'span', 'kimito-apps__tagline', item.tagline));
            main.appendChild(txt);
            row.appendChild(main);

            var stores = el(doc, 'span', 'kimito-apps__stores');
            if (item.stores.length) {
                item.stores.forEach(function (st) {
                    var a = anchor(doc, 'kimito-apps__store', st.href, true);
                    a.textContent = st.label;
                    a.setAttribute('aria-label', item.name + 'を' + st.label + 'でひらく');
                    a.setAttribute('data-kimito-store', st.store);
                    stores.appendChild(a);
                });
            } else {
                var open = anchor(doc, 'kimito-apps__store', item.href, false);
                open.textContent = OPEN_LABEL;
                open.setAttribute('aria-label', item.name + 'をひらく');
                stores.appendChild(open);
            }
            row.appendChild(stores);
            list.appendChild(row);
        });
        box.appendChild(list);
        container.appendChild(box);
    }

    function mountAll(doc, win) {
        var containers = doc.querySelectorAll(CONTAINER_SELECTOR);
        if (!containers.length) return;
        var platform = detectPlatform(win);
        if (!platform) return;
        var ua = win && win.navigator ? win.navigator.userAgent : '';
        Array.prototype.forEach.call(containers, function (c) {
            var self = text(c.getAttribute('data-kimito-self'));
            // 同じ中身を描き直さない（画面を後から組むページが何度呼んでもちらつかない）。
            var key = platform + '|' + self;
            if (c.getAttribute('data-kimito-sibling-apps-drawn') === key && c.firstChild) return;
            render(doc, c, resolveKimitoSiblingApps(self, platform, ua));
            c.setAttribute('data-kimito-sibling-apps-drawn', key);
        });
    }

    if (typeof module !== 'undefined' && module.exports) {
        module.exports = {
            APPS: APPS,
            resolveKimitoSiblingApps: resolveKimitoSiblingApps,
            detectPlatform: detectPlatform,
            mountAll: mountAll
        };
    }

    if (typeof document !== 'undefined' && typeof window !== 'undefined') {
        var start = function () { mountAll(document, window); };
        // 画面を JS で後から組むページ（エクソソームの me.js・today.js など）は、組んだあとに
        // window.KimitoSiblingApps.render() を呼ぶ。呼び忘れても DOMContentLoaded と load で拾う。
        window.KimitoSiblingApps = { render: start };
        start();
        if (document.readyState !== 'complete') {
            document.addEventListener('DOMContentLoaded', start);
            window.addEventListener('load', start);
        }
    }
})();
