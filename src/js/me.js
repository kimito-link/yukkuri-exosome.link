/**
 * Me 画面 - プロフィール・設定
 */

(function() {
    const lv = App.getLevel();
    const streak = App.getStreak();
    const totalDays = YEStorage.get('app_total_days', 0);
    const ep = lv.ep;
    const adviceCount = YEStorage.get('advice_count', 0);
    const quizBest = YEStorage.get('quiz_best', 0);
    const notifEnabled = YEStorage.get('notif_enabled', false);
    const notifTime = YEStorage.get('notif_time', '09:00');

    const titleByLevel = (() => {
        if (lv.lv >= 26) return '銀河マスター';
        if (lv.lv >= 20) return 'エクソソーム達人';
        if (lv.lv >= 15) return 'セルフケアの達人';
        if (lv.lv >= 10) return 'エクソソーム上級者';
        if (lv.lv >= 5)  return 'エクソソーム中級者';
        return 'エクソソーム入門者';
    })();

    // アプリの中では kimito.link へのリンクが Safari に出るので、アカウントの管理は Clerk の画面をアプリ内で開く。
    const inAppShell = typeof yeIsAppShell === 'function' && yeIsAppShell();

    const html = `
        <div class="app-screen">
            <header class="today-greeting">
                <div class="today-greeting__date">マイページ</div>
                <div class="today-greeting__hello" style="font-size: 1.2rem;">Me 👤</div>
            </header>

            <!-- プロフィール -->
            <!-- 自分の札。ログイン中で X 連携があれば、アイコン・名前・@ID・フォロワー数を出し、押すと自分の kimito.link のページが開く
                 （りんく 2026-12-23 20:07 JST「人の表示」。組み方は js/person-link.js だけ）。 -->
            <div class="me-profile">
                <div class="me-profile__person" id="me-person">
                    <div class="me-profile__avatar" id="me-profile-avatar">🧬</div>
                    <div class="me-profile__name" id="me-profile-name">あなた</div>
                </div>
                <div class="me-profile__title">${titleByLevel}</div>
            </div>

            <!-- アカウント（未ログインでもここにログインがある） -->
            <h2 class="app-section-title">
                <span class="app-section-title__emoji">🔗</span>
                アカウント
            </h2>
            <div class="me-list">
                <div class="me-list__item" id="account-row">
                    <div class="me-list__icon">👤</div>
                    <div class="me-list__label" id="account-label">ログインしていません</div>
                    <div class="me-list__arrow" id="account-arrow">ログイン</div>
                </div>
                ${inAppShell ? `
                <button type="button" class="me-list__item me-list__item--button member-only" id="account-manage">
                    <div class="me-list__icon">⚙️</div>
                    <div class="me-list__label">アカウントの管理</div>
                    <div class="me-list__arrow">›</div>
                </button>` : `
                <a href="https://kimito.link/dashboard/" target="_blank" rel="noopener" class="me-list__item member-only">
                    <div class="me-list__icon">⚙️</div>
                    <div class="me-list__label">kimito.link マイページでアカウント管理</div>
                    <div class="me-list__arrow">↗</div>
                </a>`}
            </div>
            <p style="font-size:.72rem; color:var(--color-text-muted); margin:6px 2px 16px; line-height:1.6;">
                はじめの3日間はログインなしで、この端末の中に記録できます。続けるときは kimito.link の共通アカウントでログインすると、記録をそのまま引き継げます。同じIDで、すれ違ひ通信など kimito.link のアプリにも入れます。
            </p>

            <!-- 本家の「あなたのページ」（X のプロフィールに貼るリンクとフォロワー数）。
                 本家 shared/kimito-hub/kimito-passport.js の写しが、ログイン中だけ描く。アプリの中では外へのリンクを作らない（部品が判定）。 -->
            <div class="member-only" data-kimito-passport data-kimito-self="exosome" data-kimito-part="page"></div>

            <!-- ケア棚 -->
            <div class="me-list member-only">
                <a href="../shelf/" class="me-list__item">
                    <div class="me-list__icon">🧺</div>
                    <div class="me-list__label">わたしのケア棚</div>
                    <div class="me-list__arrow">›</div>
                </a>
            </div>
            <div class="me-list">
                <a href="../people/" class="me-list__item">
                    <div class="me-list__icon" aria-hidden="true"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" focusable="false"><circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/></svg></div>
                    <div class="me-list__label">シリーズの仲間をさがす</div>
                    <div class="me-list__arrow">›</div>
                </a>
            </div>

            <!-- 統計 -->
            <h2 class="app-section-title">
                <span class="app-section-title__emoji">📊</span>
                これまでの記録
            </h2>
            <div class="stats-grid" style="grid-template-columns: repeat(2, 1fr);">
                <div class="stat-card">
                    <div class="stat-card__emoji">🔥</div>
                    <div class="stat-card__value">${streak}</div>
                    <div class="stat-card__label">連続日数</div>
                </div>
                <div class="stat-card">
                    <div class="stat-card__emoji">📅</div>
                    <div class="stat-card__value">${totalDays}</div>
                    <div class="stat-card__label">累計日数</div>
                </div>
                <div class="stat-card">
                    <div class="stat-card__emoji">⭐</div>
                    <div class="stat-card__value">Lv.${lv.lv}</div>
                    <div class="stat-card__label">${lv.name}</div>
                </div>
                <div class="stat-card">
                    <div class="stat-card__emoji">✨</div>
                    <div class="stat-card__value">${ep}</div>
                    <div class="stat-card__label">総獲得EP</div>
                </div>
                <div class="stat-card">
                    <div class="stat-card__emoji">🧠</div>
                    <div class="stat-card__value">${quizBest}</div>
                    <div class="stat-card__label">クイズ最高</div>
                </div>
                <div class="stat-card">
                    <div class="stat-card__emoji">💬</div>
                    <div class="stat-card__value">${adviceCount}</div>
                    <div class="stat-card__label">アドバイス</div>
                </div>
            </div>

            <!-- 設定 -->
            <h2 class="app-section-title">
                <span class="app-section-title__emoji">⚙️</span>
                設定
            </h2>
            <div class="me-list">
                <div class="me-list__item" id="notif-toggle-row">
                    <div class="me-list__icon">🔔</div>
                    <div class="me-list__label">お知らせ</div>
                    <div class="toggle ${notifEnabled ? 'toggle--on' : ''}" id="notif-toggle" role="switch" tabindex="0" aria-checked="${notifEnabled ? 'true' : 'false'}" aria-label="お知らせ">
                        <div class="toggle__knob"></div>
                    </div>
                </div>
                <div class="me-list__item" id="notif-time-row" style="${notifEnabled ? '' : 'display:none;'}">
                    <div class="me-list__icon">⏰</div>
                    <div class="me-list__label">お知らせの時刻</div>
                    <input type="time" id="notif-time-input" value="${notifTime}" aria-label="お知らせの時刻" style="border:none; background: transparent; font-family: inherit; font-size: 0.95rem; text-align: right;">
                </div>
            </div>
            <p id="notif-guide" role="status" aria-live="polite" hidden style="margin:-8px 4px 16px;color:var(--color-text-muted);font-size:0.85rem;line-height:1.6;"></p>

            <!-- 詳しく知る -->
            <h2 class="app-section-title">
                <span class="app-section-title__emoji">📚</span>
                もっと詳しく
            </h2>
            <div class="me-list">
                <a href="../glossary/" class="me-list__item">
                    <div class="me-list__icon">📖</div>
                    <div class="me-list__label">用語集</div>
                    <div class="me-list__arrow">→</div>
                </a>
                <a href="../basics/what-is-exosome/" class="me-list__item">
                    <div class="me-list__icon">🧬</div>
                    <div class="me-list__label">エクソソームって何？</div>
                    <div class="me-list__arrow">→</div>
                </a>
                <a href="../basics/vs-stem-cell/" class="me-list__item">
                    <div class="me-list__icon">🔬</div>
                    <div class="me-list__label">幹細胞との違い</div>
                    <div class="me-list__arrow">→</div>
                </a>
                <a href="../basics/vs-supernatant/" class="me-list__item">
                    <div class="me-list__icon">💧</div>
                    <div class="me-list__label">培養上清液とは</div>
                    <div class="me-list__arrow">→</div>
                </a>
                <a href="../treatment/types/" class="me-list__item">
                    <div class="me-list__icon">💉</div>
                    <div class="me-list__label">施術の種類</div>
                    <div class="me-list__arrow">→</div>
                </a>
                <a href="../treatment/choose/" class="me-list__item">
                    <div class="me-list__icon">✅</div>
                    <div class="me-list__label">施術を選ぶ5つのポイント</div>
                    <div class="me-list__arrow">→</div>
                </a>
                <a href="../characters/" class="me-list__item">
                    <div class="me-list__icon">🎭</div>
                    <div class="me-list__label">3人組について</div>
                    <div class="me-list__arrow">→</div>
                </a>
            </div>

            <!-- その他 -->
            <h2 class="app-section-title">
                <span class="app-section-title__emoji">ℹ️</span>
                サイト情報
            </h2>
            <div class="me-list">
                <div class="me-list__item" id="replay-onboarding">
                    <div class="me-list__icon">✨</div>
                    <div class="me-list__label">アプリ紹介をもう一度見る</div>
                    <div class="me-list__arrow">→</div>
                </div>
                <a href="../about/" class="me-list__item">
                    <div class="me-list__icon">📝</div>
                    <div class="me-list__label">サイトについて</div>
                    <div class="me-list__arrow">→</div>
                </a>
                <a href="https://kimito-link.com/" target="_blank" rel="noopener" class="me-list__item">
                    <div class="me-list__icon">🔗</div>
                    <div class="me-list__label">Kimito-Link プロジェクト</div>
                    <div class="me-list__arrow">↗</div>
                </a>
            </div>

            <!-- データリセット -->
            <div class="me-danger" id="reset-data">
                ⚠️ アプリのデータをリセットする
            </div>

            <!-- 運営表記＋法務リンク（共通部品。common.js の mountLegalFooter） -->
            <!-- 姉妹アプリへの入口（全アプリ共通の部品 js/kimito-sibling-apps.js）。ログインしていなくても出す。アプリの中では、その OS のストアのページを開く。 -->
            <div data-kimito-sibling-apps data-kimito-self="exosome" style="margin-top: 24px;"></div>

            <div id="kimito-legal-footer" style="margin-top: 24px;"></div>

            <div style="text-align:center; padding: 24px 0 8px; color: var(--color-text-muted); font-size: 0.75rem;">
                exosome.kimito.link<br>
                <span id="me-app-version"></span>
            </div>
        </div>
    `;

    document.getElementById('me-screen').innerHTML = html;
    showAppVersion();
    mountLegalFooter(1);
    if (window.KimitoSiblingApps) window.KimitoSiblingApps.render();

    // アカウント（未ログインでも「ログイン」と分かる。ログイン中は名前とログアウト）
    if (typeof YEAuth !== 'undefined') {
        const accountLabel = document.getElementById('account-label');
        const accountArrow = document.getElementById('account-arrow');
        const accountRow = document.getElementById('account-row');
        const profileName = document.getElementById('me-profile-name');
        const member = document.documentElement.getAttribute('data-auth') === 'member';
        function showGuest() {
            accountLabel.textContent = 'ログインしていません';
            accountArrow.textContent = 'ログイン';
            accountRow.dataset.signedIn = '0';
        }
        function showMember(user) {
            const name = (user && user.name) ? user.name : 'kimito.link';
            accountLabel.textContent = name + ' でログイン中';
            accountArrow.textContent = 'ログアウト';
            accountRow.dataset.signedIn = '1';
            if (profileName && user && user.name) profileName.textContent = user.name;
            renderMePerson(user);
        }
        if (!member) showGuest();
        else {
            accountLabel.textContent = 'ログイン状態を確認しています';
            accountArrow.textContent = '';
            YEAuth.getUser().then((user) => {
                if (!accountLabel.isConnected) return;
                if (user) showMember(user);
                else showGuest();
            }).catch(() => showGuest());
        }
        const accountManage = document.getElementById('account-manage');
        if (accountManage) {
            accountManage.addEventListener('click', () => {
                YEAuth.openUserProfile().then((opened) => {
                    if (!opened) App.showToast('ログイン状態を確認できませんでした。もう一度お試しください', '⚠️');
                }).catch(() => App.showToast('通信できませんでした。電波のよい所でもう一度お試しください', '⚠️'));
            });
        }
        accountRow.addEventListener('click', () => {
            if (accountRow.dataset.signedIn === '1') {
                if (confirm('ログアウトしますか？\n記録は端末に残ります。')) {
                    YEAuth.signOut().then(() => {
                        App.showToast('ログアウトしました', '👋');
                        setTimeout(() => location.reload(), 600);
                    });
                }
            } else {
                YEAuth.openSignIn().catch(() => {
                    App.showToast('ログインを開けませんでした。時間をおいて試してください', '⚠️', 3000);
                });
            }
        });
    }

    // お知らせのスイッチ（決まり6）。今の許可を読み、まだならその場で確認、前に断られていたら確認を出さず手順を出す。
    // 本体の設定を直接開く部品は入れない（ストアの審査が要るため）。手順の一文は notice-core.mjs の settingsGuide（Web とアプリで違う）。
    // ★notice-core.mjs は画面を描いたときに読み始める。押してから読むと、その待ちで「押した」扱いが切れて
    //   Safari などが許可の確認を出さないことがある（別AIレビュー neon・codex 12-29）。
    const noticeCoreUrl = (document.currentScript && document.currentScript.src)
        ? document.currentScript.src.replace(/me\.js(\?.*)?$/, 'notice-core.mjs')
        : '../js/notice-core.mjs';
    const noticeCoreReady = import(noticeCoreUrl).catch(() => null);
    // ★値が変わらないときは書かない。ゲストの関所（common.js YEStorage.set）は書くたびに3日間を始めたり
    //   ログインを開いたりするため、オンにできなかっただけ（もとから false）で関所を動かさない。
    function setNotifEnabled(v) {
        if (YEStorage.get('notif_enabled', false) === v) return true;
        return YEStorage.set('notif_enabled', v) !== false;
    }
    function showNoticeGuide(text) {
        const guide = document.getElementById('notif-guide');
        if (!guide) return;
        guide.textContent = text || '';
        guide.hidden = !text;
    }
    function setToggleOff() {
        const toggle = document.getElementById('notif-toggle');
        if (toggle) {
            toggle.classList.remove('toggle--on');
            toggle.setAttribute('aria-checked', 'false');
        }
    }
    let notifBusy = false;
    async function onNotifToggle() {
        if (notifBusy) return;
        notifBusy = true;
        const turnedOn = !YEStorage.get('notif_enabled', false);
        try {
            if (!turnedOn) {
                if (!setNotifEnabled(false)) return;
                clearScheduledNotification();
                App.showToast('お知らせをオフにしました', '🔕');
                location.reload();
                return;
            }
            if (!('Notification' in window)) {
                App.showToast('お使いの環境ではお知らせ非対応です', '⚠️', 3000);
                return;
            }
            const core = await noticeCoreReady;
            if (!core) {
                App.showToast('お知らせの設定を開けませんでした。時間をおいて試してください', '⚠️', 3000);
                return;
            }
            const r = await core.onNoticeSwitch({
                turnedOn: true,
                platform: inAppShell ? 'native' : 'web',
                openSettings: null,
                check: async () => ({ status: Notification.permission }),
                request: async () => ({ status: await Notification.requestPermission() }),
            });
            if (r.action === 'error') {
                setToggleOff();
                App.showToast('お知らせの設定を開けませんでした。時間をおいて試してください', '⚠️', 3000);
                return;
            }
            if (!r.value) {
                setToggleOff();
                showNoticeGuide(r.guide);
                return;
            }
            if (!setNotifEnabled(true)) return; // ゲストの3日間が終わっていればログインが開く。描き直さない
            showNoticeGuide('');
            App.showToast('お知らせをオンにしました', '🔔');
            scheduleNotification();
            location.reload();
        } finally {
            notifBusy = false;
        }
    }
    const notifToggle = document.getElementById('notif-toggle');
    notifToggle.addEventListener('click', onNotifToggle);
    notifToggle.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onNotifToggle();
        }
    });

    // 時刻変更
    const timeInput = document.getElementById('notif-time-input');
    if (timeInput) {
        timeInput.addEventListener('change', (e) => {
            YEStorage.set('notif_time', e.target.value);
            App.showToast(`お知らせの時刻を ${e.target.value} に変更`, '⏰');
            scheduleNotification();
        });
    }

    // オンボーディング再生
    const replayBtn = document.getElementById('replay-onboarding');
    if (replayBtn) {
        replayBtn.addEventListener('click', () => {
            if (typeof resetOnboarding === 'function') resetOnboarding();
            if (typeof showOnboarding === 'function') showOnboarding(1);
        });
    }

    // リセット
    document.getElementById('reset-data').addEventListener('click', () => {
        if (confirm('本当にすべてのデータをリセットしますか？\nレベル・ストリーク・履歴がすべて消えます。')) {
            // ye_ プレフィックスのものだけ削除
            const keys = Object.keys(localStorage).filter(k => k.startsWith('ye_'));
            keys.forEach(k => localStorage.removeItem(k));
            App.showToast('データをリセットしました', '🔄');
            setTimeout(() => location.href = '../', 800);
        }
    });
})();

