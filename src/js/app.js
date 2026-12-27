/**
 * アプリ全体のコア機能
 * - レベル・経験値・連続日数
 * - クエスト状態管理
 * - ボトムタブ
 * - 共通UI（ステータスバー・トースト）
 */

// レベル定義
const LEVELS = [
    { lv: 1,  name: '細胞のたまご',   ep: 0,    stage: 'egg' },
    { lv: 2,  name: 'ちっちゃい細胞', ep: 50,   stage: 'egg' },
    { lv: 3,  name: 'ちっちゃい細胞', ep: 120,  stage: 'egg' },
    { lv: 4,  name: 'うごく細胞',     ep: 220,  stage: 'egg' },
    { lv: 5,  name: 'うごく細胞',     ep: 350,  stage: 'egg' },
    { lv: 6,  name: 'めばえ',         ep: 520,  stage: 'sprout' },
    { lv: 7,  name: 'めばえ',         ep: 720,  stage: 'sprout' },
    { lv: 8,  name: 'すくすく細胞',   ep: 960,  stage: 'sprout' },
    { lv: 9,  name: 'すくすく細胞',   ep: 1240, stage: 'sprout' },
    { lv: 10, name: '元気いっぱい',   ep: 1560, stage: 'sprout' },
    { lv: 12, name: '元気いっぱい',   ep: 2300, stage: 'sprout' },
    { lv: 15, name: 'おとな細胞',     ep: 3700, stage: 'bloom' },
    { lv: 18, name: 'おとな細胞',     ep: 5500, stage: 'bloom' },
    { lv: 20, name: '熟練細胞',       ep: 7000, stage: 'bloom' },
    { lv: 25, name: '達人細胞',       ep: 11500,stage: 'bloom' },
    { lv: 26, name: '銀河細胞',       ep: 12500,stage: 'galaxy' },
    { lv: 30, name: 'マスター',       ep: 18000,stage: 'galaxy' }
];

// ステージ別の絵文字
const STAGE_ICONS = {
    egg: '🥚',
    sprout: '🌱',
    bloom: '🌸',
    galaxy: '🌌'
};

// EP取得テーブル
const EP_REWARDS = {
    selfcare_item: 10,      // セルフケア1項目達成
    selfcare_full: 30,      // 全部達成ボーナス
    quiz_correct: 20,       // クイズ1問正解
    quiz_perfect: 100,      // 全問正解
    daily_login: 5,         // ログインボーナス
    streak_3: 50,           // 3日連続
    streak_7: 150,          // 7日連続
    streak_30: 800          // 30日連続
};

// アプリ状態
/**
 * ★ゲストかどうか（2026-10-16 の実損で追加）。
 *
 *   EP・連続日数・記録は【個人のデータ】なので関所(YEStorage.set)の対象で、
 *   ゲストが書くとログインモーダルが開く。ところが checkIn() は
 *   injectAppShell()（全ページ共通の外枠）から呼ばれるため、
 *   【どのページでも開いた瞬間に】ログインを求める状態になっていた。
 *   トップページ(LP)も含む8ページが該当した。
 *
 *   ★個別のページに if を足す方式は漏れる（advice.js だけ直して再発した）。
 *     記録の入口（addEP / checkIn）でまとめて止める。
 *   ★許可リストにキーを足して回避しない。common.js の方針は
 *     「ゲストが書いてよいのは記録・個人データでないものだけ」。
 */
function yeIsGuest() {
    return document.documentElement.getAttribute('data-auth') !== 'member';
}

/**
 * iOS（Capacitor）・Android（TWA）・ホーム画面のウェブアプリで開いているか。
 * lp-clinic.js の isAppShell と同じ見方（ホームは lp-clinic.js を読まないので、ここに置く）。
 * 迷ったら「アプリ」とみなす＝料金・LINE・外部購入の導線を出さない側に倒す。
 */
