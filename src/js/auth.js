/**
 * kimito.link 共通アカウント（Clerk）ログイン — ★ログイン必須
 *
 * ★2026-09-09 にログイン前提へ切り替えた（利用者0人の時点で決断）。
 *   以前は「すみわけ」＝未ログインでも全機能が使える設計だった。
 *   ★2026-09-29: 「未ログインでは何も見せない」実装は auth-mode.js に置き換えた
 *   （中身は見せ、記録操作の直前だけログインを求める2段構成。関所は common.js の
 *   YEStorage.set）。このファイルは Clerk との接続だけを持つ点は変わらない。
 *   premium.js のチケット検証と YEStorage の記録形式は変更していない。
 *
 * ★Clerk SDK は「サインイン」がタップされるまでネットワークに出さない。
 *   すれ違い通信（surechigai-romi.link）が実測した教訓の踏襲:
 *   未ログインユーザーにも Clerk SDK（762KB）を読み込ませていたのが
 *   体感速度の主因（TBT 1,780ms）と判明し、遅延読込に直した経緯がある。
 *   （参考: surechigai-romi.link/app/_layout.tsx:92-96）
 *
 * ★satellite は使わない（2026-09-05 実測で確定）。
 *   exosome.kimito.link は kimito.link と同一親ドメインなので、Clerk の
 *   __client cookie が .kimito.link で共有される。satellite 設定は不要
 *   （SHARED-ACCOUNT-SATELLITE-GUIDE.md:16-17「satellite 設定すら最小で済む」）。
 *   ★isSatellite: true のままだと Clerk 側で verified になっていない限り
 *     /v1/client/sync が {"code":"form_param_missing","param_name":"link_domain"}
 *     を返してログインに入れない。Dashboard の Satellites に登録が残っていても
 *     Unverified なら同じ。サブドメイン運用では登録自体が不要。
 *
 * ★セッショントークンは保存しない。
 *   Clerk.session.getToken() を都度呼ぶだけにする。Clerk 自身が cookie と
 *   メモリキャッシュでセッションを管理しているので、こちら側で独自に
 *   永続化コードを書くこと自体が「自前セッションを持たない」鉄則
 *   （CLERK_X_LOGIN_PLAYBOOK.md §1 / SHARED-ACCOUNT-SATELLITE-GUIDE.md）に
 *   抵触するリスクがある。書かないのが正しい設計。
 *
 * 依存: common.js（YEStorage）
 */