/** ブラウザ通知のスケジュール */
function scheduleNotification() {
    if (!('Notification' in window) || Notification.permission !== 'granted') return;
    const time = YEStorage.get('notif_time', '09:00');
    const [hh, mm] = time.split(':').map(Number);
    const now = new Date();
    const target = new Date();
    target.setHours(hh, mm, 0, 0);
    if (target <= now) target.setDate(target.getDate() + 1);
    const delay = target - now;
    if (delay < 0 || delay > 24 * 60 * 60 * 1000) return;

    // タブが開いている間だけ動く簡易スケジューラ
    if (window._notifTimer) clearTimeout(window._notifTimer);
    window._notifTimer = setTimeout(() => {
        new Notification('ゆっくりエクソソーム', {
            body: '今日のチェックインしようよ！',
            icon: '../images/characters/link/link-yukkuri-smile-mouth-open.png'
        });
        scheduleNotification(); // 次回も
    }, delay);
}

function clearScheduledNotification() {
    if (window._notifTimer) {
        clearTimeout(window._notifTimer);
        window._notifTimer = null;
    }
}

// ページ読み込み時、通知がONなら次回スケジュール
if (YEStorage.get('notif_enabled', false)) {
    scheduleNotification();
}

/**
 * マイページの自分の札（アイコン・名前・@ID・フォロワー数）。
 * ★りんく 2026-12-23 20:07 JST の改定（kimito.link シリーズ共通「人の表示」）: 押すと自分の kimito.link のページを開く。
 *   X へはそのページから（いきなり X へ飛ばさない）。ページが無いと分かったら、本人にだけ「kimito.link でページを作る」。
 *   フォロワー数が無いときは「フォロワー未取得」。組み方は js/person-link.js だけ。
 * ★ページがあるかはまだ分からないうちは押せない札で出し（ここが自分のプロフィール画面なので）、答えが来たら描き直す。
 * ★「ページを作る」はアプリの中では出さない（行き先のマイページに料金の案内があるため。Voice と同じ扱い）。
 * ★X 連携が無い人は今までどおり（🧬 と名前だけ）。innerHTML は使わず要素を組む。
 */
