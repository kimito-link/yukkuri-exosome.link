/**
 * 共通スクリプト - 全ページで読み込む
 */

// キャラクター情報
const CHARACTERS = {
    rink: {
        name: 'りんく',
        nameRomaji: 'rink',
        color: '#ff8fa3',
        role: 'ムードメーカー（食事・生活担当）',
        firstPerson: 'りんく',
        ending: 'でしょ',
        images: {
            normal: 'images/characters/link/link-yukkuri-normal-mouth-closed.png',
            smile: 'images/characters/link/link-yukkuri-smile-mouth-closed.png',
            smileOpen: 'images/characters/link/link-yukkuri-smile-mouth-open.png',
            blink: 'images/characters/link/link-yukkuri-blink-mouth-closed.png',
            half: 'images/characters/link/link-yukkuri-half-eyes-mouth-closed.png',
            halfOpen: 'images/characters/link/link-yukkuri-half-eyes-mouth-open.png',
            open: 'images/characters/link/link-yukkuri-normal-mouth-open.png'
        }
    },
    konta: {
        name: 'こん太',
        nameRomaji: 'konta',
        color: '#ffb347',
        role: '元気いっぱい（運動・健康担当）',
        firstPerson: 'ボク',
        ending: 'だよ',
        images: {
            normal: 'images/characters/konta/kitsune-yukkuri-normal.png',
            smile: 'images/characters/konta/kitsune-yukkuri-smile-mouth-closed.png',
            smileOpen: 'images/characters/konta/kitsune-yukkuri-smile-mouth-open.png',
            blink: 'images/characters/konta/kitsune-yukkuri-blink-mouth-closed.png',
            half: 'images/characters/konta/kitsune-yukkuri-half-eyes-mouth-closed.png',
            halfOpen: 'images/characters/konta/kitsune-yukkuri-half-eyes-mouth-open.png',
            open: 'images/characters/konta/kitsune-yukkuri-mouth-open.png'
        }
    },
    tanunee: {
        name: 'たぬ姉',
        nameRomaji: 'tanunee',
        color: '#c19a6b',
        role: '世話焼き（先生役・解説担当）',
        firstPerson: 'わたし',
        ending: 'よ',
        images: {
            normal: 'images/characters/tanunee/tanuki-yukkuri-normal-mouth-closed.png',
            smile: 'images/characters/tanunee/tanuki-yukkuri-smile-mouth-closed.png',
            smileOpen: 'images/characters/tanunee/tanuki-yukkuri-smile-mouth-open.png',
            blink: 'images/characters/tanunee/tanuki-yukkuri-blink-mouth-closed.png',
            half: 'images/characters/tanunee/tanuki-yukkuri-half-eyes-mouth-closed.png',
            halfOpen: 'images/characters/tanunee/tanuki-yukkuri-half-eyes-mouth-open.png',
            open: 'images/characters/tanunee/tanuki-yukkuri-normal-mouth-open.png'
        }
    }
};

/**
 * パスのプレフィックス取得（サブディレクトリ対応）
 * @param {number} depth - 階層の深さ（ルート=0、basics/xxx=2）
 */
function getBasePath(depth = 0) {
    return '../'.repeat(depth);
}

/**
 * 画像パスをプレフィックス付きで返す
 */
function getImagePath(charKey, expression, depth = 0) {
    const path = CHARACTERS[charKey]?.images?.[expression] || CHARACTERS[charKey]?.images?.normal;
    return getBasePath(depth) + path;
}

/**
 * キャラ画像。表示幅に合わせた WebP（360 / 720）を優先し、非対応時は PNG。
 * width は CSS ピクセルの表示サイズ。sizes に使う。
 */