function yeIsAppShell() {
    try {
        if (window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform()) return true;
    } catch (e) { return true; }
    try {
        if (window.sessionStorage && window.sessionStorage.getItem('ye_shell')) return true;
    } catch (e) {}
    try {
        if (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) return true;
    } catch (e) {}
    try {
        if (typeof document.referrer === 'string' && document.referrer.indexOf('android-app://') === 0) return true;
    } catch (e) {}
    return false;
}

const App = {
    /** 現在のEPを取得 */
    getEP() {
        return YEStorage.get('app_ep', 0);
    },

    /** EPを追加（レベルアップ検知あり） */
    addEP(amount, source = '') {
        // ★記録できないゲストは記録しない（関所に当たってログインモーダルが開くのを防ぐ）。
        //   ログインなしの3日間の中なら EP も貯まる（common.js yeCanRecord）。
        if (!yeCanRecord()) return null;
        if (amount <= 0) return null;
        const before = this.getEP();
        const after = before + amount;
        YEStorage.set('app_ep', after);

        const beforeLv = this.calcLevel(before);
        const afterLv = this.calcLevel(after);

        // ログ保存
        const log = YEStorage.get('app_ep_log', []);
        log.push({ date: getTodayKey(), source, amount, ts: Date.now() });
        if (log.length > 200) log.splice(0, log.length - 200);
        YEStorage.set('app_ep_log', log);

        const leveledUp = afterLv.lv > beforeLv.lv;
        return { before, after, beforeLv, afterLv, leveledUp, gained: amount };
    },

    /** EPからレベル情報を計算 */
    calcLevel(ep) {
        let current = LEVELS[0];
        let next = LEVELS[1] || null;
        for (let i = 0; i < LEVELS.length; i++) {
            if (ep >= LEVELS[i].ep) {
                current = LEVELS[i];
                next = LEVELS[i + 1] || null;
            } else {
                break;
            }
        }
        const progressEp = ep - current.ep;
        const neededEp = next ? (next.ep - current.ep) : 0;
        const percent = next ? Math.min(100, (progressEp / neededEp) * 100) : 100;
        return {
            ...current,
            ep,
            next,
            progressEp,
            neededEp,
            percent
        };
    },

    /** 現在のレベル情報を取得 */
    getLevel() {
        return this.calcLevel(this.getEP());
    },

    /** 連続日数 */
    getStreak() {
        const lastDate = YEStorage.get('app_last_active', null);
        const today = getTodayKey();
        if (!lastDate) return 0;

        const last = new Date(lastDate);
        const t = new Date(today);
        const diffDays = Math.floor((t - last) / (1000 * 60 * 60 * 24));

        // 2日以上空いたらリセット表示
        if (diffDays > 1) return 0;
        return YEStorage.get('app_streak', 0);
    },

    /**
     * 直近 n 日のうち、アプリを開いた日（YYYY-MM-DD の配列・古い順）。
     *
     * ★いちばん上に置く数字は連続日数ではなくこちら（HANDOFF-20260824.md §5）。
     *   連続日数は1日空くとゼロに戻り「もういいや」を招く。こちらは1日空いても
     *   1つ減るだけで、翌日開けばまた1つ増える。
     * ★app_active_days が無い時期の分は app_ep_log（毎日のチェックインで必ず1行入る）
     *   から拾うので、以前から使っている人もゼロから始まらない。
     */
    getRecentDays(n = 14) {
        const seen = new Set(YEStorage.get('app_active_days', []) || []);
        (YEStorage.get('app_ep_log', []) || []).forEach(e => { if (e && e.date) seen.add(e.date); });
        const out = [];
        for (let i = n - 1; i >= 0; i--) {
            const d = new Date();
            d.setDate(d.getDate() - i);
            const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
            if (seen.has(key)) out.push(key);
        }
        return out;
    },

    /** チェックイン処理（1日1回） */
    checkIn() {
        // ★ゲストは記録しない。ここは injectAppShell から全ページで呼ばれるので、
        //   止めないと「開いた瞬間にログインを求められる」ことになる。
        //   ログインなしの3日間の中だけは数える（3日間を始めるのはタップした記録だけ）。
        if (!yeCanRecord()) return { newDay: false };
        const today = getTodayKey();
        const last = YEStorage.get('app_last_active', null);
        if (last === today) return { newDay: false };

        const yesterday = new Date();
        yesterday.setDate(yesterday.getDate() - 1);
        const yKey = `${yesterday.getFullYear()}-${String(yesterday.getMonth() + 1).padStart(2, '0')}-${String(yesterday.getDate()).padStart(2, '0')}`;

        let newStreak;
        if (last === yKey) {
            // 昨日来てた = 連続
            newStreak = YEStorage.get('app_streak', 0) + 1;
        } else {
            // 久しぶり = リセット
            newStreak = 1;
        }
        YEStorage.set('app_streak', newStreak);
        YEStorage.set('app_last_active', today);

        // 開いた日の一覧（直近90日ぶん）。getRecentDays が読む。
        const days = (YEStorage.get('app_active_days', []) || []).filter(d => d !== today);
        days.push(today);
        if (days.length > 90) days.splice(0, days.length - 90);
        YEStorage.set('app_active_days', days);

        // ログインボーナス
        const result = this.addEP(EP_REWARDS.daily_login, 'daily_login');

        // ストリーク報酬チェック
        if (newStreak === 3) this.addEP(EP_REWARDS.streak_3, 'streak_3');
        if (newStreak === 7) this.addEP(EP_REWARDS.streak_7, 'streak_7');
        if (newStreak === 30) this.addEP(EP_REWARDS.streak_30, 'streak_30');

        return { newDay: true, streak: newStreak, epResult: result };
    },

    /** 今日のクエスト達成状況 */
    getTodayQuests() {
        const today = getTodayKey();
        const careData = YEStorage.get(`selfcare_${today}`, []);
        const quizData = YEStorage.get(`daily_quiz_${today}`, { answered: 0, correct: 0 });
        const adviceData = YEStorage.get(`advice_${today}`, false);

        return {
            care: {
                done: careData.length >= 3,
                progress: careData.length,
                total: 6
            },
            quiz: {
                done: quizData.answered >= 3,
                progress: quizData.answered,
                correct: quizData.correct,
                total: 3
            },
            advice: {
                done: adviceData === true
            }
        };
    },

    /** アドバイス引いた記録 */
    markAdviceDone() {
        const today = getTodayKey();
        const key = `advice_${today}`;
        if (YEStorage.get(key, false)) return false;
        YEStorage.set(key, true);
        return true;
    },

    /** 今日のキャラ気分（連続日数で変化） */
    getMoodCharacter() {
        const streak = this.getStreak();
        const lastDate = YEStorage.get('app_last_active', null);
        const today = getTodayKey();
        const isToday = lastDate === today;

        if (!isToday) {
            // 久しぶり
            return {
                charKey: 'rink',
                expression: 'half',
                message: 'おかえり！また会えてうれしい。今日のチェックイン、しよっ？'
            };
        }
        if (streak >= 7) {
            return {
                charKey: 'tanunee',
                expression: 'smileOpen',
                message: `${streak}日連続！素晴らしい習慣ね。あなたの細胞も喜んでいるわよ。`
            };
        }
        if (streak >= 3) {
            return {
                charKey: 'konta',
                expression: 'smileOpen',
                message: `${streak}日連続だね！この調子だよ。今日も一緒に頑張ろう！`
            };
        }
        return {
            charKey: 'rink',
            expression: 'smile',
            message: 'やっほー！今日のセルフケア、何からはじめる？'
        };
    },

    /** トースト表示 */
    showToast(text, icon = '🎉', duration = 2400) {
        const existing = document.querySelector('.app-toast');
        if (existing) existing.remove();
        const toast = document.createElement('div');
        toast.className = 'app-toast';
        toast.innerHTML = `<span class="app-toast__icon">${icon}</span><span class="app-toast__text">${text}</span>`;
        document.body.appendChild(toast);
        requestAnimationFrame(() => toast.classList.add('app-toast--show'));
        setTimeout(() => {
            toast.classList.remove('app-toast--show');
            setTimeout(() => toast.remove(), 400);
        }, duration);
    },

    /** レベルアップ通知 */
    notifyLevelUp(result) {
        if (!result || !result.leveledUp) return;
        this.showToast(`Lv.${result.afterLv.lv} ${result.afterLv.name}！`, '🎉', 3500);
    },

    /** EP獲得通知 */
    notifyEP(amount, label) {
        if (amount <= 0) return;
        this.showToast(`+${amount} EP ${label || ''}`, '✨', 2000);
    }
};

