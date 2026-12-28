/**
 * ★正本: kimito-link/kimitolink-linktree の shared/kimito-hub/kimito-passport.js
 *   姉妹サービス側のこのファイルは自動同期で上書きされる。直接編集せず、正本を直すこと
 *   （本家 main にマージされると、各姉妹リポに同期 PR が自動で立つ）。
 *   SIBLINGS は app.config.json の siblingServices と同じ中身にする（shared/kimito-hub/kimito-passport.test.ts が見張る）。
 *
 * kimito.link 共通アカウント: 「あなたのページ」と「同じアカウントで使える、ほかのサービス」（素の JS・依存なし）。
 *
 * ★なぜ要るか（2026-11-11 オーナー指摘「kimito.link の機能がまったく入っていない」「kimito.link が常に主役」）:
 *   本家 kimito.link のホームの1枚目は「あなたのページ」で、役目は1つ
 *   ＝ 公開ページのリンクを X のプロフィールに貼ってもらうこと。
 *   Voice にはその入口も、同じアカウントで使える姉妹サービスの並び（パスポート）も無かった。
 *   どちらも本家が Clerk の user に持たせている値だけで描ける。新しい API・新しい保存先は作らない。
 *
 * ★本家との対応（写した元 → ここ）:
 *   app/(auth)/dashboard/MyPageCard.tsx          → resolvePage / 「あなたのページ」
 *   app/(auth)/dashboard/CopyPageLinkButton.tsx  → 「リンクをコピー」と、コピー後の1行（アプリ内は x.com へのリンクを出さない）
 *   app/(auth)/dashboard/ShareCard.tsx           → 「Xでシェア」（Web だけ）
 *   lib/public/public-page-settings.ts           → buildPublicProfileUrl / visibility の読み方
 *   lib/public/public-profile-share.ts           → 共有文
 *   lib/x/x-intent.ts                            → https://x.com/intent/post
 *   app/(auth)/dashboard/SiblingServiceCard.tsx  → 姉妹サービスの並び・「登録不要」・パスポートの数字
 *   lib/hub/hub-metadata.ts                      → readHub（版が違う・型が違うものは出さない＝fail-closed）
 *   app/(auth)/dashboard/SiblingStoreLink.tsx    → ストアの入手ボタン（Web だけ。アプリ内では出さない）
 *   app.config.json siblingServices              → SIBLINGS（★正本は本家。名前・説明・URL を変えるときは本家に合わせる）
 *
 * ★本家と違えるところ:
 *   - 連続ログイン日数・節目のお祝いは出さない（本家のサーバが数えている値で、ここからは読めない）。
 *   - QR は出さない（本家は react-qr-code。ここに QR の部品を持ち込まない）。
 *   - 「下書き」のときの行き先は本家の設定画面（https://kimito.link/dashboard/settings/）。
 *   - アプリ内では、本家や姉妹サービスへのリンクを文字にする（押しても移らない）。コピーはアプリ内でも使える。
 *     本家は自分のドメインの中なのでリンクのままだが、Voice から見ると別のサイトで、戻る手段が無いため。
 *
 * ★設計（kimito-dashboard-link.js と同じ原則）:
 *   1. 判定は純関数 resolveKimitoPassport に分離（契約テスト対象）。
 *      Clerk 読み込み前は触らない（"wait"）／未ログインは消す（"clear"）／ログイン中だけ描く（"render"）。
 *   2. innerHTML は使わず createElement で組む。
 *   3. 行き先は https の kimito.link（と *.kimito.link）だけ。本家の sign-in へは送らない。
 *   4. 購入・価格の言葉は出さない（アプリ内に出るため。tests/kimito-passport.test.js が見張る）。
 *
 * 使い方:
 *   <div data-kimito-passport data-kimito-self="voice"></div>
 *   <div data-kimito-passport data-kimito-self="voice" data-kimito-part="page"></div>   ← 「あなたのページ」だけ（ホーム用）
 *   <script src="/js/kimito-passport.js"></script>
 */