function characterPicture(src, opt) {
    opt = opt || {};
    const alt = String(opt.alt || '').replace(/"/g, '&quot;');
    const w = opt.width || 120;
    const h = opt.height || w;
    const cls = opt.className ? ` class="${opt.className}"` : '';
    const extra = opt.extra ? ` ${opt.extra}` : '';
    const stem = String(src).replace(/\.png$/i, '');
    const decoding = /decoding=/.test(extra) ? '' : ' decoding="async"';
    return `<picture class="ye-pic"><source type="image/webp" srcset="${stem}-360.webp 360w, ${stem}-720.webp 720w" sizes="${w}px"><img src="${src}" alt="${alt}" width="${w}" height="${h}"${cls}${decoding}${extra}></picture>`;
}

/**
 * 現在の日付（YYYY-MM-DD）
 */
function getTodayKey() {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
}

/**
 * 日付フォーマット（M月D日(曜)）
 */
function formatDateJp(date = new Date()) {
    const m = date.getMonth() + 1;
    const d = date.getDate();
    const w = ['日', '月', '火', '水', '木', '金', '土'][date.getDay()];
    return `${m}月${d}日（${w}）`;
}

/**
 * ★ゲストのまま書いてよいキー（記録・個人データではないもの）。
 *   これ以外のキーはゲストでは書けず、ログインを求める（fail-closed）。
 *   設計書 DESIGN-kimito-family-prepaint-auth-mode-2026-09-29.md の関所（C-4）実装。
 *   - auth_signed_in: auth.js が持つ認証フラグ自体。書けないとログインが成立しない。
 *   - onboarding_done_v1: オンボーディング既読フラグ（onboarding.js の ONB_KEY）。
 *   - ref_partner: 紹介コード（refpartner.js）。記録ではなく流入元トラッキング。
 *   - guest_trial_start: ログインなしで記録できる3日間の始まりの日（下の yeGuestTrial）。
 *
 * ★2026-12-20 りんく決定「3日間はログインなしで記録OK」:
 *   ゲストでも、最初に記録を押した日から3日間（その日を1日目として3日目まで）は記録を書ける。
 *   書くのは端末の中（localStorage）だけ。サーバーへは送らない（sync.js は member 限定のまま）。
 *   4日目からは今までどおり関所でログインを求める。端末の記録は消さず、ログインすると
 *   sync.js の「ローカルにしか無い日付 → サーバーへ送る」でそのまま引き継がれる。
 *   3日間が始まるのは人がタップして記録したときだけ（ページを開いただけでは始まらない）。
 */
const YE_GUEST_ALLOWED_KEYS = ['auth_signed_in', 'onboarding_done_v1', 'ref_partner', 'guest_trial_start'];
const YE_GUEST_TRIAL_DAYS = 3;
const YE_GUEST_TRIAL_KEY = 'guest_trial_start';

/** 'YYYY-MM-DD' 同士の日数差（b − a）。読めなければ NaN。 */
function yeDaysBetween(a, b) {
    var re = /^(\d{4})-(\d{2})-(\d{2})$/;
    var ma = re.exec(a || '');
    var mb = re.exec(b || '');
    if (!ma || !mb) return NaN;
    var ta = Date.UTC(+ma[1], +ma[2] - 1, +ma[3]);
    var tb = Date.UTC(+mb[1], +mb[2] - 1, +mb[3]);
    return Math.round((tb - ta) / 86400000);
}

/**
 * ゲストの「ログインなしで記録できる3日間」の状態。
 * @returns {{started:boolean, active:boolean, ended:boolean, daysLeft:number}}
 *   daysLeft は今日を含めた残り日数（3日目なら1）。
 */
function yeGuestTrial() {
    var start = null;
    try {
        var raw = localStorage.getItem('ye_' + YE_GUEST_TRIAL_KEY);
        start = raw ? JSON.parse(raw) : null;
    } catch (e) { start = null; }
    if (!start) return { started: false, active: false, ended: false, daysLeft: YE_GUEST_TRIAL_DAYS };
    var d = yeDaysBetween(start, getTodayKey());
    // 端末の時計が戻った（d < 0）・読めない値は「始まったばかり」とみなさず、終わった側に倒す。
    if (!(d >= 0)) return { started: true, active: false, ended: true, daysLeft: 0 };
    var active = d < YE_GUEST_TRIAL_DAYS;
    return { started: true, active: active, ended: !active, daysLeft: active ? YE_GUEST_TRIAL_DAYS - d : 0 };
}

/**
 * いま記録を書いてよいか。member は常に true。
 * ゲストは3日間の中なら true。opts.start が true で、まだ始まっていなければ、
 * 人がタップした呼び出しのときだけ3日間を始めて true を返す。
 */
function yeCanRecord(opts) {
    if (yeIsMemberMode()) return true;
    var t = yeGuestTrial();
    if (t.active) return true;
    if (t.started || !(opts && opts.start)) return false;
    var viaTap = !!(navigator.userActivation && navigator.userActivation.isActive);
    if (!viaTap) return false;
    try {
        localStorage.setItem('ye_' + YE_GUEST_TRIAL_KEY, JSON.stringify(getTodayKey()));
        return true;
    } catch (e) {
        return false;
    }
}

/** 画面に「記録する」入口を出してよいか（member か、ゲストで3日間がまだ終わっていない）。 */
function yeRecordOpen() {
    if (yeIsMemberMode()) return true;
    return !yeGuestTrial().ended;
}

/**
 * 今の認証モードが member か（<html data-auth="member"> かどうか）。
 * auth-mode.js 読込前でも安全に呼べるよう、DOM 属性を直接見る。
 */
function yeIsMemberMode() {
    return document.documentElement.getAttribute('data-auth') === 'member';
}

/**
 * ★ログイン前に押した記録を、ログイン後に残す（2026-12-20）。
 *
 *   ゲストが記録をタップすると関所がログインを開くが、ログインして戻ってくると
 *   さっき押したものが残っていない。「押したのに消えた」は初めて記録しようとした人が
 *   やめてしまう場所なので、押した内容をタブの中（sessionStorage）だけに一時的に預かり、
 *   ログインして戻ったら1度だけ書く。
 *
 *   ★ゲストのまま localStorage の ye_ 記録キーは増やさない（関所の契約はそのまま）。
 *   ★人がタップしたときだけ預かる（ページを開いただけで書くモジュールの分は預からない）。
 *     userActivation 非対応のブラウザでは預からない側に倒す。
 *   ★書くのは、そのキーがまだ端末に無いときだけ。すでにある記録は上書きしない
 *     （健康の記録なので、失われる方向の動きは作らない。sync.js と同じ考え方）。
 *   ★30分たったものは捨てる。タブを閉じれば sessionStorage ごと消える。
 *
 *   画面が自分でゲストを止めている操作（ホームの「からだに合図」など、関所の手前で
 *   ログインを開くもの）は、値ではなく「何を押したか」を holdAction で預け、
 *   ログイン後にその画面が takeActions で受け取って、ふだんの保存処理でつけ直す。
 */
const yePendingWrites = (function () {
    var STORE_KEY = 'ye_pending_writes_v1';
    var TTL_MS = 30 * 60 * 1000;
    var MAX_ITEMS = 20;
    var MAX_VALUE_CHARS = 20000;

    function read() {
        try {
            var raw = sessionStorage.getItem(STORE_KEY);
            var list = raw ? JSON.parse(raw) : [];
            return Array.isArray(list) ? list : [];
        } catch (e) {
            return [];
        }
    }

    function write(list) {
        try {
            if (list.length) sessionStorage.setItem(STORE_KEY, JSON.stringify(list));
            else sessionStorage.removeItem(STORE_KEY);
        } catch (e) {}
    }

    function isPlainObject(v) {
        return v !== null && typeof v === 'object' && !Array.isArray(v);
    }

    function hold(key, value) {
        try {
            var viaTap = !!(navigator.userActivation && navigator.userActivation.isActive);
            if (!viaTap) return false;
            var json = JSON.stringify(value);
            if (json === undefined || json.length > MAX_VALUE_CHARS) return false;
            var now = Date.now();
            var list = read().filter(function (it) { return it && now - it.at < TTL_MS; });
            var found = null;
            for (var i = 0; i < list.length; i++) {
                if (list[i].key === key) { found = list[i]; break; }
            }
            if (found) {
                // ゲストは1回目が保存されていないので、2回目の値に1回目が入っていない。
                // オブジェクト同士なら合わせて預かる。
                found.value = isPlainObject(found.value) && isPlainObject(value)
                    ? Object.assign({}, found.value, value)
                    : value;
                found.at = now;
            } else {
                list.push({ key: key, value: value, at: now });
            }
            write(list.slice(-MAX_ITEMS));
            return true;
        } catch (e) {
            return false;
        }
    }

    /** 画面が自分でゲストを止めた操作を預かる（人がタップしたときだけ）。 */
    function holdAction(type, payload) {
        try {
            var viaTap = !!(navigator.userActivation && navigator.userActivation.isActive);
            if (!viaTap) return false;
            var json = JSON.stringify(payload);
            if (json === undefined || json.length > MAX_VALUE_CHARS) return false;
            var now = Date.now();
            var list = read().filter(function (it) {
                return it && now - it.at < TTL_MS
                    && !(it.action === type && JSON.stringify(it.payload) === json);
            });
            list.push({ action: type, payload: payload, at: now });
            write(list.slice(-MAX_ITEMS));
            return true;
        } catch (e) {
            return false;
        }
    }

    /** member モードの画面が、自分の種類の預かり操作を受け取る（受け取った分は消える）。 */
    function takeActions(type) {
        if (!yeIsMemberMode()) return [];
        var now = Date.now();
        var list = read();
        var mine = [];
        var rest = [];
        list.forEach(function (it) {
            if (!it || now - it.at >= TTL_MS) return;
            if (it.action === type) mine.push(it.payload);
            else rest.push(it);
        });
        write(rest);
        return mine;
    }

    var noticed = false;
    /**
     * 「残しました」を1ページに1回だけ短く出す。
     * ★ログイン直後は「おかえり」「+EP」のトーストが先に出て、App.showToast は1つずつしか
     *   出せないので、それが消えてから出す。App が無いページは同じ見た目の簡易版で出す。
     */
    function notice() {
        if (noticed) return;
        noticed = true;
        var text = 'さっき押した記録を残しました';
        var show = function () {
            if (typeof App !== 'undefined' && App && typeof App.showToast === 'function') {
                App.showToast(text, '✓', 3000);
                return;
            }
            var el = document.createElement('div');
            el.setAttribute('role', 'status');
            el.textContent = text;
            el.style.cssText = 'position:fixed;left:50%;bottom:calc(84px + env(safe-area-inset-bottom));'
                + 'transform:translateX(-50%);z-index:9999;padding:10px 16px;border-radius:999px;'
                + 'background:rgb(74 55 48 / 0.92);color:#fff;font-size:14px;line-height:1.4;'
                + 'max-width:calc(100% - 32px);text-align:center;pointer-events:none;';
            document.body.appendChild(el);
            setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 3200);
        };
        var later = function () { setTimeout(show, 2800); };
        try {
            if (document.readyState !== 'loading') later();
            else document.addEventListener('DOMContentLoaded', later);
        } catch (e) {}
    }

    /** member モードで呼ぶ。値の預かり分を書き、書いた件数を返す（操作の預かり分は残す）。 */
    function flush() {
        var list = read();
        if (!list.length) return 0;
        var now = Date.now();
        write(list.filter(function (it) { return it && it.action && now - it.at < TTL_MS; }));
        var written = 0;
        list.forEach(function (it) {
            if (!it || it.action || typeof it.key !== 'string' || now - it.at >= TTL_MS) return;
            try {
                if (localStorage.getItem('ye_' + it.key) !== null) return; // 既存の記録は守る
                localStorage.setItem('ye_' + it.key, JSON.stringify(it.value));
                written++;
            } catch (e) {}
        });
        return written;
    }

    return { hold: hold, holdAction: holdAction, takeActions: takeActions, flush: flush, notice: notice };
})();