/** 下のタブの線画アイコン（ホームの入口カードと同じ描き方: 線だけ・currentColor・太さ1.7） */
const TAB_ICONS = {
    home: '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" focusable="false"><path d="M3.5 10.5 12 3.5l8.5 7"/><path d="M5.5 9v11h13V9"/><path d="M10 20v-5.5h4V20"/></svg>',
    care: '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" focusable="false"><path d="M12 20s-7.5-4.4-7.5-9.6A4.1 4.1 0 0 1 12 7.8a4.1 4.1 0 0 1 7.5 2.6C19.5 15.6 12 20 12 20z"/><path d="m9.2 12.2 2 2 3.6-3.8"/></svg>',
    memo: '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" focusable="false"><rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 2.8v2.6M15 2.8v2.6"/><path d="M8.5 10h7M8.5 13.5h7M8.5 17h4"/></svg>',
    grow: '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" focusable="false"><path d="M12 21v-8"/><path d="M12 13c0-4 2.5-6.5 7-6.5 0 4.2-2.7 6.5-7 6.5z"/><path d="M12 15.5c0-3.2-2-5.2-5.8-5.2 0 3.4 2.2 5.2 5.8 5.2z"/></svg>',
    me:   '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" focusable="false"><circle cx="12" cy="8" r="3.8"/><path d="M4.8 20.5c.8-4 3.6-6 7.2-6s6.4 2 7.2 6"/></svg>'
};