(function () {
    'use strict';

    var CONTAINER_SELECTOR = '[data-kimito-passport]';
    var STYLE_ID = 'kimito-passport-style';
    var KIMITO_ORIGIN = 'https://kimito.link';
    var SETTINGS_URL = KIMITO_ORIGIN + '/dashboard/settings/';
    var DASHBOARD_URL = KIMITO_ORIGIN + '/dashboard/';
    var X_POST_INTENT_BASE = 'https://x.com/intent/post';
    var X_PROFILE_SETTINGS = 'https://x.com/settings/profile';
    var HUB_SCHEMA_VERSION = 1;
    var WAIT_POLL_MS = 200;
    var WAIT_TIMEOUT_MS = 20000;
    var COPIED_MS = 2000;
    // ★kimito-followers.ts の KIMITO_FOLLOWERS_MAX_AGE_DAYS と同じ値（kimito-followers.test.ts が見張る）。
    var FOLLOWERS_MAX_AGE_DAYS = 30;

    /** 本家 app.config.json の siblingServices の写し（★正本は本家）。 */
    var SIBLINGS = [
        {
            hubKey: 'surechigai',
            name: '君斗りんくのすれ違ひ通信',
            tagline: '歩いた足あとが消えずに残る。すれ違った推しやクリエイターと出会い、思い出の場所をたどれる。',
            appUrl: 'https://surechigai.kimito.link/',
            iconUrl: 'https://surechigai.kimito.link/pwa-icon-512.png',
            iosAppStoreUrl: 'https://apps.apple.com/jp/app/id6796909175',
            playStoreUrl: 'https://play.google.com/store/apps/details?id=com.kimito.link.surechigai'
        },
        {
            hubKey: 'exosome',
            name: 'ゆっくりエクソソーム',
            tagline: 'ゆっくり3人組と毎日のセルフケアを積み上げる。点滴・サプリ・習慣を体内シグナルマップで見える化。',
            appUrl: 'https://exosome.kimito.link/',
            iconUrl: 'https://exosome.kimito.link/icons/icon-512.png',
            iosAppStoreUrl: 'https://apps.apple.com/jp/app/id6775201794',
            playStoreUrl: 'https://play.google.com/store/apps/details?id=com.kimito.link.yukkuriexosome'
        },
        {
            hubKey: 'doin',
            name: '君斗りんくの動員ちゃれんじ',
            tagline: 'ライブに人を呼ぶまでを、ひとりで抱えずに進める。声かけの記録がそのまま実績になる。',
            appUrl: 'https://doin.kimito.link/',
            iconUrl: 'https://doin.kimito.link/logo512.png',
            iosAppStoreUrl: 'https://apps.apple.com/jp/app/id6808515868',
            playStoreUrl: 'https://play.google.com/store/apps/details?id=com.kimito.link.doinchallenge'
        },
        {
            hubKey: 'voice',
            name: 'Kimito Link Voice',
            tagline: '推しの声で、そばに。声を届ける人と受け取る人をつなぐ。',
            appUrl: 'https://voice.kimito.link/',
            iconUrl: 'https://voice.kimito.link/images/pwa/icon-512.png',
            iosAppStoreUrl: 'https://apps.apple.com/jp/app/kimito-link-voice/id6809058070',
            playStoreUrl: 'https://play.google.com/store/apps/details?id=com.kimito.link.voice'
        }
    ];

    var TEXT = {
        pageTitle: 'あなたのページ',
        pageLead: 'kimito.link の公開ページです。X のプロフィールに貼ると、あなたのリンクがひとつにまとまります。',
        noX: 'ページの住所は X のユーザー名から作られます。X をつなげると、すぐにページができます。',
        noXLink: 'kimito.link で X をつなげる',
        followers: 'フォロワー',
        draft: 'いまは下書き。あなただけが見られます',
        publish: '公開に切り替える',
        publishNative: 'kimito.link の設定で公開に切り替えられます',
        copy: 'リンクをコピー',
        copied: 'コピーしました',
        hint: 'X のプロフィールに貼りましょう',
        hintNative: 'X アプリのプロフィール編集で「ウェブサイト」に貼ってください',
        hintWeb: 'X のプロフィールを開いて貼る →',
        share: 'Xでシェア',
        view: 'ページを見る',
        siblingsTitle: 'あなたのアカウントで使える、ほかのサービス',
        badge: '登録不要',
        sameAccount: '今ログイン中のアカウントで、そのまま使えます',
        open: 'アプリを開く',
        storeIos: 'App Store で入手',
        storeAndroid: 'Google Play で入手'
    };

    var CSS = [
        '.kimito-passport{display:flex;flex-direction:column;gap:16px;margin-top:16px}',
        '[data-kimito-part="page"] .kimito-passport{margin-top:0;padding:16px;border:1px solid var(--line,#eadfd4);',
        'border-radius:8px;background:var(--surface,#fff)}',
        '.kimito-passport__title{font-weight:700;font-size:1rem;line-height:1.5;margin:0;color:var(--ink,#3a2f2a)}',
        '.kimito-passport__lead,.kimito-passport__hint{font-size:.8rem;line-height:1.6;margin:4px 0 0;color:var(--ink-soft,#6b5d55)}',
        '.kimito-passport__hint{min-height:1.3rem;text-align:center}',
        '.kimito-passport__hint a{color:inherit;font-weight:700}',
        '.kimito-passport__draft{font-size:.85rem;font-weight:700;margin:4px 0 0;color:var(--ink,#3a2f2a)}',
        '.kimito-passport__url{display:flex;align-items:center;gap:4px;min-height:44px;min-width:0;font-weight:700;',
        'font-size:.95rem;color:var(--ink,#3a2f2a);text-decoration:none}',
        // ★本家の公開ページの札（components/public/ProfileValueStrip.tsx の SummaryChip）と同じ形: 丸い札・太字の数字・その右に呼び名。
        '.kimito-passport__chips{display:flex;flex-wrap:wrap;gap:8px;margin:0 0 12px}',
        '.kimito-passport__chip{display:inline-flex;align-items:baseline;gap:4px;border-radius:999px;padding:4px 12px;',
        'font-size:.8rem;line-height:1.5;background:var(--surface,#fff);color:var(--ink-soft,#6b5d55);',
        'border:1px solid var(--line,#eadfd4);box-shadow:0 1px 2px rgb(0 0 0 / 5%)}',
        '.kimito-passport__chip strong{font-size:.95rem;font-weight:700;color:var(--ink,#3a2f2a);font-variant-numeric:tabular-nums}',
        '.kimito-passport__url span:first-child{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
        'span.kimito-passport__main{background:transparent;color:var(--ink-soft,#6b5d55);font-size:.85rem;min-height:0;padding:0;cursor:default}',
        '.kimito-passport__main{display:flex;align-items:center;justify-content:center;width:100%;min-height:52px;',
        'box-sizing:border-box;border:0;border-radius:8px;padding:12px 16px;font:inherit;font-weight:700;font-size:1rem;',
        'background:var(--cta,#3a2f2a);color:var(--cta-ink,#fff);text-decoration:none;cursor:pointer}',
        '.kimito-passport__sub{display:flex;align-items:center;justify-content:center;min-height:44px;margin-top:8px;',
        'box-sizing:border-box;border:1px solid var(--line,#eadfd4);border-radius:8px;padding:8px 16px;font-weight:700;',
        'font-size:.9rem;color:var(--ink,#3a2f2a);text-decoration:none}',
        '.kimito-passport__list{display:flex;flex-direction:column;gap:16px;margin-top:8px}',
        '.kimito-passport__svc{display:flex;gap:12px;align-items:flex-start;padding:12px;border:1px solid var(--line,#eadfd4);',
        'border-radius:8px;text-decoration:none;color:var(--ink,#3a2f2a)}',
        '.kimito-passport__icon{width:44px;height:44px;border-radius:8px;flex:none;object-fit:cover;',
        'background:var(--emph,#ffebdd);display:flex;align-items:center;justify-content:center;font-weight:700}',
        '.kimito-passport__svcbody{min-width:0;flex:1}',
        '.kimito-passport__svchead{display:flex;align-items:center;gap:8px}',
        '.kimito-passport__svcname{font-weight:700;font-size:.95rem;line-height:1.4;min-width:0;flex:1}',
        '.kimito-passport__badge{flex:none;font-size:.65rem;font-weight:700;padding:2px 8px;border-radius:999px;',
        'background:var(--emph,#ffebdd);color:var(--ink,#3a2f2a)}',
        '.kimito-passport__tagline{font-size:.75rem;line-height:1.6;margin:4px 0 0;color:var(--ink-soft,#6b5d55)}',
        '.kimito-passport__sum{font-size:.75rem;font-weight:700;margin:4px 0 0;display:flex;flex-wrap:wrap;gap:4px 12px;',
        'font-variant-numeric:tabular-nums}',
        '.kimito-passport__open{font-size:.75rem;font-weight:700;margin:8px 0 0}',
        '.kimito-passport__svcwrap{display:flex;flex-direction:column;gap:8px}',
        '.kimito-passport__stores{display:flex;flex-wrap:wrap;gap:8px}',
        '.kimito-passport__store{display:inline-flex;align-items:center;min-height:44px;box-sizing:border-box;padding:0 16px;',
        'border-radius:8px;font-size:.85rem;font-weight:700;text-decoration:none;background:var(--cta,#3a2f2a);color:var(--cta-ink,#fff)}'
    ].join('');

    function text(v) { return (typeof v === 'string') ? v.trim() : ''; }
    function isRecord(v) { return !!v && typeof v === 'object'; }

    /** X（Twitter）の連携があれば、そのユーザー名（@ 無し）。本家の公開ページの住所はこれから作られる。 */
    function xUsername(user) {
        var accounts = (user && user.externalAccounts) || [];
        for (var i = 0; i < accounts.length; i++) {
            var a = accounts[i] || {};
            var provider = String(a.provider || '');
            if ((provider === 'x' || provider === 'twitter' || provider === 'oauth_x' || provider === 'oauth_twitter') && text(a.username)) {
                return text(a.username).replace(/^@+/, '');
            }
        }
        return '';
    }

    /** 本家 lib/public/public-page-settings.ts の buildPublicProfileUrl と同じ（小文字・@ を外す）。 */
    function buildPublicProfileUrl(username) {
        var cleaned = text(username).replace(/^@+/, '').toLowerCase();
        if (!/^[a-z0-9_]{1,15}$/.test(cleaned)) return '';
        return KIMITO_ORIGIN + '/' + encodeURIComponent(cleaned) + '/';
    }

    /** 本家 lib/public/public-profile-share.ts と同じ共有文。 */
    function buildShareUrl(publicUrl) {
        var body = ['クリエイターを大事にする人として、kimito.link を使っています。', '#kimito_link', publicUrl].join('\n');
        return X_POST_INTENT_BASE + '?text=' + encodeURIComponent(body);
    }

    /** 本家 parseVisibility と同じ: "private" と書いてあるときだけ下書き。 */
    function readVisibility(publicMetadata) {
        var settings = isRecord(publicMetadata) ? publicMetadata.publicPageSettings : null;
        return (isRecord(settings) && settings.visibility === 'private') ? 'private' : 'public';
    }

    function isSafeLabel(v) {
        if (typeof v !== 'string' || v.length < 1 || v.length > 40) return false;
        for (var i = 0; i < v.length; i++) {
            var c = v.charCodeAt(i);
            if (c <= 0x20 || c === 0x7f) return false;
        }
        return true;
    }

    function safeCount(v) {
        return (typeof v === 'number' && isFinite(v) && v >= 0) ? Math.floor(v) : undefined;
    }

    /** 本家 readHubMetadata と同じ: 版が違う・型が違うものは「無い」に倒す。数字と短い名前だけ通す。 */
    function readHub(publicMetadata) {
        var out = {};
        var hub = isRecord(publicMetadata) ? publicMetadata.hub : null;
        if (!isRecord(hub) || hub.v !== HUB_SCHEMA_VERSION || !isRecord(hub.apps)) return out;
        Object.keys(hub.apps).forEach(function (key) {
            var raw = hub.apps[key];
            if (!isRecord(raw)) return;
            var parts = [];
            var c1 = safeCount(raw.count);
            var c2 = safeCount(raw.count2);
            if (c1 !== undefined) parts.push((isSafeLabel(raw.label) ? raw.label : '') + c1);
            if (c2 !== undefined) parts.push((isSafeLabel(raw.label2) ? raw.label2 : '') + c2);
            if (parts.length) out[key] = parts;
        });
        return out;
    }

    /**
     * 共通アカウントに残っている X のフォロワー数（kimito-followers.ts の readKimitoFollowers の写し）。
     * 本家が毎日 publicMetadata.followersBaseline / followersBaselineDate（JST の日付）に保存している値を読む。
     * ここから X は読まない。値が無い・日付が無い・先の日付・古すぎるときは null（未取得を 0 と見せない）。
     */
    function readFollowers(publicMetadata, now) {
        if (!isRecord(publicMetadata)) return null;
        var count = publicMetadata.followersBaseline;
        var dateKey = publicMetadata.followersBaselineDate;
        if (typeof count !== 'number' || !isFinite(count) || count < 0) return null;
        if (typeof dateKey !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return null;
        var at = Date.parse(dateKey + 'T00:00:00+09:00');
        if (!isFinite(at)) return null;
        var age = (now instanceof Date ? now.getTime() : Date.now()) - at;
        if (age < 0 || age > FOLLOWERS_MAX_AGE_DAYS * 24 * 60 * 60 * 1000) return null;
        return { count: Math.floor(count), dateKey: dateKey };
    }

    /** 行き先は https の kimito.link か、その下のドメインだけ。 */
    function isKimitoUrl(url) {
        return /^https:\/\/([a-z0-9-]+\.)*kimito\.link\/[^\s"'<>?#]*$/.test(text(url));
    }

    /**
     * どのストアを見せるか（本家 SiblingStoreLink.tsx の detectStores と同じ決め方）。
     * iPhone には App Store だけ、Android には Google Play だけ、PC には両方。
     * アプリ内では出さない（外へ出るリンクをアプリ内に作らない決まり。別 OS のストアも見せない）。
     */
    function detectStores(native, ua) {
        if (native) return [];
        var s = text(ua);
        if (/iPhone|iPad|iPod/i.test(s)) return ['ios'];
        if (/Android/i.test(s)) return ['android'];
        return ['ios', 'android'];
    }

    function resolveStores(s, kinds) {
        var out = [];
        kinds.forEach(function (kind) {
            if (kind === 'ios' && /^https:\/\/apps\.apple\.com\/[^\s"'<>]+$/.test(text(s.iosAppStoreUrl))) {
                out.push({ store: 'ios', href: s.iosAppStoreUrl, label: TEXT.storeIos });
            }
            if (kind === 'android' && /^https:\/\/play\.google\.com\/store\/apps\/[^\s"'<>]+$/.test(text(s.playStoreUrl))) {
                out.push({ store: 'android', href: s.playStoreUrl, label: TEXT.storeAndroid });
            }
        });
        return out;
    }

    function resolvePage(user) {
        var url = buildPublicProfileUrl(xUsername(user));
        if (!url) return { state: 'none', href: DASHBOARD_URL };
        if (readVisibility(user.publicMetadata) === 'private') {
            return { state: 'draft', url: url, label: url.replace(/^https:\/\//, ''), href: SETTINGS_URL };
        }
        return { state: 'public', url: url, label: url.replace(/^https:\/\//, ''), shareUrl: buildShareUrl(url) };
    }

    /**
     * 純関数: Clerk の状態から、何を描くかを決める。副作用なし。
     * @param {{isLoaded: boolean, user: object|null|undefined}} state
     * @param {{self?: string, native?: boolean, part?: string, ua?: string, now?: Date}} [opts] self=このサービスの hubKey（並びから外す）／
     *        native=アプリ内か／part="page" なら「あなたのページ」だけ描く（ホーム用）／ua=ストアの出し分けに使う
     */
    function resolveKimitoPassport(state, opts) {
        if (!state || !state.isLoaded) return { action: 'wait' };
        var user = state.user;
        if (!user) return { action: 'clear' };
        opts = opts || {};
        var hub = readHub(user.publicMetadata);
        var kinds = detectStores(opts.native !== false, opts.ua);
        var siblings = SIBLINGS.filter(function (s) {
            return s.hubKey !== opts.self && isKimitoUrl(s.appUrl);
        }).map(function (s) {
            return {
                hubKey: s.hubKey,
                name: s.name,
                tagline: s.tagline,
                href: s.appUrl,
                iconUrl: /^https:\/\/[^\s"'<>]+$/.test(text(s.iconUrl)) ? s.iconUrl : '',
                initial: Array.from(s.name)[0] || '',
                summary: hub[s.hubKey] || [],
                stores: resolveStores(s, kinds)
            };
        });
        // 判定できないときはアプリ内とみなす（x.com へのリンクを出さない側に倒す）。
        return {
            action: 'render', native: opts.native !== false, pageOnly: opts.part === 'page',
            page: resolvePage(user), followers: readFollowers(user.publicMetadata, opts.now), siblings: siblings
        };
    }

    function ensureStyle(doc) {
        if (!doc.head || (doc.getElementById && doc.getElementById(STYLE_ID))) return;
        var style = doc.createElement('style');
        style.setAttribute('id', STYLE_ID);
        style.textContent = CSS;
        doc.head.appendChild(style);
    }

    function el(doc, tag, className, content) {
        var node = doc.createElement(tag);
        node.setAttribute('class', className);
        if (content) node.textContent = content;
        return node;
    }

    /**
     * ★アプリ内ではリンクにしない（同じ見た目の文字にする）。本家 components/NativeSafeExternalLink.tsx と同じ扱い。
     *   kimito.link と *.kimito.link は capacitor の allowNavigation に入っていて、アプリでは同じ WebView の中で開く。
     *   戻る手段が無く、本家には料金の出るページもある（App Store 3.1.1）。開き方が決まるまでは遷移させない。
     */
    function link(doc, className, href, content, native) {
        if (native) return el(doc, 'span', className, content);
        var a = el(doc, 'a', className, content);
        a.setAttribute('href', href);
        a.setAttribute('rel', 'noopener');
        return a;
    }

    /** クリップボードに入れる。使えない環境では false（本家 copyTextWithFallback の "unavailable" に当たる）。 */
    function copyText(win, value) {
        try {
            var nav = win && win.navigator;
            if (nav && nav.clipboard && typeof nav.clipboard.writeText === 'function') {
                return nav.clipboard.writeText(value).then(function () { return true; }, function () { return false; });
            }
        } catch (e) { /* 下へ */ }
        return Promise.resolve(false);
    }

    function renderPage(doc, win, d) {
        var page = d.page;
        var box = el(doc, 'section', 'kimito-passport__page');
        box.appendChild(el(doc, 'h3', 'kimito-passport__title', TEXT.pageTitle));
        if (page.state === 'none') {
            box.appendChild(el(doc, 'p', 'kimito-passport__lead', TEXT.noX));
            if (!d.native) box.appendChild(link(doc, 'kimito-passport__sub', page.href, TEXT.noXLink, false));
            return box;
        }
        if (page.state === 'draft') box.appendChild(el(doc, 'p', 'kimito-passport__draft', TEXT.draft));
        else box.appendChild(el(doc, 'p', 'kimito-passport__lead', TEXT.pageLead));

        var url = link(doc, 'kimito-passport__url', page.url, '', d.native);
        if (!d.native) url.setAttribute('aria-label', TEXT.view + ' ' + page.label);
        url.appendChild(el(doc, 'span', 'kimito-passport__urltext', page.label));
        var arrow = el(doc, 'span', 'kimito-passport__arrow', '↗');
        arrow.setAttribute('aria-hidden', 'true');
        if (!d.native) url.appendChild(arrow);
        box.appendChild(url);

        // X のフォロワー数（本家が共通アカウントに残した数だけ。無ければ札ごと出さない）。見た目は本家の公開ページの札と同じ。
        if (d.followers) {
            var chips = el(doc, 'p', 'kimito-passport__chips');
            var chip = el(doc, 'span', 'kimito-passport__chip');
            chip.setAttribute('data-kimito-followers', '');
            chip.appendChild(el(doc, 'strong', 'kimito-passport__chipvalue', formatFollowersCount(d.followers.count)));
            chip.appendChild(doc.createTextNode(TEXT.followers));
            chips.appendChild(chip);
            box.appendChild(chips);
        }

        if (page.state === 'draft') {
            box.appendChild(link(doc, 'kimito-passport__main', page.href, d.native ? TEXT.publishNative : TEXT.publish, d.native));
            return box;
        }

        var button = el(doc, 'button', 'kimito-passport__main', TEXT.copy);
        button.setAttribute('type', 'button');
        button.setAttribute('data-kimito-copy', '');
        var hint = el(doc, 'p', 'kimito-passport__hint', TEXT.hint);
        hint.setAttribute('aria-live', 'polite');
        button.addEventListener('click', function () {
            copyText(win, page.url).then(function (ok) {
                if (!ok) return;
                button.textContent = TEXT.copied;
                while (hint.firstChild) hint.removeChild(hint.firstChild);
                // ★アプリ内では x.com へのリンクを出さない。文章で案内する（本家 CopyPageLinkButton と同じ）。
                if (d.native) hint.textContent = TEXT.hintNative;
                else hint.appendChild(link(doc, 'kimito-passport__hintlink', X_PROFILE_SETTINGS, TEXT.hintWeb));
                setTimeout(function () { button.textContent = TEXT.copy; }, COPIED_MS);
            });
        });
        box.appendChild(button);
        box.appendChild(hint);
        if (!d.native && page.shareUrl) {
            var share = link(doc, 'kimito-passport__sub', page.shareUrl, TEXT.share);
            share.setAttribute('target', '_blank');
            share.setAttribute('rel', 'noopener noreferrer');
            box.appendChild(share);
        }
        return box;
    }

    function renderSiblings(doc, d) {
        var box = el(doc, 'section', 'kimito-passport__siblings');
        box.appendChild(el(doc, 'h3', 'kimito-passport__title', TEXT.siblingsTitle));
        var list = el(doc, 'div', 'kimito-passport__list');
        d.siblings.forEach(function (s) {
            var card = link(doc, 'kimito-passport__svc', s.href, '', d.native);
            card.setAttribute('data-kimito-sibling', s.hubKey);
            var icon;
            if (s.iconUrl) {
                icon = el(doc, 'img', 'kimito-passport__icon');
                icon.setAttribute('src', s.iconUrl);
                icon.setAttribute('alt', '');
                icon.setAttribute('width', '44');
                icon.setAttribute('height', '44');
                icon.setAttribute('loading', 'lazy');
                icon.onerror = function () {
                    var fallback = el(doc, 'span', 'kimito-passport__icon', s.initial);
                    fallback.setAttribute('aria-hidden', 'true');
                    if (icon.parentNode) icon.parentNode.replaceChild(fallback, icon);
                };
            } else {
                icon = el(doc, 'span', 'kimito-passport__icon', s.initial);
                icon.setAttribute('aria-hidden', 'true');
            }
            var body = el(doc, 'div', 'kimito-passport__svcbody');
            var head = el(doc, 'div', 'kimito-passport__svchead');
            head.appendChild(el(doc, 'span', 'kimito-passport__svcname', s.name));
            head.appendChild(el(doc, 'span', 'kimito-passport__badge', TEXT.badge));
            body.appendChild(head);
            body.appendChild(el(doc, 'p', 'kimito-passport__tagline', s.tagline));
            if (s.summary.length) {
                var sum = el(doc, 'p', 'kimito-passport__sum');
                s.summary.forEach(function (part) { sum.appendChild(el(doc, 'span', 'kimito-passport__sumpart', part)); });
                body.appendChild(sum);
            } else {
                body.appendChild(el(doc, 'p', 'kimito-passport__tagline', TEXT.sameAccount));
            }
            if (!d.native) body.appendChild(el(doc, 'p', 'kimito-passport__open', TEXT.open + ' ›'));
            card.appendChild(icon);
            card.appendChild(body);
            // ストアのリンクはカード（<a>）の外に置く（<a> の入れ子は不可）。
            var wrap = el(doc, 'div', 'kimito-passport__svcwrap');
            wrap.appendChild(card);
            if (s.stores.length) {
                var stores = el(doc, 'div', 'kimito-passport__stores');
                s.stores.forEach(function (st) {
                    var a = link(doc, 'kimito-passport__store', st.href, st.label, false);
                    a.setAttribute('target', '_blank');
                    a.setAttribute('rel', 'noopener noreferrer');
                    a.setAttribute('aria-label', s.name + 'を' + st.label);
                    a.setAttribute('data-kimito-store', st.store);
                    stores.appendChild(a);
                });
                wrap.appendChild(stores);
            }
            list.appendChild(wrap);
        });
        box.appendChild(list);
        return box;
    }

    function applyDecision(container, d, doc, win) {
        if (d.action === 'wait') return;
        while (container.firstChild) container.removeChild(container.firstChild);
        if (d.action !== 'render') return;
        var wrap = el(doc, 'div', 'kimito-passport');
        wrap.appendChild(renderPage(doc, win, d));
        if (d.siblings.length && !d.pageOnly) wrap.appendChild(renderSiblings(doc, d));
        container.appendChild(wrap);
    }

    function readClerkState(clerk) {
        if (!clerk) return { isLoaded: false, user: undefined };
        var loaded = clerk.loaded === true || typeof clerk.user !== 'undefined';
        return loaded ? { isLoaded: true, user: clerk.user || null } : { isLoaded: false, user: undefined };
    }

    function isNative(win) {
        try {
            var bridge = win && win.Capacitor;
            // 橋が無い＝ふつうのブラウザ。橋があって判定できないときはアプリ内とみなす。
            if (!bridge) return false;
            return typeof bridge.isNativePlatform === 'function' ? bridge.isNativePlatform() !== false : true;
        } catch (e) { return true; }
    }

    /** 同じ人・同じ中身なら描き直さない（Clerk の通知は細かく来る。押した直後の「コピーしました」を消さない）。 */
    var lastKey = typeof WeakMap === 'function' ? new WeakMap() : null;

    function render(clerk, doc, win) {
        doc = doc || document;
        win = win || (typeof window !== 'undefined' ? window : undefined);
        var containers = doc.querySelectorAll(CONTAINER_SELECTOR);
        if (!containers.length) return;
        var state = readClerkState(clerk);
        var native = isNative(win);
        var ua = (win && win.navigator && win.navigator.userAgent) || '';
        for (var i = 0; i < containers.length; i++) {
            var c = containers[i];
            var self = (c.getAttribute && c.getAttribute('data-kimito-self')) || '';
            var part = (c.getAttribute && c.getAttribute('data-kimito-part')) || '';
            var d = resolveKimitoPassport(state, { self: self, native: native, part: part, ua: ua });
            if (d.action === 'render') ensureStyle(doc);
            var key = JSON.stringify(d);
            if (lastKey && lastKey.get(c) === key) continue;
            if (lastKey && d.action !== 'wait') lastKey.set(c, key);
            applyDecision(c, d, doc, win);
        }
    }

    var attached = null;
    function attach(clerk, doc, win) {
        if (!clerk || attached === clerk) return false;
        attached = clerk;
        render(clerk, doc, win);
        if (typeof clerk.addListener === 'function') clerk.addListener(function () { render(clerk, doc, win); });
        return true;
    }

    function waitForClerk(win, doc) {
        if (win.Clerk) { attach(win.Clerk, doc, win); return; }
        var waited = 0;
        var id = setInterval(function () {
            waited += WAIT_POLL_MS;
            if (win.Clerk) { clearInterval(id); attach(win.Clerk, doc, win); }
            else if (waited >= WAIT_TIMEOUT_MS) clearInterval(id);
        }, WAIT_POLL_MS);
    }

    /**
     * 札の数字。1万以上は「1.2万」、未満は「1,234」（12-27 りんく決定「全アプリで1万以上は 1.2万人」）。
     * kimito-person-core の formatFollowersCount の写し（このファイルは単体で読み込まれるため）。
     * kimito-followers.test.ts が食い違いを見張る。
     */
    function formatFollowersCount(n) {
        if (n >= 10000) return (Math.floor(n / 1000) / 10).toLocaleString('ja-JP') + '万';
        return Math.floor(n).toLocaleString('ja-JP');
    }

    var api = {
        resolve: resolveKimitoPassport,
        render: render,
        attach: attach,
        buildPublicProfileUrl: buildPublicProfileUrl,
        buildShareUrl: buildShareUrl,
        readHub: readHub,
        readFollowers: readFollowers,
        formatFollowersCount: formatFollowersCount,
        FOLLOWERS_MAX_AGE_DAYS: FOLLOWERS_MAX_AGE_DAYS,
        SIBLINGS: SIBLINGS,
        TEXT: TEXT
    };
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    if (typeof window !== 'undefined') {
        window.KimitoPassport = api;
        if (!window.KIMITO_PASSPORT_MANUAL && typeof document !== 'undefined') {
            if (document.readyState === 'loading') {
                document.addEventListener('DOMContentLoaded', function () { waitForClerk(window, document); });
            } else {
                waitForClerk(window, document);
            }
        }
    }
})();