/**
 * ログインして戻ってきたら、預かっていた記録を書く。
 * ★common.js は defer の先頭で読まれるので、各画面のモジュールが描く前に書き終わる。
 */
(function () {
    try {
        if (!yeIsMemberMode()) return;
        if (yePendingWrites.flush() > 0) yePendingWrites.notice();
    } catch (e) {}
})();

/**
 * 3日間が終わったゲストが記録しようとしたとき、ログインを開く前に1度だけ理由を出す。
 */
var yeTrialEndedNoticeShown = false;
function yeTrialEndedNotice() {
    try {
        if (yeTrialEndedNoticeShown || !yeGuestTrial().ended) return;
        yeTrialEndedNoticeShown = true;
        if (typeof App !== 'undefined' && App && typeof App.showToast === 'function') {
            App.showToast('ログインすると、3日間の記録をそのまま引き継いで続けられます', '✓', 4000);
        }
    } catch (e) {}
}

/**
 * LocalStorage ヘルパー
 */
const YEStorage = {
    get(key, defaultValue = null) {
        try {
            const raw = localStorage.getItem(`ye_${key}`);
            return raw ? JSON.parse(raw) : defaultValue;
        } catch (e) {
            return defaultValue;
        }
    },
    /**
     * ★関所: ゲストは YE_GUEST_ALLOWED_KEYS 以外のキーを書けない。
     *   ただし「ログインなしで記録できる3日間」の中は書ける（yeCanRecord）。
     *   書けないときは YEAuth.openSignIn() を呼び、保存はしない（false を返す）。
     *   新しいモジュールがキーを追加しても、ここを通る限り自動的に守られる。
     */
    set(key, value) {
        if (!yeIsMemberMode() && YE_GUEST_ALLOWED_KEYS.indexOf(key) === -1 && !yeCanRecord({ start: true })) {
            yePendingWrites.hold(key, value);
            yeTrialEndedNotice();
            if (typeof YEAuth !== 'undefined' && YEAuth.openSignIn) YEAuth.openSignIn();
            return false;
        }
        try {
            localStorage.setItem(`ye_${key}`, JSON.stringify(value));
            return true;
        } catch (e) {
            return false;
        }
    },
    remove(key) {
        try {
            localStorage.removeItem(`ye_${key}`);
        } catch (e) {}
    }
};

