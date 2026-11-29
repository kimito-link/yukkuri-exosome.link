/**
 * ★正本: kimito-link/kimitolink-linktree の shared/kimito-hub/kimito-home-card.js
 *   姉妹サービス側のこのファイルは自動同期で上書きされる。直接編集せず、正本を直すこと
 *   （本家 main にマージされると、各姉妹リポに同期 PR が自動で立つ）。
 *
 * kimito.link（本家）への入口カード。姉妹アプリ共通の部品（素の JS・依存なし）。
 *
 * ★なぜ要るか（2026-11-11 オーナー指摘）:
 *   kimito.link はすべてのサービスが始まる中心なのに、アプリの中からそこへ行く入口が
 *   マイページの小さな文字リンクしか無かった。kimito.link は、X のプロフィールに貼ってもらう
 *   「すべての入口」（リンクをまとめるページ）にする方針。ホームとマイページに、ひと目で分かる
 *   大きさのカードを置く。動員ちゃれんじ・エクソソーム・すれ違ひ通信でも同じ部品を
 *   使えるよう、このファイルだけで見た目まで完結させる（ページ側の CSS に頼らない）。
 *
 * ★言葉は本家から受け継ぐ（新しく考えない）:
 *   既定の文は本家トップ（kimitolink-linktree components/HeroSection.tsx）の見出しと同じ。
 *   「Xのプロフィールに貼る、あなた公式のリンクまとめページ。」「Xでログインするだけ。ページはもう、出来ています。」
 *   本家の見出しが変わったら、ここも合わせる。
 *
 * ★アプリ（Capacitor の薄殻）の中では、リンクにしない。文字のカードとして出すだけ:
 *   本家には料金のページ（/price）がある。価格表を持つサイトへ飛ぶリンクは 3.1.3(f) の
 *   「外部購入への call to action」に当たりうる。系列の malwarecheck.site は、外部サイトへ
 *   遷移した画面を証跡に 3.1.1 で却下された。本家の components/NativeSafeExternalLink.tsx と
 *   同じ決まり＝ウェブではリンク、アプリの中では同じ見た目の文字（遷移しない）。
 *   判定できないとき（Capacitor の橋があるのに答えが取れない）もリンクにしない（fail-closed）。
 *
 * ★審査（App Store 3.1.1 / 3.1.3）:
 *   これは「運営元と、ほかのサービスの紹介」。購入・価格・割引・特典の言葉は添えない。
 *   アプリ内課金の置き場所（data-native-purchase-host）の隣には置かない。
 *   文言を data 属性で変えるときも同じ（tests/kimito-home-card.test.js が既定文言を見張る）。
 *
 * ★設計:
 *   1. 行き先は https://kimito.link/ 固定が既定。data 属性で変えられるのは
 *      kimito.link の中の https・クエリ無しの URL だけ（それ以外は既定に戻す）。
 *      本家の sign-in へは送らない（ログイン後に姉妹へ戻れなくなるため）。
 *   2. innerHTML は使わず createElement で組む（文言を HTML として解釈させない）。
 *   3. ログイン状態に関係なく出す（ログイン中だけの「マイページ」導線は
 *      kimito-dashboard-link.js の役目）。
 *   4. 色はページの CSS 変数（--band など）があれば使い、無ければ自前の値で描く。
 *
 * 使い方:
 *   <div data-kimito-home></div>
 *   <div data-kimito-home data-kimito-home-text="○○ は kimito.link から生まれました。"></div>
 *   <script src="/js/modules/kimito-home-card.js"></script>
 */