function renderMePerson(user) {
    const PL = window.YEPersonLink;
    if (!PL || !user || !PL.normalizeXUsername(user.xUsername)) return;
    const base = {
        iconUrl: user.imageUrl,
        name: user.name,
        username: user.xUsername,
        followers: user.followers,
        bio: user.bio
    };
    // ★答えが来るまでは本人扱いにしない（「ページを作る」が出てから消えるのを避ける）。聞けなければそのまま。
    drawMePerson(PL.personCard(base), PL);
    PL.fetchKimitoPages([user.xUsername]).then((pages) => {
        const has = pages.get(String(user.xUsername).toLowerCase());
        if (typeof has === 'boolean') drawMePerson(PL.personCard({ ...base, hasKimitoPage: has, isSelf: true }), PL);
    });
}

function drawMePerson(card, PL) {
    const box = document.getElementById('me-person');
    if (!box) return;
    const el = document.createElement(card.clickable ? 'a' : 'div');
    el.className = 'me-profile__person' + (card.clickable ? ' me-profile__person--link' : '');
    el.id = 'me-person';
    if (card.clickable) {
        el.href = card.href;
        el.target = '_blank';
        el.rel = 'noopener';
        if (card.ariaLabel) el.setAttribute('aria-label', card.ariaLabel);
    }

    const avatar = document.createElement('div');
    avatar.className = 'me-profile__avatar';
    if (card.iconUrl) {
        const img = document.createElement('img');
        img.src = card.iconUrl;
        img.alt = '';
        img.width = 100;
        img.height = 100;
        img.className = 'me-profile__img';
        img.addEventListener('error', () => { img.remove(); avatar.textContent = '🧬'; });
        avatar.appendChild(img);
    } else {
        avatar.textContent = '🧬';
    }
    el.appendChild(avatar);

    const name = document.createElement('div');
    name.className = 'me-profile__name';
    name.id = 'me-profile-name';
    name.textContent = card.name || 'あなた';
    el.appendChild(name);

    const meta = document.createElement('div');
    meta.className = 'me-profile__meta';
    const handle = document.createElement('span');
    handle.textContent = card.handleLabel;
    meta.appendChild(handle);
    const followers = document.createElement('span');
    followers.className = 'me-profile__followers';
    followers.setAttribute('data-me-followers', '');
    followers.textContent = card.followersLabel;
    meta.appendChild(followers);
    el.appendChild(meta);
    if (card.bio) {
        const bio = document.createElement('p');
        bio.className = 'me-profile__bio';
        bio.textContent = card.bio;
        el.appendChild(bio);
    }

    if (card.createPage && PL.detectShell() === 'web') {
        // ページが無い本人にだけ、作るメリットと「kimito.link でページを作る」（押したら作る画面へ行くだけ）。
        const pitch = document.createElement('div');
        pitch.className = 'me-profile__pitch';
        const head = document.createElement('p');
        head.className = 'me-profile__pitch-head';
        head.textContent = PL.KIMITO_PAGE_PITCH.heading;
        pitch.appendChild(head);
        const list = document.createElement('ul');
        list.className = 'me-profile__pitch-list';
        PL.KIMITO_PAGE_PITCH.points.forEach((t) => {
            const li = document.createElement('li');
            li.textContent = t;
            list.appendChild(li);
        });
        pitch.appendChild(list);
        const create = document.createElement('a');
        create.className = 'me-profile__create';
        create.href = PL.KIMITO_CREATE_PAGE_HREF;
        create.target = '_blank';
        create.rel = 'noopener';
        create.textContent = PL.KIMITO_CREATE_PAGE_LABEL;
        pitch.appendChild(create);
        const wrap = document.createElement('div');
        wrap.id = 'me-person';
        wrap.className = 'me-profile__person';
        wrap.appendChild(el);
        el.removeAttribute('id');
        wrap.appendChild(pitch);
        box.replaceWith(wrap);
        return;
    }
    box.replaceWith(el);
}