/**
 * 配列からランダム1要素
 */
function pickRandom(arr) {
    return arr[Math.floor(Math.random() * arr.length)];
}

/**
 * 配列をシャッフル（破壊的でない）
 */
function shuffle(arr) {
    const result = [...arr];
    for (let i = result.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [result[i], result[j]] = [result[j], result[i]];
    }
    return result;
}

/**
 * kimito.link 系サービス共通の「運営表記＋法務リンク」（kimito-legal-footer.js）を出す。
 * ★部品は web-ios-android/templates/web/legal-footer/ の無改変コピー（kit の check-drift で同期を見張る）。
 *   サービス固有の値はここの opts だけ。利用規約（/terms/、2026-12-01 作成）とプライバシーポリシーを渡す
 *   （存在しないページへのリンクは出さない）。
 * ★出す場所は2つだけ: injectChrome のフッター（情報ページ全部）と、Me 画面（アプリ内の入口）。
 *   アプリ画面の全タブの下に出すとタブバーと競合するため、各タブには出さない。
 * ★何度呼んでも1つだけ（部品が冪等）。読み込みに失敗してもページ本体は壊さない。
 */
function mountLegalFooter(depth = 0) {
    const opts = { serviceName: 'ゆっくりエクソソーム', terms: '/terms/', privacy: '/privacy/' };
    if (window.KimitoLegalFooter) {
        window.KimitoLegalFooter.mount(opts);
        return;
    }
    const s = document.createElement('script');
    s.async = true;
    s.src = getBasePath(depth) + 'js/kimito-legal-footer.js';
    s.dataset.serviceName = opts.serviceName;
    s.dataset.terms = opts.terms;
    s.dataset.privacy = opts.privacy;
    // currentScript が取れない環境の保険。mount は冪等。
    s.onload = () => {
        if (window.KimitoLegalFooter) window.KimitoLegalFooter.mount(opts);
    };
    document.head.appendChild(s);
}