(function () {
    'use strict';

    var DEFAULT_HREF = 'https://kimito.link/';
    var DEFAULT_EYEBROW = 'Xのプロフィールに貼る、あなた公式のリンクまとめページ';
    var DEFAULT_NAME = 'kimito.link';
    var DEFAULT_TEXT = 'Xでログインするだけ。ページはもう、出来ています。このアプリも、ここから始まりました。';
    var DEFAULT_GO = 'kimito.link をひらく';
    var CONTAINER_SELECTOR = '[data-kimito-home]';
    var STYLE_ID = 'kimito-home-card-style';

    var CSS = [
        '.kimito-home{display:block;position:relative;overflow:hidden;margin:0;padding:20px 16px 16px;',
        'border-radius:var(--radius,8px);background:var(--band,#3a2f2a);color:var(--band-ink,#fff);',
        'text-decoration:none;border:1px solid var(--line,transparent);-webkit-tap-highlight-color:transparent}',
        '.kimito-home::after{content:"";position:absolute;right:-40px;top:-60px;width:128px;height:128px;',
        'border-radius:50%;background:var(--accent,#dd6500);opacity:.9;pointer-events:none}',
        '.kimito-home>span{display:block;position:relative;z-index:1}',
        '.kimito-home__eyebrow{font-size:.8rem;font-weight:700;opacity:.85;padding-right:96px}',
        '.kimito-home__name{font-family:"Zen Maru Gothic",system-ui,sans-serif;font-weight:700;',
        'font-size:1.6rem;line-height:1.3;letter-spacing:.01em;margin-top:2px;padding-right:96px}',
        '.kimito-home__text{font-size:.9rem;line-height:1.7;margin-top:8px;opacity:.92}',
        '.kimito-home__go{display:flex!important;align-items:center;justify-content:center;gap:8px;',
        'min-height:48px;margin-top:16px;padding:10px 16px;border-radius:var(--radius,8px);',
        'background:#fff;color:#3a2f2a;font-weight:700;font-size:.95rem}',
        '.kimito-home:active .kimito-home__go{opacity:.85}',
        '.kimito-home:focus-visible{outline:3px solid var(--accent,#dd6500);outline-offset:2px}'
    ].join('');

    /** kimito.link の中の https・クエリ/フラグメント無しの URL だけ受け入れる。 */
    function isAcceptableHref(href) {
        if (typeof href !== 'string') return false;
        if (href.indexOf('?') !== -1 || href.indexOf('#') !== -1) return false;
        if (!/^https:\/\/kimito\.link(\/[A-Za-z0-9._~\/-]*)?$/.test(href)) return false;
        if (/\/sign-(in|up)(\/|$)/.test(href)) return false;
        return true;
    }

    function pick(value, fallback) {
        return (typeof value === 'string' && value.trim() !== '') ? value.trim() : fallback;
    }

    /**
     * 純関数: 設定から、描く中身を決める。副作用なし。
     * @param {{href?: string, eyebrow?: string, text?: string, go?: string}} [opts]
     */
    function resolveKimitoHomeCard(opts) {
        opts = opts || {};
        return {
            href: isAcceptableHref(opts.href) ? opts.href : DEFAULT_HREF,
            eyebrow: pick(opts.eyebrow, DEFAULT_EYEBROW),
            name: DEFAULT_NAME,
            text: pick(opts.text, DEFAULT_TEXT),
            go: pick(opts.go, DEFAULT_GO)
        };
    }

    function readOptions(container) {
        var get = function (name) {
            return container.getAttribute ? (container.getAttribute(name) || undefined) : undefined;
        };
        return {
            href: get('data-kimito-home-href'),
            eyebrow: get('data-kimito-home-eyebrow'),
            text: get('data-kimito-home-text'),
            go: get('data-kimito-home-go')
        };
    }

    function ensureStyle(doc) {
        if (!doc.head || (doc.getElementById && doc.getElementById(STYLE_ID))) return;
        var style = doc.createElement('style');
        style.setAttribute('id', STYLE_ID);
        style.textContent = CSS;
        doc.head.appendChild(style);
    }

    function span(doc, className, text) {
        var el = doc.createElement('span');
        el.setAttribute('class', className);
        el.textContent = text;
        return el;
    }

    /**
     * リンクにしてよいか。Capacitor の橋が無い＝ウェブ、のときだけ true。
     * 橋があるのにネイティブかどうか答えが取れないときは false（リンクにしない）。
     */
    function canLinkOut(win) {
        try {
            if (!win) return false;
            var bridge = win.Capacitor;
            if (!bridge) return true;
            if (typeof bridge.isNativePlatform !== 'function') return false;
            return bridge.isNativePlatform() === false;
        } catch (e) {
            return false;
        }
    }

    function renderInto(container, doc, linkOut) {
        var d = resolveKimitoHomeCard(readOptions(container));
        while (container.firstChild) container.removeChild(container.firstChild);
        // アプリの中では <a> を作らない（href を持つ要素を1つも置かない）。「ひらく」の行も出さない。
        var card = doc.createElement(linkOut ? 'a' : 'div');
        card.setAttribute('class', 'kimito-home');
        if (linkOut) {
            card.setAttribute('href', d.href);
            card.setAttribute('rel', 'noopener');
            card.setAttribute('data-kimito-home-anchor', '');
        } else {
            card.setAttribute('data-kimito-home-static', '');
        }
        card.appendChild(span(doc, 'kimito-home__eyebrow', d.eyebrow));
        card.appendChild(span(doc, 'kimito-home__name', d.name));
        card.appendChild(span(doc, 'kimito-home__text', d.text));
        if (linkOut) card.appendChild(span(doc, 'kimito-home__go', d.go + ' ›'));
        container.appendChild(card);
        return d;
    }

    function render(doc, win) {
        doc = doc || document;
        var containers = doc.querySelectorAll(CONTAINER_SELECTOR);
        if (!containers.length) return 0;
        ensureStyle(doc);
        var linkOut = canLinkOut(win || (typeof window !== 'undefined' ? window : null));
        for (var i = 0; i < containers.length; i++) renderInto(containers[i], doc, linkOut);
        return containers.length;
    }

    var api = {
        DEFAULT_HREF: DEFAULT_HREF,
        DEFAULT_TEXT: DEFAULT_TEXT,
        DEFAULT_EYEBROW: DEFAULT_EYEBROW,
        DEFAULT_GO: DEFAULT_GO,
        isAcceptableHref: isAcceptableHref,
        canLinkOut: canLinkOut,
        resolve: resolveKimitoHomeCard,
        render: render
    };

    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    if (typeof window !== 'undefined') {
        window.KimitoHomeCard = api;
        if (typeof document !== 'undefined') {
            if (document.readyState === 'loading') {
                document.addEventListener('DOMContentLoaded', function () { render(document); });
            } else {
                render(document);
            }
        }
    }
})();