/**
 * マイページのいちばん下に、いま使っている版を出す（2026-12-29 りんく「バージョンとかだせないの？」）。
 * ★前は 5月の版番号を手で書いたままで、実際の版と合っていなかった。
 * アプリの中は殻が教える版（iOS は WKUserScript、Android の TWA は起動 URL の ye_shell_ver → sessionStorage）。
 * 版を教えない古い殻（iOS 0.2.0・Android 0.2.1 まで）は番号が分からないので「0.2.0 以前」のように出す。
 */
function appVersionLabel(platform, version) {
    const os = platform === 'ios' ? 'iPhone' : platform === 'android' ? 'Android' : '';
    if (!os) return 'Web 版';
    if (version) return `アプリの版 ${version}（${os}）`;
    return `アプリの版 ${platform === 'ios' ? '0.2.0' : '0.2.1'} 以前（${os}）`;
}

function showAppVersion() {
    const el = document.getElementById('me-app-version');
    if (!el) return;
    let platform = '';
    let version = '';
    try {
        platform = sessionStorage.getItem('ye_shell') || '';
        version = sessionStorage.getItem('ye_shell_ver') || '';
    } catch (e) { /* 分からなければ下で判断 */ }
    if (!platform && typeof yeIsAppShell === 'function' && yeIsAppShell()) {
        try {
            const c = window.Capacitor;
            if (c && c.getPlatform && c.getPlatform() === 'ios') platform = 'ios';
        } catch (e) { /* 分からないまま */ }
        if (!platform) platform = 'android';
    }
    // iOS 0.2.2 は殻が版を教えられない（SceneDelegate が差し替えた画面を使わない、2026-12-29）。
    // app-update.js と同じく、0.2.2 で入ったログイン用シートの部品があれば 0.2.2 とみなす。
    if (platform === 'ios' && !version) {
        try {
            const c = window.Capacitor;
            if (c && typeof c.isPluginAvailable === 'function' && c.isPluginAvailable('SignInWithApple')) version = '0.2.2';
        } catch (e) { /* 分からないまま */ }
    }
    el.textContent = appVersionLabel(platform, /^\d+(\.\d+)*$/.test(version) ? version : '');
}