/**
 * ヘッダー/フッターを挿入
 */
function injectChrome(depth = 0) {
    const base = getBasePath(depth);
    const header = document.querySelector('[data-header]');
    if (header && !header.innerHTML.trim()) {
        header.innerHTML = `
            <header class="site-header">
                <div class="site-header__inner">
                    <a href="${base}" class="site-logo">
                        <span class="site-logo__icon">🧬</span>
                        <span>ゆっくりエクソソーム</span>
                    </a>
                    <nav>
                        <ul class="site-nav">
                            <li><a href="${base}articles/">記事</a></li>
                            <li><a href="${base}#apps">仕掛け</a></li>
                            <li><a href="${base}characters/">キャラ</a></li>
                            <li><a href="${base}about/">サイトについて</a></li>
                        </ul>
                    </nav>
                    <a href="https://kimito-link.com/" target="_blank" rel="noopener" class="site-header__sister" title="キミトリンクプロジェクト（ブランド）">
                        <img src="${base}images/kimito-link-logo/logo_kimito-link_RGB_maru_blue.png" alt="Kimito-Link" loading="lazy">
                    </a>
                </div>
            </header>
        `;
    }

    const footer = document.querySelector('[data-footer]');
    if (footer && !footer.innerHTML.trim()) {
        footer.innerHTML = `
            <footer class="site-footer">
                <div class="site-footer__inner">
                    <div class="site-footer__sister">
                        <a href="https://kimito-link.com/" target="_blank" rel="noopener" class="site-footer__sister-link">
                            <img src="${base}images/kimito-link-logo/logo_kimito-link_RGB_color-160.webp" alt="Kimito-Link" width="43" height="32" loading="lazy">
                        </a>
                    </div>
                    <div class="site-footer__disclaimer">
                        <strong>免責事項</strong><br>
                        当サイトは、エクソソームに関する一般的な情報をゆっくり3人組のキャラクターを通じて分かりやすく伝えることを目的とした情報サイトです。掲載内容は公開されている文献や一般的な知見をもとにしていますが、医療行為や診断、治療効果を保証するものではありません。施術や健康に関する個別のご相談は、必ず医療機関にて医師にご確認ください。本サイトは医療広告ガイドラインに配慮し、効果の断定的な表現を避けています。
                    </div>
                    <nav class="site-footer__nav">
                        <a href="${base}">ホーム</a>
                        <a href="${base}characters/">キャラ紹介</a>
                        <a href="${base}about/">サイトについて</a>
                        <a href="${base}glossary/">用語集</a>
                    </nav>
                    <div id="kimito-legal-footer"></div>
                    <div class="site-footer__copyright">
                        © exosome.kimito.link — ゆっくり3人組と学ぶエクソソーム<br>
                        <small>キャラクター提供：<a href="https://kimito-link.com/" target="_blank" rel="noopener">Kimito-Link</a></small>
                    </div>
                </div>
            </footer>
        `;
        mountLegalFooter(depth);
    }
}