(function () {
    'use strict';

    // kimito.link 本番の公開可能キー（Clerk Dashboard > kimitolink-linktree > API Keys）。
    // ★公開可能キーなので静的サイトに平文で置いてよい。秘密鍵(sk_live_)は絶対に置かない。
    var CLERK_PUBLISHABLE_KEY = 'pk_live_Y2xlcmsua2ltaXRvLmxpbmsk';

    // kimito.link の Clerk Frontend API カスタムドメイン。
    var CLERK_FRONTEND_API = 'clerk.kimito.link';

    // ★false 固定。別ドメインで配信する場合だけ true にする
    //   （その場合は Clerk Dashboard で verified にする必要がある）。
    var IS_SATELLITE = false;

    // すみわけ用の軽いフラグ。トークンそのものは入れない。
    var AUTH_STATE_KEY = 'auth_signed_in'; // YEStorage 経由 → 実キーは ye_auth_signed_in

    var clerkLoadPromise = null;
    var clerkWatchInstalled = false;
    // 人がログインを開いたときだけ、成立後に画面を読み直す（記録の関所が member になる）。
    var reloadOnSessionChange = false;

    // ワンタップXログイン部品（x-one-tap-signin.js）はこのファイルと同じ js/ にある。
    // ページごとに相対パスが違う（../js/ ・ ../../js/）ので、自分自身の src から導く。
    // ★document.currentScript は同期実行中しか取れないので、ここで掴んでおく。
    var SELF_SRC = (document.currentScript && document.currentScript.src) || '';

    /**
     * ワンタップXログイン部品を遅延読み込みする。失敗しても resolve する（fail-safe）。
     * ★ネイティブアプリ内では読まない。部品自身も自動clickを発火しないが、
     *   App Store 4.8（Apple を他のログインと同列に出す）対策として通信自体を省く。
     */
    function loadOneTap() {
        return new Promise(function (resolve) {
            if (window.KimitoXOneTapSignIn || !SELF_SRC) { resolve(); return; }
            var c = window.Capacitor;
            if (c && typeof c.isNativePlatform === 'function' && c.isNativePlatform()) { resolve(); return; }
            var s = document.createElement('script');
            s.async = true;
            s.src = SELF_SRC.replace(/auth\.js(\?.*)?$/, 'x-one-tap-signin.js');
            s.onload = function () { resolve(); };
            s.onerror = function () { resolve(); };
            document.head.appendChild(s);
        });
    }

    /** 同じ js/ にあるスクリプトを読み込む。失敗しても resolve する（fail-safe）。 */
    function loadSiblingScript(name) {
        return new Promise(function (resolve) {
            if (!SELF_SRC) { resolve(); return; }
            var s = document.createElement('script');
            s.async = false;
            s.src = SELF_SRC.replace(/auth\.js(\?.*)?$/, name);
            s.onload = function () { resolve(); };
            s.onerror = function () { resolve(); };
            document.head.appendChild(s);
        });
    }

    /**
     * ログイン画面の日本語化＋見た目の設定を用意する。Clerk SDK と並行して読み込む。
     * ★共有 Clerk の見出し「Sign in to kimitolink-linktree」を直すため。設計・出典は
     *   js/clerk-ui-options.js（kit の templates/web/clerk-ja/ の無改変コピー）。
     *   読み込めなければ {}（標準の英語画面のまま・ログインは動く）。
     */
    function loadUiOptions() {
        window.KimitoClerkUiConfig = { serviceName: 'ゆっくりエクソソーム' };
        if (isIosShell()) hideGoogleInIosShell();
        return loadSiblingScript('clerk-ja-JP.generated.js')
            .then(function () { return loadSiblingScript('clerk-ui-options.js'); })
            .then(function () {
                try {
                    var opts = window.KimitoClerkUiOptions ? window.KimitoClerkUiOptions.buildClerkLoadOptions() : {};
                    // ★ログインシートを開ける版では Google を出す（押すと native-x-sheet.js がシートで開く）。
                    return isIosShell() && !canOpenLoginSheet() ? withoutGoogleForIosShell(opts) : opts;
                } catch (e) { return {}; }
            });
    }

    /**
     * iOS アプリ（Capacitor の WKWebView）の中で動いているか。
     * ★Capacitor はリモート読込でも window.Capacitor を注入する。0.2.1 以降のシェルは
     *   sessionStorage に ye_shell=ios も入れる（scripts/patch-ios-webview.mjs）。どちらかで判定。
     * ★Android は TWA（Chrome）なので対象外。Chrome では Google ログインが成立する。
     */
    function isIosShell() {
        try {
            var c = window.Capacitor;
            if (c && typeof c.getPlatform === 'function' && c.getPlatform() === 'ios') return true;
        } catch (e) { /* 判定できなければ下へ */ }
        try {
            return window.sessionStorage && sessionStorage.getItem('ye_shell') === 'ios';
        } catch (e2) { return false; }
    }

    /**
     * ★iOS アプリ内では「Googleで続ける」を出さない（2026-10-27 実損: 押すと真っ白）。
     *   Google は埋め込み WebView からの OAuth を disallowed_useragent で拒否するため、
     *   accounts.google.com を allowNavigation に入れていない（capacitor.config.ts）。
     *   その結果 iOS は Google の画面を外部 Safari で開き、真っ白のまま戻れなくなる。
     *   Safari で通ってもログインはアプリへ戻らない（cookie が別）ので、ボタン自体を隠す。
     *   X と Apple は WKWebView 内で完結するので残す（App Store 4.8 は Apple があれば満たす）。
     *   ★clerk-ui-options.js は姉妹サイトと無改変コピーの共有部品なので触らず、ここで上書きする。
     */
    function withoutGoogleForIosShell(opts) {
        var out = Object.assign({}, opts);
        var ap = out.appearance || {};
        var hidden = { display: 'none' };
        out.appearance = Object.assign({}, ap, {
            elements: Object.assign({}, ap.elements, {
                socialButtonsBlockButton__google: hidden,
                socialButtonsIconButton__google: hidden
            })
        });
        var loc = out.localization || {};
        var signIn = loc.signIn || {};
        var signUp = loc.signUp || {};
        out.localization = Object.assign({}, loc, {
            signIn: Object.assign({}, signIn, {
                start: Object.assign({}, signIn.start, { subtitle: IOS_SHELL_LOGIN_NOTE })
            }),
            signUp: Object.assign({}, signUp, {
                start: Object.assign({}, signUp.start, { subtitle: IOS_SHELL_LOGIN_NOTE })
            })
        });
        return out;
    }

    /**
     * iOS アプリで、ログインシート（ASWebAuthenticationSession＝SignInWithApple の webAuth）を開ける版か。
     * native-x-sheet.js の isAvailable と同じ見方。開ける版では Google をシートで通す（2026-12-25、本家 kimito.link #711
     * と同じ。シートの中は本物の Safari なので Google も動く）。開けない古い版は今までどおり隠す。
     */
    function canOpenLoginSheet() {
        try {
            var c = window.Capacitor;
            if (!c || typeof c.isNativePlatform !== 'function' || !c.isNativePlatform()) return false;
            if (typeof c.getPlatform !== 'function' || c.getPlatform() !== 'ios') return false;
            return typeof c.isPluginAvailable === 'function' && !!c.isPluginAvailable('SignInWithApple');
        } catch (e) { return false; }
    }

    var IOS_SHELL_LOGIN_NOTE = 'X（旧 Twitter）か Apple で続けます。アプリ内では Google ログインは使えません。';

    /**
     * 設定が読めなかった場合の保険。Clerk の要素クラスを CSS で隠し、
     * それでも押された Google ボタンは画面遷移の前に止める。
     *
     * ★2026-12-22 実損: iOS アプリで accounts.google.com が真っ白のまま止まった（2回目）。
     *   ログイン画面の「Googleで続ける」は隠れていたが、Clerk の「アカウントの管理」→
     *   「接続済みアカウント」→「アカウントを接続」の Google は別部品（cl-menuItem＋
     *   cl-providerIcon__google）で、隠す対象から漏れていた。Google のアイコンを持つ
     *   ボタン・メニュー項目はまとめて止める（既に接続済みの行はボタンではないので消えない）。
     */
    var IOS_GOOGLE_BUTTON_SELECTOR = '.cl-socialButtonsBlockButton__google,.cl-socialButtonsIconButton__google';
    var IOS_GOOGLE_ICON_SELECTOR = '.cl-providerIcon__google,.cl-providerInitialIcon__google';

    function isGoogleAuthControl(target) {
        if (!target || !target.closest) return false;
        if (target.closest(IOS_GOOGLE_BUTTON_SELECTOR)) return true;
        var ctl = target.closest('button,[role="menuitem"]');
        return !!(ctl && ctl.querySelector && ctl.querySelector(IOS_GOOGLE_ICON_SELECTOR));
    }

    function hideGoogleInIosShell() {
        if (document.getElementById('ye-ios-hide-google')) return;
        var sheetOk = canOpenLoginSheet();
        var st = document.createElement('style');
        st.id = 'ye-ios-hide-google';
        // ★アカウント接続の Google はいつも隠す。ログイン画面の Google ボタン自身もアイコンを持つので、button の行から外す
        //   （外さないとシートを開ける版でも隠れたままになる。本家で実際に起きた）。
        st.textContent = (sheetOk ? '' : IOS_GOOGLE_BUTTON_SELECTOR + ',') +
            'button:not(.cl-socialButtonsBlockButton__google):not(.cl-socialButtonsIconButton__google):has(.cl-providerIcon__google),[role="menuitem"]:has(.cl-providerIcon__google){display:none!important}';
        (document.head || document.documentElement).appendChild(st);
        document.addEventListener('click', function (ev) {
            if (!isGoogleAuthControl(ev.target)) return;
            // シートを開ける版では、ログイン画面の Google は native-x-sheet.js がシートへ回す。
            if (sheetOk && ev.target.closest && ev.target.closest(IOS_GOOGLE_BUTTON_SELECTOR)) return;
            ev.preventDefault();
            ev.stopPropagation();
            alert('アプリ内では Google ログインは使えません。X（旧 Twitter）か Apple でログインしてください。');
        }, true);
    }

    /**
     * iOS アプリで、未ログインのまま kimito.link のログインが要るページへ行かせない。
     *
     * ★kimito.link は allowNavigation に入っているのでアプリの中で開く。未ログインだと
     *   本家のログイン画面（Google ボタンあり・この auth.js の隠しが効かない）が出て、
     *   Google を押すと外部 Safari の accounts.google.com が真っ白になる。
     *   1分チェック（/start/）の「ランキングに参加」などがこの入口になりうる。
     *   未ログインなら先にこのアプリのログイン（Google なし）を開く。cookie は .kimito.link で
     *   共有されるので、ログイン後に押せば本家でもそのまま入れている。
     */
    function isKimitoLoginPage(href) {
        var u;
        try { u = new URL(href, location.href); } catch (e) { return false; }
        if (u.hostname !== 'kimito.link' && u.hostname !== 'www.kimito.link') return false;
        return /^\/(dashboard|sign-in|sign-up)(\/|$)/.test(u.pathname);
    }

    function guardKimitoLoginLinksInIosShell() {
        document.addEventListener('click', function (ev) {
            var a = ev.target && ev.target.closest ? ev.target.closest('a[href]') : null;
            if (!a || !isKimitoLoginPage(a.href)) return;
            var member = document.documentElement.getAttribute('data-auth') === 'member';
            if (member || isSignedIn()) return;
            ev.preventDefault();
            ev.stopPropagation();
            openSignIn().catch(function () {});
        }, true);
    }

    /**
     * iOS アプリの中だけ、「Xで続ける」をアプリ内のログイン用シートへ回す部品を読み、押下の横取りを付ける。
     * 理由は js/native-x-sheet.js の冒頭（WKWebView の中の X ログインは、X の「Google でログイン」で
     * Safari に飛ばされて真っ白に止まる）。部品が無い版・ウェブ・Android では何もしない（fail-safe）。
     */
    var detachNativeXSheet = null;
    function attachNativeXSheet() {
        if (detachNativeXSheet || !isIosShell() || !SELF_SRC) return Promise.resolve();
        return new Promise(function (resolve) {
            if (window.ExosomeNativeXSheet) { resolve(); return; }
            var s = document.createElement('script');
            s.async = true;
            s.src = SELF_SRC.replace(/auth\.js(\?.*)?$/, 'native-x-sheet.js');
            s.onload = function () { resolve(); };
            s.onerror = function () { resolve(); };
            document.head.appendChild(s);
        }).then(function () {
            var sheet = window.ExosomeNativeXSheet;
            if (detachNativeXSheet || !sheet || !sheet.isAvailable()) return;
            detachNativeXSheet = sheet.attachInterceptor(loadClerk, {
                // セッションが入ると watchClerk が読み直す（reloadOnSessionChange）。念のためモーダルも閉じる。
                onSignedIn: function () {
                    try { if (window.Clerk && window.Clerk.closeSignIn) window.Clerk.closeSignIn(); } catch (e) { /* 読み直すので閉じられなくてよい */ }
                },
                onFailed: function (reason) {
                    try { console.warn('[exosome] X のアプリ内ログインに失敗:', reason); } catch (e) { /* 何もしない */ }
                    showNativeXError();
                }
            });
        });
    }

    /** アプリ内の X ログインが通らなかったときの案内（WebView のログインには戻さない。戻すとまた真っ白になる）。 */
    function showNativeXError() {
        if (!document.body || document.getElementById('ye-native-x-error')) return;
        var box = document.createElement('div');
        box.id = 'ye-native-x-error';
        box.setAttribute('role', 'alert');
        box.style.cssText = 'position:fixed;left:16px;right:16px;bottom:max(16px,env(safe-area-inset-bottom));' +
            'z-index:2147483647;margin:0 auto;max-width:28rem;padding:16px;border-radius:16px;' +
            'border:1px solid rgb(225 170 160);background:rgb(255 255 255);color:rgb(74 55 48);font-size:.9rem;line-height:1.7;';
        var title = document.createElement('p');
        title.style.cssText = 'margin:0;font-weight:700;';
        title.textContent = 'ログインを完了できませんでした。';
        var text = document.createElement('p');
        text.style.cssText = 'margin:4px 0 0;';
        text.textContent = '少し待ってから、もう一度「Xで続ける」を押してください。続くときは「Appleで続ける」をお使いください。';
        var close = document.createElement('button');
        close.type = 'button';
        close.style.cssText = 'margin-top:8px;min-height:44px;padding:0;border:0;background:none;font:inherit;font-weight:700;text-decoration:underline;';
        close.textContent = '閉じる';
        close.addEventListener('click', function () { if (box.parentNode) box.parentNode.removeChild(box); });
        box.appendChild(title);
        box.appendChild(text);
        box.appendChild(close);
        document.body.appendChild(box);
    }

    /** Clerk SDK を <script> タグで動的に読み込む。呼ばれるまでネットワークに出ない。 */
    function loadClerk() {
        if (clerkLoadPromise) return clerkLoadPromise;
        clerkLoadPromise = new Promise(function (resolve, reject) {
            if (window.Clerk) { resolve(window.Clerk); return; }
            var uiOptionsPromise = loadUiOptions();
            var script = document.createElement('script');
            script.async = true;
            script.crossOrigin = 'anonymous';
            script.setAttribute('data-clerk-publishable-key', CLERK_PUBLISHABLE_KEY);
            // ★satellite は script タグの属性で渡す必要がある。
            //   Clerk.load() のオプションだけでは
            //   「Missing domain and proxyUrl」で初期化に失敗する（実測）。
            if (IS_SATELLITE) {
                script.setAttribute('data-clerk-is-satellite', 'true');
                script.setAttribute('data-clerk-domain', CLERK_FRONTEND_API);
            }
            // Clerk のバージョンタグは実装直前に公式ドキュメントで最新を確認すること。
            script.src = 'https://' + CLERK_FRONTEND_API + '/npm/@clerk/clerk-js@5/dist/clerk.browser.js';
            script.onload = function () {
                if (!window.Clerk || typeof window.Clerk.load !== 'function') {
                    reject(new Error('Clerk SDK の初期化に失敗しました（publishableKey を確認してください）'));
                    return;
                }
                var loadOpts = IS_SATELLITE
                    ? { isSatellite: true, domain: CLERK_FRONTEND_API }
                    : {};
                uiOptionsPromise.then(function (uiOptions) {
                    return window.Clerk.load(Object.assign({}, loadOpts, uiOptions));
                }).then(function () {
                    resolve(window.Clerk);
                }).catch(reject);
            };
            script.onerror = function () { reject(new Error('Clerk SDK の読み込みに失敗しました')); };
            document.head.appendChild(script);
        });
        return clerkLoadPromise;
    }

    function syncAuthFlag(signedIn) {
        if (signedIn) YEStorage.set(AUTH_STATE_KEY, true);
        else YEStorage.remove(AUTH_STATE_KEY);
        if (document.documentElement) {
            document.documentElement.setAttribute('data-auth', signedIn ? 'member' : 'guest');
        }
    }

    /**
     * Clerk のセッション変化を data-auth に反映する。
     * ログイン操作の直後だけ、guest → member で1回読み直す。
     */
    function watchClerk(Clerk) {
        if (!Clerk || clerkWatchInstalled || typeof Clerk.addListener !== 'function') return;
        clerkWatchInstalled = true;
        Clerk.addListener(function (payload) {
            var signedIn = !!(payload && payload.session);
            var wasMember = document.documentElement.getAttribute('data-auth') === 'member';
            syncAuthFlag(signedIn);
            if (reloadOnSessionChange && signedIn && !wasMember) {
                reloadOnSessionChange = false;
                location.reload();
            }
        });
    }

    /** ログイン済みかどうか（Clerk未読込の間はローカルの軽いフラグで即答） */
    function isSignedIn() {
        if (window.Clerk && window.Clerk.session) return true;
        return !!YEStorage.get(AUTH_STATE_KEY, false);
    }

    /**
     * サインインする = この画面のまま Clerk のログインモーダルを開く。
     *
     * ★2026-09-16: 本家 kimito.link/sign-in へ飛ばす方式は使えない（実測で確定）。
     *   本家は signInForceRedirectUrl="/dashboard/" を指定していて、redirect_url より
     *   強い FORCE リダイレクトが効くため、ログイン後に必ず kimito.link の dashboard へ
     *   着地してしまい exosome へ戻れなかった。すれ違ひ通信も本家へ飛ばさず、
     *   自分のドメインで Clerk のサインインを完結させている（surechigai.kimito.link/sign-in/）。
     *   exosome は静的サイトなので Next の <SignIn/> は使えず、Clerk 標準の openSignIn()
     *   モーダルを自ドメインで開く。satellite なしで .kimito.link cookie 共有が効く。
     *
     * ★provider は指定しない。Clerk 標準の選択画面（X 主役・Apple / Google 併記）を出す。
     *   App Store 4.8 の「Apple を他のログインと同列に出す」はこの標準画面が満たす。
     *
     * @returns {Promise<void>} モーダルを開いたら resolve。ログイン成立の監視は呼び出し側。
     */
    function openSignIn() {
        // ★ワンタップXは「人がタップした呼び出し」のときだけ使う（2026-10-04 実損から追加）。
        //   関所（common.js の YEStorage.set）はゲストの書き込みで openSignIn() を自動で呼ぶ。
        //   advice.js のようにページ読み込み時に書くページでは、タップしていないのに
        //   X の認可画面へ強制遷移してしまう（以前は閉じられるモーダルが出るだけだった）。
        //   transient activation（直近のタップ・クリック）が無ければ通常の選択モーダルのまま。
        //   ★非同期処理の前に同期で判定する（activation は約5秒で切れ、Clerk 読込がそれを超えうる）。
        //   userActivation 非対応のブラウザは「タップ扱いにしない」側に倒す（fail-safe）。
        var viaTap = !!(navigator.userActivation && navigator.userActivation.isActive);
        reloadOnSessionChange = true;
        return Promise.all([loadClerk(), loadOneTap(), attachNativeXSheet()]).then(function (results) {
            var Clerk = results[0];
            watchClerk(Clerk);
            // signInFallbackRedirectUrl は「モーダルではなくページ遷移でログインした場合」の
            // 戻り先。モーダル運用では基本使われないが、念のため今の画面を指定する。
            Clerk.openSignIn({
                signInFallbackRedirectUrl: location.href,
                signUpFallbackRedirectUrl: location.href
            });
            // ★kimito.link 本体と同じ「Xワンタップ」: モーダルに出たXボタンへ本物のclickを
            //   1回送るだけ（Clerk の認証フロー自体には触れない。CLERK_X_LOGIN_PLAYBOOK §4.1）。
            //   部品が無い・ネイティブ・Xボタンが見つからない場合は、通常の選択モーダルのまま。
            if (viaTap && window.KimitoXOneTapSignIn) window.KimitoXOneTapSignIn.triggerAutoXClick();
        });
    }

    /** サインアウト。 */
    function signOut() {
        return loadClerk().then(function (Clerk) {
            watchClerk(Clerk);
            return Clerk.signOut();
        }).then(function () {
            syncAuthFlag(false);
        });
    }

    /**
     * 同期API呼び出し用のBearerトークンを取得する。
     * 都度呼ぶだけで、返り値をどこにも保存しないこと。
     */
    function getSyncToken() {
        if (!window.Clerk || !window.Clerk.session) return Promise.resolve(null);
        return window.Clerk.session.getToken();
    }

    /**
     * Clerk 側に本物のセッションがあるか確かめる。
     *
     * ★isSignedIn() はローカルの軽いフラグを見るだけなので、
     *   Clerk 側でセッションが切れていても true を返しうる。
     *   認証モード確認係（auth-mode.js）はそれを信じて通してしまうので、
     *   裏で実セッションを確かめてフラグを正す。
     *
     * @returns {Promise<boolean>} 本物のセッションがあれば true
     */
    function ensureSession() {
        return loadClerk().then(function (Clerk) {
            var ok = !!(Clerk && Clerk.session);
            // 実態に合わせてフラグを直す（次回の初期表示が正しくなる）
            syncAuthFlag(ok);
            return ok;
        }).catch(function () {
            // ★読み込めなかったときは「切れている」とみなさない。
            //   通信が細いだけで締め出すと、記録が見られなくなる。
            //   ゲートは既にローカルフラグで通しているので、ここでは何もしない。
            return true;
        });
    }

    /**
     * ログイン中のアカウント情報を取る（ヘッダーのアカウント表示用）。
     * ★すれ違ひ通信と同じく「誰として入っているか」を常時見せるために使う。
     *   Clerk を読み込んで user から表示名・ユーザー名・アイコンを取る。
     *   未ログイン・読み込み失敗時は null（呼び出し側で出さない）。
     * @returns {Promise<{name:string, username:string|null, imageUrl:string|null, xUsername:string|null, followers:number|null}|null>}
     */
    /** X 連携のユーザー名（@ 無し）。無ければ null。kimito-passport.js の xUsername と同じ読み方。 */
    function xUsernameOf(user) {
        var accounts = (user && user.externalAccounts) || [];
        for (var i = 0; i < accounts.length; i++) {
            var a = accounts[i] || {};
            var provider = String(a.provider || '');
            var name = typeof a.username === 'string' ? a.username.trim().replace(/^@+/, '') : '';
            if ((provider === 'x' || provider === 'twitter' || provider === 'oauth_x' || provider === 'oauth_twitter') && name) return name;
        }
        return null;
    }

    function getUser() {
        // ★ローカルフラグ（isSignedIn）ではなく Clerk の実セッションで判定する。
        //   フラグはモーダルでログインしたタブにしか立たず、別タブ・別端末・ticket
        //   ログインでは Clerk セッションが生きていてもフラグが無い（＝アカウント表示が
        //   出ない）ことがある。Clerk.user を実際に見る（2026-09-16 E2E で検出）。
        return loadClerk().then(function (Clerk) {
            var u = Clerk && Clerk.user;
            if (!u) return null;
            // ★X の @ID は X 連携のユーザー名（本家の公開ページと同じ読み方）。フォロワー数は本家が毎日
            //   publicMetadata に残した数だけ（kimito-passport.js の readFollowers）。無い・古いなら null（数を作らない）。
            var followers = null;
            try {
                var KP = typeof window !== 'undefined' ? window.KimitoPassport : null;
                var f = KP && typeof KP.readFollowers === 'function' ? KP.readFollowers(u.publicMetadata) : null;
                if (f && typeof f.count === 'number') followers = f.count;
            } catch (e) { followers = null; }
            return {
                name: u.fullName || u.username || u.firstName || 'あなた',
                username: u.username || null,
                imageUrl: u.imageUrl || u.profileImageUrl || null,
                xUsername: xUsernameOf(u),
                followers: followers
            };
        }).catch(function () { return null; });
    }

    /**
     * ログイン中の人の Clerk のユーザーID（記録の持ち主の印に使う。sync.js）。
     * 未ログイン・読み込み失敗時は null。
     * @returns {Promise<string|null>}
     */
    function getUserId() {
        return loadClerk().then(function (Clerk) {
            return (Clerk && Clerk.user && Clerk.user.id) ? String(Clerk.user.id) : null;
        }).catch(function () { return null; });
    }

    /**
     * Clerk 公式の UserButton を要素にマウントする（アカウント表示＋メニュー）。
     * ★車輪の再発明をしない。すれ違ひ通信・kimito.link と同じ Clerk 標準の UserButton を使う。
     *   アバターを押すと「アカウントの管理 / サインアウト / アカウントの追加」が Clerk 純正で出る。
     *   自前でログアウト導線やメニューを作らない。
     *   Vanilla JS なので React の <UserButton/> ではなく Clerk.mountUserButton(el, opts) を使う。
     *
     * @param {HTMLElement} el マウント先
     * @returns {Promise<boolean>} マウントできたら true（未ログイン・失敗時 false）
     */
    function mountUserButton(el) {
        if (!el) return Promise.resolve(false);
        return loadClerk().then(function (Clerk) {
            if (!Clerk || !Clerk.user || typeof Clerk.mountUserButton !== 'function') return false;
            syncAuthFlag(true);
            watchClerk(Clerk);
            Clerk.mountUserButton(el, {
                // 名前（@username）をアバターの横に出す＝「誰として入っているか」を常時表示。
                showName: true,
                // サインアウト後はトップへ。トップは未ログインでも中身が見える（auth-mode.js）。
                afterSignOutUrl: location.origin + '/',
                // 別アカウントへ切り替えたらトップに着地（記録の取り違えを防ぐ）。
                afterSwitchSessionUrl: location.origin + '/',
                appearance: {
                    elements: {
                        // クリック領域を広げて共通ヘッダーの誤タップを防ぐ（surechigai と同じ発想）。
                        // ★名前は1行で出す。日本語は1文字ごとに折り返せるので、iPhone の幅では
                        //   「こん/太」と2行に割れていた（2026-12-22 りんく「文字バランス悪」）。
                        //   長い名前は6文字ほどで「…」にし、アバターは左に寄せて余白を左右でそろえる。
                        userButtonTrigger: {
                            minHeight: '40px',
                            padding: '4px 12px 4px 4px',
                            borderRadius: '999px',
                            border: '1px solid #ebe0d0',
                            background: '#fff'
                        },
                        userButtonBox: { flexDirection: 'row-reverse', gap: '6px' },
                        userButtonOuterIdentifier: {
                            fontSize: '.74rem',
                            fontWeight: '700',
                            lineHeight: '1.2',
                            color: '#2e2622',
                            paddingLeft: '0',
                            whiteSpace: 'nowrap',
                            maxWidth: '6em',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis'
                        },
                        userButtonAvatarBox: { width: '30px', height: '30px' }
                    }
                }
            });
            return true;
        }).catch(function () { return false; });
    }

    if (isIosShell()) guardKimitoLoginLinksInIosShell();

    /**
     * アカウントの管理を Clerk 純正の画面でアプリの中に開く。
     * ★2026-12-23: アプリでは kimito.link/dashboard/ へのリンクが Safari に出ていた。
     * UserButton の「アカウントの管理」と同じ画面なので、外へ出ずに済む。
     */
    function openUserProfile() {
        return loadClerk().then(function (Clerk) {
            if (!Clerk || !Clerk.user || typeof Clerk.openUserProfile !== 'function') return false;
            watchClerk(Clerk);
            Clerk.openUserProfile();
            return true;
        });
    }

    window.YEAuth = {
        isSignedIn: isSignedIn,
        openUserProfile: openUserProfile,
        ensureSession: ensureSession,
        openSignIn: openSignIn,
        signOut: signOut,
        getSyncToken: getSyncToken,
        getUser: getUser,
        getUserId: getUserId,
        mountUserButton: mountUserButton,
        _loadClerk: loadClerk // フェーズ0.5の疎通検証で直接呼べるように公開
    };
})();