/**
 * アプリシェル（ステータスバー＋タブ）を挿入
 * @param {string} activeTab - 'today'|'care'|'quiz'|'garden'|'me'
 * @param {number} depth - パス階層
 */
/**
 * 帯のフォロワー数の札を描く。数の読み方（30日より古い・日付なしは出さない）は本家の写し
 * js/kimito-passport.js の readFollowers をそのまま使う（ここで決まりを作り直さない）。
 * 読めなくても札が出ないだけで、ほかは止まらない。
 */
function showBrandFollowers(base) {
    const el = document.getElementById('app-brand-followers');
    if (!el) return;
    const draw = () => {
        try {
            const user = window.Clerk && window.Clerk.user;
            const api = window.KimitoPassport;
            const f = user && api && api.readFollowers ? api.readFollowers(user.publicMetadata) : null;
            if (!f) { el.hidden = true; el.textContent = ''; return; }
            const num = document.createElement('strong');
            // 1万以上は「1.2万」（12-27 りんく決定・全アプリ共通）。決まりは本家同期の kimito-passport.js が持つ。
            num.textContent = api.formatFollowersCount ? api.formatFollowersCount(f.count) : Number(f.count).toLocaleString('ja-JP');
            el.textContent = '';
            el.appendChild(num);
            el.appendChild(document.createTextNode('フォロワー'));
            el.hidden = false;
        } catch (e) { el.hidden = true; }
    };
    if (window.KimitoPassport) { draw(); return; }
    let tag = document.querySelector('script[src*="kimito-passport.js"]');
    if (!tag) {
        tag = document.createElement('script');
        tag.src = `${base}js/kimito-passport.js`;
        tag.async = true;
        document.head.appendChild(tag);
    }
    tag.addEventListener('load', draw);
}