/**
 * 会話バブルHTMLを生成
 */
function buildDialogTurn(speaker, text, side = 'left', expression = 'smile', depth = 0) {
    const char = CHARACTERS[speaker];
    if (!char) return '';
    const sideClass = side === 'right' ? 'dialog__turn--right' : '';
    const img = characterPicture(getImagePath(speaker, expression, depth), {
        alt: char.name,
        width: 64,
        height: 64,
        extra: 'loading="lazy"'
    });
    return `
        <div class="dialog__turn dialog__turn--${speaker} ${sideClass}">
            <div class="dialog__avatar">
                ${img}
            </div>
            <div class="dialog__body">
                <div class="dialog__name">${char.name}</div>
                <div class="dialog__bubble">
                    <p>${text}</p>
                </div>
            </div>
        </div>
    `;
}

/**
 * 共通の <head> 要素を挿入（アイコン・OG・マニフェスト）
 * 個別の <title>/<meta description> は各HTMLに記述する想定
 */
function injectHeadMeta(depth = 0) {
    const base = getBasePath(depth);
    const head = document.head;
    if (!head) return;

    const ogImageUrl = `${base}icons/og-image.jpg`;
    const tags = [
        // ファビコン
        `<link rel="icon" type="image/x-icon" href="${base}icons/favicon.ico">`,
        `<link rel="icon" type="image/png" sizes="16x16" href="${base}icons/favicon-16.png">`,
        `<link rel="icon" type="image/png" sizes="32x32" href="${base}icons/favicon-32.png">`,
        `<link rel="icon" type="image/png" sizes="48x48" href="${base}icons/favicon-48.png">`,
        // Apple touch icon
        `<link rel="apple-touch-icon" href="${base}icons/apple-touch-icon.png">`,
        // PWA manifest
        `<link rel="manifest" href="${base}manifest.webmanifest">`,
        // テーマカラー
        `<meta name="theme-color" content="#FFFAF3">`,
        // iOS PWA
        `<meta name="apple-mobile-web-app-capable" content="yes">`,
        `<meta name="apple-mobile-web-app-status-bar-style" content="default">`,
        `<meta name="apple-mobile-web-app-title" content="ゆっくりエクソ">`,
        // OG（汎用）
        `<meta property="og:image" content="${ogImageUrl}">`,
        `<meta property="og:image:width" content="1200">`,
        `<meta property="og:image:height" content="630">`,
        `<meta name="twitter:card" content="summary_large_image">`,
        `<meta name="twitter:image" content="${ogImageUrl}">`,
    ];

    // 重複防止：既に同じものがあれば追加しない
    const wrap = document.createElement('div');
    wrap.innerHTML = tags.join('\n');
    Array.from(wrap.children).forEach(el => {
        // 同じ rel/property/name の既存タグはスキップ
        const sel = el.tagName === 'LINK'
            ? `link[rel="${el.getAttribute('rel')}"][sizes="${el.getAttribute('sizes') || ''}"]`
            : el.hasAttribute('property')
                ? `meta[property="${el.getAttribute('property')}"]`
                : `meta[name="${el.getAttribute('name')}"]`;
        if (!head.querySelector(sel)) {
            head.appendChild(el);
        }
    });
}

/**
 * LINE 友だち追加。
 * 既定のリンク先はページ内の QR（#line-add-qr）。iPhone / Android スマホだけ
 * data-line-href（https://lin.ee/...）に差し替える。
 * iPad やパソコンで lin.ee を開くと、LINE のページが「LINEアプリを開く」（line://）になり、
 * アプリが無いとそこで止まる。QR ならその端末に LINE が無くても追加できる。
 */
/**
 * 文字をクリップボードへコピーする（サイト内のコピーは全部これを通す）。
 *
 * ★navigator.clipboard.writeText は、許可が無い・https でない・タップの直後でない、
 *   などで Promise が reject する（2026-12 の夜間巡回で
 *   「Failed to execute 'writeText' on 'Clipboard': Write permission denied.」が
 *   未処理のまま本番に出た。web-ios-android issue #228）。
 *   だから必ず try/catch で受け、だめなら隠した textarea + execCommand('copy') を試す。
 * 戻り値: Promise<boolean>（コピーできたら true）。reject はしない。
 *   false のときの見せ方（手で写してもらう等）は呼び出し側が決める。
 */
async function yeCopyText(text) {
    var s = String(text == null ? '' : text);
    try {
        if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
            await navigator.clipboard.writeText(s);
            return true;
        }
    } catch (e) {
        // 許可なし等。下の方法を試す
    }
    var ta = null;
    try {
        ta = document.createElement('textarea');
        ta.value = s;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.top = '-1000px';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        return document.execCommand('copy') === true;
    } catch (e) {
        return false;
    } finally {
        if (ta && ta.parentNode) ta.parentNode.removeChild(ta);
    }
}

function lineAppLikely() {
    var ua = navigator.userAgent || '';
    if (/iPhone|iPod/.test(ua)) return true;
    if (/Android/.test(ua) && /Mobile/.test(ua)) return true;
    return false;
}

function upgradeLineAddLinks() {
    if (!lineAppLikely()) return;
    document.querySelectorAll('[data-line-add]').forEach(function (a) {
        var href = a.getAttribute('data-line-href');
        if (href) a.setAttribute('href', href);
    });
}