function injectAppShell(activeTab = 'today', depth = 0) {
    const base = getBasePath(depth);

    // チェックイン処理（1日1回）
    const ci = App.checkIn();
    if (ci.newDay) {
        setTimeout(() => {
            App.showToast(`おかえり！ +${EP_REWARDS.daily_login}EP`, '🌱', 2400);
        }, 500);
    }

    const lv = App.getLevel();
    const recentDays = App.getRecentDays(14).length;
    const stageIcon = STAGE_ICONS[lv.stage];

    // ブランドヘッダー（最上部）
    // ★右側に Clerk 公式の UserButton をマウントする（すれ違ひ通信・kimito.link と同じ）。
    //   アバターを押すと「アカウントの管理 / サインアウト / アカウントの追加」が Clerk 純正で出る。
    //   自前のメニューやログアウト導線は作らない（車輪の再発明をしない）。
    // ★UserButton の左に、本家マイページ（https://kimito.link/dashboard/）への導線を置く。
    //   描くのは js/kimito-dashboard-link.js（kit templates/web/auth-mode/ のバイト一致コピー）。
    //   ログイン中だけ <a> を描き、未ログインは空のまま。member-only は <head> の
    //   data-auth 確定スニペット＋ style.css の規約でペイント前から隠れる。
    // ★アプリの中（yeIsAppShell）では置かない（2026-12-23）。kimito.link は allowNavigation に
    //   あるのでアプリの中で本家が開き、iPhone には戻るボタンが無く帰れなかった。
    //   アカウントの管理は右の UserButton とマイページの「アカウントの管理」がアプリ内で開く。
    const brandEl = document.createElement('header');
    brandEl.className = 'app-brand';
    brandEl.innerHTML = `
        <a href="${base}" class="app-brand__combo">
            <img src="${base}images/kimito-link-logo/logo_kimito-link_RGB_color-160.webp" alt="Kimito-Link" class="app-brand__combo-logo" width="48" height="36">
            <span class="app-brand__combo-no">の</span>
            <span class="app-brand__combo-name">ゆっくりエクソソーム</span>
        </a>
        <button type="button" class="guest-only app-brand__login" id="app-brand-login">ログイン</button>
        ${yeIsAppShell() ? '' : `<span class="member-only app-brand__dashboard-link" data-kimito-dashboard-link
              data-kimito-dashboard-label="マイページ"
              data-kimito-dashboard-class="app-brand__dashboard-link-anchor"></span>`}
        <!-- X のフォロワー数。本家が共通アカウントに残した値を読むだけ（X は読まない）。姉妹サービスの帯と同じ小さい丸い札。
             スマホの幅では帯に入りきらないので出さない（css/app.css。マイページの「あなたのページ」には出る）。 -->
        <span class="member-only app-brand__followers" id="app-brand-followers" hidden></span>
        <div class="app-brand__account" id="app-brand-account"></div>
    `;
    document.body.insertBefore(brandEl, document.body.firstChild);

    // 本家マイページ導線の部品を読み込む（window.Clerk を自分で待って attach する）。
    // ★全9ページの <script> に1行ずつ足す代わりに、共通ヘッダーを描くここで1回だけ読む
    //   （ページ階層は base で吸収。読み込めなくても導線が出ないだけで本線は止まらない）。
    if (!document.querySelector('script[data-kimito-dashboard-link-script]')) {
        const dashLinkScript = document.createElement('script');
        dashLinkScript.src = `${base}js/kimito-dashboard-link.js`;
        dashLinkScript.async = true;
        dashLinkScript.setAttribute('data-kimito-dashboard-link-script', '');
        document.head.appendChild(dashLinkScript);
    }

    // 未ログインのときはヘッダー右にログインを出す。ログイン中は Clerk の UserButton。
    const loginBtn = document.getElementById('app-brand-login');
    if (loginBtn && typeof YEAuth !== 'undefined' && YEAuth.openSignIn) {
        loginBtn.addEventListener('click', () => {
            YEAuth.openSignIn().catch(() => {
                App.showToast('ログインを開けませんでした。時間をおいて試してください', '⚠️', 3000);
            });
        });
    }

    // Clerk 公式 UserButton をマウント（ログイン中のアカウント＋メニュー）
    if (typeof YEAuth !== 'undefined' && YEAuth.mountUserButton) {
        const mount = document.getElementById('app-brand-account');
        YEAuth.mountUserButton(mount).then((ok) => {
            if (ok && mount) mount.classList.add('app-brand__account--mounted');
            if (ok) showBrandFollowers(base);
        }).catch(() => {});
    }

    // ステータスバー
    const statusEl = document.createElement('div');
    statusEl.className = 'app-status';
    statusEl.innerHTML = `
        <div class="app-status__level">
            <div class="app-status__level-badge">${lv.lv}</div>
            <div class="app-status__level-info">
                <div class="app-status__level-label">${stageIcon} ${lv.name}</div>
                <div class="app-status__level-name">${lv.next ? `次まで ${lv.next.ep - lv.ep}EP` : 'MAX'}</div>
            </div>
        </div>
        <div class="app-status__ep-bar">
            <div class="app-status__ep-fill" style="width: ${lv.percent}%"></div>
        </div>
        ${recentDays > 0 ? `<div class="app-status__streak" title="直近14日のうち開いた日数">🗓 ${recentDays}<small>/14日</small></div>` : ''}
    `;
    document.body.insertBefore(statusEl, document.body.firstChild);

    // ボトムタブ
    const tabsEl = document.createElement('nav');
    tabsEl.className = 'app-tabs';

    // 名前は日本語の短いことば。アイコンは線画（絵文字は使わない）。決めたことは _docs/MEETING-tabbar-2026-12-09.md
    const tabs = [
        { key: 'today',  icon: TAB_ICONS.home,   label: 'ホーム',   href: `${base}` },
        { key: 'care',   icon: TAB_ICONS.care,   label: 'ケア',     href: `${base}selfcare/` },
        { key: 'boost',  icon: TAB_ICONS.memo,   label: 'メモ',     href: `${base}boost/` },
        { key: 'garden', icon: TAB_ICONS.grow,   label: 'そだてる', href: `${base}garden/` },
        { key: 'me',     icon: TAB_ICONS.me,     label: 'わたし',   href: `${base}me/` }
    ];

    const quests = App.getTodayQuests();
    const undoneCount = (!quests.care.done ? 1 : 0) + (!quests.quiz.done ? 1 : 0) + (!quests.advice.done ? 1 : 0);
    // バッジ: ログインした人が、ホーム以外にいて、きょうの3つにまだがあるときだけ。今いるタブには付けない
    const showBadge = undoneCount > 0 && activeTab !== 'today' && !yeIsGuest();

    tabsEl.setAttribute('aria-label', 'おもな画面');
    tabsEl.innerHTML = tabs.map(t => {
        const isActive = t.key === activeTab;
        const badge = t.key === 'today' && showBadge
            ? `<span class="app-tab__badge" aria-hidden="true">${undoneCount}</span>` : '';
        const badgeLabel = t.key === 'today' && showBadge
            ? ` aria-label="ホーム。きょうの3つのうち、まだ ${undoneCount} こ"` : '';
        return `
            <a href="${t.href}" class="app-tab ${isActive ? 'app-tab--active' : ''}"${isActive ? ' aria-current="page"' : ''}${badgeLabel}>
                ${badge}
                <span class="app-tab__icon" aria-hidden="true">${t.icon}</span>
                <span class="app-tab__label">${t.label}</span>
            </a>
        `;
    }).join('');

    document.body.appendChild(tabsEl);
    // ★アプリ画面の HTML は最初から <body class="app-mode"> にしてある（上の余白を先に取り、
    //   ヘッダーが後から入っても本文がガクッと下がらないように＝CLS対策 2026-12-08）。ここは念のため。
    document.body.classList.add('app-mode');
}

/** アプリ画面ラッパー作成 */
function appScreen(html) {
    return `<div class="app-screen">${html}</div>`;
}