// DOM ready
if (typeof window !== 'undefined') {
    // headは即実行で間に合うように
    const depthEarly = parseInt(
        (document.body && document.body.dataset.depth) || '0',
        10
    );
    if (document.head) {
        injectHeadMeta(depthEarly);
    }

    document.addEventListener('DOMContentLoaded', () => {
        const depth = parseInt(document.body.dataset.depth || '0', 10);
        injectChrome(depth);
        injectHeadMeta(depth);
        upgradeLineAddLinks();
        bootYeAppUpdate();
    });
}

/**
 * 画面の更新確認（js/app-update.js）。
 * スクリプトの場所は common.js 自身の URL から決める。
 * body の data-depth は多くのページで未設定なので、それに頼ると /me/js/ を見に行ってしまう。
 */
function bootYeAppUpdate() {
    if (document.querySelector('script[data-ye-app-update]')) return;
    let base = '';
    const scripts = document.getElementsByTagName('script');
    for (let i = scripts.length - 1; i >= 0; i--) {
        const src = scripts[i].src || '';
        if (/js\/common\.js(\?|$)/.test(src)) {
            base = src.replace(/js\/common\.js(\?.*)?$/, '');
            break;
        }
    }
    if (!base) return;
    const s = document.createElement('script');
    s.src = base + 'js/app-update.js';
    s.defer = true;
    s.setAttribute('data-ye-app-update', '');
    document.head.appendChild(s);
}


/**
 * アプリ（iOS の Capacitor シェル）の中で「新しいタブで開く」リンクを押したとき、Safari に出さない（2026-12-23）。
 *
 * ★なぜ要るか: Capacitor の WKWebView は新しいタブを開けず、target=_blank を Safari に渡す
 *   （@capacitor/ios 8.7.2 WebViewDelegationHandler.swift の createWebViewWith → UIApplication.open）。
 *   Safari はアプリとログインが別なので、「Me → kimito.link マイページ」やランキング参加を押すと、
 *   ログイン済みなのに未ログインの kimito.link が開いていた（全アプリ点検で見つけた）。
 *   本家 kimito.link（components/NativeSameOriginLinks.tsx）と同じく、document の click を1か所で拾う。
 * ★アプリ自身のページ（exosome.kimito.link）は、いつでもアプリの中で開く。
 * ★kimito.link（共通アカウント・ランキング）は、アプリの中で開くとログインが引き継がれる（Clerk が同じ）。
 *   ただしアプリへ戻る手段が要るので、横スワイプで戻れるシェル（YeBridgeViewController が
 *   ye_shell_back=1 を入れる版）のときだけアプリの中で開く。古いシェルでは今までどおり外で開く。
 * ★X・LINE・ストアなど、それ以外は今までどおりアプリの外で開く。
 * ★Web（ブラウザ）と Android の TWA には window.Capacitor が無いので、何もしない。
 */
function yeInAppLinkHref(anchor, origin, canSwipeBack) {
    if (!anchor || (anchor.getAttribute('target') || '').toLowerCase() !== '_blank') return null;
    if (anchor.hasAttribute && anchor.hasAttribute('download')) return null;
    let url;
    try {
        url = new URL(anchor.getAttribute('href') || '', origin);
    } catch (e) {
        return null;
    }
    if (url.protocol !== 'https:' && url.origin !== origin) return null;
    if (url.origin === origin) return url.href;
    const host = url.hostname;
    if (canSwipeBack && (host === 'kimito.link' || host.endsWith('.kimito.link'))) return url.href;
    return null;
}

(function () {
    try {
        const C = window.Capacitor;
        if (!C || typeof C.isNativePlatform !== 'function' || !C.isNativePlatform()) return;
    } catch (e) {
        return;
    }
    document.addEventListener('click', function (e) {
        if (e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        const a = e.target && e.target.closest ? e.target.closest('a[href]') : null;
        let canSwipeBack = false;
        try { canSwipeBack = sessionStorage.getItem('ye_shell_back') === '1'; } catch (err) {}
        const href = yeInAppLinkHref(a, window.location.origin, canSwipeBack);
        if (!href) return;
        e.preventDefault();
        window.location.assign(href);
    }, true);
})();
