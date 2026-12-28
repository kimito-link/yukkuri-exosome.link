/**
 * わたしのケア棚（続けていること・気になることを並べる棚）
 *
 * ★2026-12-08 andshelf の「棚」の考え方を取り入れた。デザイン・文言は借りない。仕組みだけ:
 *   - 「続けてる」と「気になる」を分ける。「気になる」は自分だけの段
 *   - 「いちばん」は1つだけ（いつでも変えられる）
 *   - 一覧に無いものは自分で書いて置ける（見つからなくても進める）
 *
 * ★保存は端末の中だけ（キー care_shelf_v1）。sync.js の SYNC_PREFIXES に足さないこと。
 *   自分で書いた名前にはサプリや施術の名前が入りうる＝健康の情報。外へ出さない。
 * ★「kimito.link のランキングで見せる」（キー shelf_share_v1、初期 OFF）を本人が選んだときだけ、
 *   shelfPublicHabits が返す分（決まった6つの習慣の「続けてる」だけ）を YESync.pushShelf で送る。
 *   自分で書いたもの・「気になる」は送らない。OFF にすると空を送って kimito.link 側で消す。
 *   受け口: kimitolink-linktree app/api/app/exosome-sync/route.ts（lib/longevity/shelf.ts）。
 *
 * ★ほめるのは「続けていること」そのもので、体の変化には触れない（knowledge-pack/guardrails.md）。
 */

const SHELF_KEY = 'care_shelf_v1';
const SHELF_SHARE_KEY = 'shelf_share_v1';
const SHELF_LABEL_MAX = 20;
const SHELF_MAX_ITEMS = 30;

/** 置ける決まった習慣（id は selfcare.js の SELFCARE_ITEMS と同じ） */
const SHELF_PRESETS = [
    { id: 'sleep',     icon: '😴', label: '7時間くらい眠る' },
    { id: 'water',     icon: '💧', label: '水をこまめに飲む' },
    { id: 'food',      icon: '🥗', label: '色のあるごはん' },
    { id: 'exercise',  icon: '🏃', label: '歩く・体を動かす' },
    { id: 'skincare',  icon: '✨', label: 'ていねいなスキンケア' },
    { id: 'hair_care', icon: '💇', label: '頭皮・髪のケア' }
];

/* ------------------------------------------------------------------
 * 純粋な関数（DOM・localStorage に触らない。test/shelf.test.mjs が直接呼ぶ）
 * 棚 = { items: [{ id, label, icon, status: 'doing'|'curious', since: 'YYYY-MM' }], best: id|null }
 * ------------------------------------------------------------------ */

function shelfEmpty() { return { items: [], best: null }; }

/** 壊れた値でも落ちないように整える */
function shelfNormalize(v) {
    if (!v || typeof v !== 'object' || !Array.isArray(v.items)) return shelfEmpty();
    const seen = new Set();
    const items = v.items.filter(it => it && typeof it.id === 'string' && !seen.has(it.id) && seen.add(it.id))
        .map(it => ({
            id: it.id,
            label: String(it.label || '').slice(0, SHELF_LABEL_MAX),
            icon: typeof it.icon === 'string' ? it.icon : '🧴',
            status: it.status === 'curious' ? 'curious' : 'doing',
            since: typeof it.since === 'string' ? it.since : ''
        }))
        .slice(0, SHELF_MAX_ITEMS);
    const best = items.some(it => it.id === v.best && it.status === 'doing') ? v.best : null;
    return { items, best };
}

function shelfMonth(date) {
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

/** 決まった習慣を置く。すでにあれば状態だけ変える（気になる→続けてる）。 */
function shelfAddPreset(shelf, id, status, date) {
    const p = SHELF_PRESETS.find(x => x.id === id);
    if (!p) return shelf;
    const s = shelfNormalize(shelf);
    const cur = s.items.find(it => it.id === id);
    if (cur) {
        if (status === 'doing' && cur.status === 'curious') { cur.status = 'doing'; cur.since = shelfMonth(date); }
        return s;
    }
    if (s.items.length >= SHELF_MAX_ITEMS) return s;
    s.items.push({ id: p.id, label: p.label, icon: p.icon, status, since: status === 'doing' ? shelfMonth(date) : '' });
    return s;
}

/** 自分で書いたものを置く。空・長すぎは切る。同じ名前は置かない。 */
function shelfAddCustom(shelf, label, status, date) {
    const s = shelfNormalize(shelf);
    const t = String(label || '').replace(/\s+/g, ' ').trim().slice(0, SHELF_LABEL_MAX);
    if (!t || s.items.length >= SHELF_MAX_ITEMS) return s;
    if (s.items.some(it => it.label === t)) return s;
    s.items.push({ id: 'c_' + date.getTime().toString(36), label: t, icon: '🧴', status, since: status === 'doing' ? shelfMonth(date) : '' });
    return s;
}

function shelfMakeDoing(shelf, id, date) {
    const s = shelfNormalize(shelf);
    const it = s.items.find(x => x.id === id);
    if (it && it.status === 'curious') { it.status = 'doing'; it.since = shelfMonth(date); }
    return s;
}

/** いちばんは1つだけ。同じものをもう一度押すと外す。「続けてる」だけが選べる。 */
function shelfToggleBest(shelf, id) {
    const s = shelfNormalize(shelf);
    const it = s.items.find(x => x.id === id);
    if (!it || it.status !== 'doing') return s;
    s.best = s.best === id ? null : id;
    return s;
}

function shelfRemove(shelf, id) {
    const s = shelfNormalize(shelf);
    s.items = s.items.filter(x => x.id !== id);
    if (s.best === id) s.best = null;
    return s;
}

/**
 * 外に見せてよいものだけ（将来の kimito.link 用。今はどこにも送っていない）。
 * 決まった6つの習慣のうち「続けてる」だけ。自分で書いたもの・「気になる」は出さない。
 */
function shelfPublicHabits(shelf) {
    const s = shelfNormalize(shelf);
    const ids = new Set(SHELF_PRESETS.map(p => p.id));
    const doing = s.items.filter(it => it.status === 'doing' && ids.has(it.id)).map(it => it.id);
    return { habits: doing, best: doing.includes(s.best) ? s.best : null };
}

/**
 * 「仲間に見せる」が送れなかったときの文言。
 * ★未ログインを電波のせいにしない（2026-12-22 実損: Wi-Fi なのに「電波のよいところで」と出た）。
 *   signed-out はログインへ案内する。それ以外の失敗も電波とは限らないので「少したってから」にする。
 */
function shelfShareFailMsg(reason, turnOn) {
    if (reason === 'signed-out') return '仲間に見せるには、ログインしてね。';
    return turnOn
        ? '送れませんでした。少したってから、もう一度押してください。'
        : '消せませんでした。少したってから、もう一度押してください（まだ見せたままです）。';
}

if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
        SHELF_KEY, SHELF_SHARE_KEY, SHELF_PRESETS, SHELF_LABEL_MAX, shelfEmpty, shelfNormalize, shelfAddPreset, shelfAddCustom,
        shelfMakeDoing, shelfToggleBest, shelfRemove, shelfPublicHabits, shelfShareFailMsg
    };
}

/* ------------------------------------------------------------------
 * 画面
 * ------------------------------------------------------------------ */
const ShelfScreen = {
    load() { return shelfNormalize(YEStorage.get(SHELF_KEY, null)); },
    save(s) { return YEStorage.set(SHELF_KEY, s); },

    esc(s) {
        return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    },

    sinceText(since) {
        const m = /^(\d{4})-(\d{2})$/.exec(since || '');
        return m ? `${Number(m[2])}月から` : '';
    },

    itemHtml(it, best) {
        const isBest = best === it.id;
        return `
            <li class="shelf-item ${isBest ? 'shelf-item--best' : ''}">
                <span class="shelf-item__icon" aria-hidden="true">${this.esc(it.icon)}</span>
                <span class="shelf-item__body">
                    <span class="shelf-item__label">${this.esc(it.label)}</span>
                    ${it.status === 'doing' && it.since ? `<span class="shelf-item__since">${this.sinceText(it.since)}</span>` : ''}
                </span>
                ${it.status === 'doing'
                    ? `<button type="button" class="shelf-item__best" data-best="${this.esc(it.id)}" aria-pressed="${isBest}" aria-label="いちばんにする">${isBest ? '⭐' : '☆'}</button>`
                    : `<button type="button" class="shelf-item__move" data-doing="${this.esc(it.id)}">続けてるへ</button>`}
                <button type="button" class="shelf-item__remove" data-remove="${this.esc(it.id)}" aria-label="${this.esc(it.label)}を棚から外す">×</button>
            </li>
        `;
    },

    render() {
        const root = document.getElementById('shelf-screen');
        if (!root) return;
        // ログインなしで記録できる3日間が残っているゲストは、棚をそのまま使える（端末の中だけ）。
        if (typeof yeRecordOpen === 'function' ? !yeRecordOpen() : (typeof yeIsGuest === 'function' && yeIsGuest())) {
            root.innerHTML = `
                <div class="shelf-guest">
                    <p>続けていること・気になることを並べる、あなただけの棚です。棚に置くにはログインしてね。</p>
                    <button type="button" class="btn btn--primary" id="shelf-login">ログインしてはじめる</button>
                    <p class="shelf-guest__sub"><a href="../check/">先に1分チェックで「次の1つ」を見つける ›</a></p>
                </div>
            `;
            document.getElementById('shelf-login').addEventListener('click', () => {
                if (typeof YEAuth !== 'undefined' && YEAuth.openSignIn) YEAuth.openSignIn().catch(() => {});
            });
            return;
        }
        const s = this.load();
        const doing = s.items.filter(it => it.status === 'doing');
        const curious = s.items.filter(it => it.status === 'curious');
        const onShelf = new Set(s.items.map(it => it.id));
        const left = SHELF_PRESETS.filter(p => !onShelf.has(p.id));
        const bestItem = s.items.find(it => it.id === s.best);
        root.innerHTML = `
            ${bestItem ? `
                <div class="shelf-best">
                    <div class="shelf-best__char">${characterPicture(getImagePath('tanunee', 'smile', 1), { alt: '', width: 56 })}</div>
                    <p class="shelf-best__text"><strong>${this.esc(bestItem.label)}</strong>がいちばんなのね。続けてるの、ちゃんとしてるじゃない。</p>
                </div>` : ''}

            <h2 class="app-section-title"><span class="app-section-title__emoji">🧺</span>続けてる <small class="shelf-count">${doing.length}</small></h2>
            ${doing.length
                ? `<ul class="shelf-list">${doing.map(it => this.itemHtml(it, s.best)).join('')}</ul>
                   <p class="shelf-hint">☆を押すと「いちばん」になります（1つだけ）</p>`
                : '<p class="shelf-empty">まだ空っぽ。下から置いてみてね。</p>'}

            <h2 class="app-section-title"><span class="app-section-title__emoji">🔒</span>気になる <small class="shelf-count">${curious.length}</small></h2>
            <p class="shelf-hint">この段は自分だけのメモです。</p>
            ${curious.length ? `<ul class="shelf-list">${curious.map(it => this.itemHtml(it, s.best)).join('')}</ul>` : ''}

            <h2 class="app-section-title"><span class="app-section-title__emoji">➕</span>棚に置く</h2>
            <div class="shelf-add">
                <div class="shelf-add__mode" role="radiogroup" aria-label="置く段">
                    <label><input type="radio" name="shelf-mode" value="doing" ${this.modeVal === 'curious' ? '' : 'checked'}> 続けてる</label>
                    <label><input type="radio" name="shelf-mode" value="curious" ${this.modeVal === 'curious' ? 'checked' : ''}> 気になる</label>
                </div>
                ${left.length ? `<div class="shelf-add__chips">
                    ${left.map(p => `<button type="button" class="shelf-chip" data-preset="${p.id}"><span aria-hidden="true">${p.icon}</span> ${p.label}</button>`).join('')}
                </div>` : ''}
                <form class="shelf-add__form" id="shelf-form">
                    <input type="text" id="shelf-input" maxlength="${SHELF_LABEL_MAX}" placeholder="一覧に無いものは自分で書く" aria-label="自分で書いて置く">
                    <button type="submit" class="btn btn--primary">置く</button>
                </form>
            </div>
            ${this.shareHtml(s)}
        `;
        this.bind();
    },

    shareMsg: '',

    sharing() { return YEStorage.get(SHELF_SHARE_KEY, false) === true; },

    shareHtml(s) {
        const on = this.sharing();
        const pub = shelfPublicHabits(s);
        const icons = pub.habits.map(id => (SHELF_PRESETS.find(p => p.id === id) || {}).icon).join(' ');
        return `
            <h2 class="app-section-title"><span class="app-section-title__emoji">🤝</span>仲間に見せる</h2>
            <div class="shelf-share">
                <div class="shelf-share__row">
                    <p class="shelf-share__label">kimito.link のランキングで、続けてる習慣を見せる</p>
                    <button type="button" class="shelf-share__toggle ${on ? 'is-on' : ''}" id="shelf-share" role="switch" aria-checked="${on}" aria-label="ランキングで見せる"><span></span></button>
                </div>
                <p class="shelf-share__desc">ランキングに参加している仲間どうしで、同じ習慣の人が分かるようになります。見せるのは、上の6つの習慣のうち「続けてる」に置いたものだけ。自分で書いたものと「気になる」は送りません。いつでもやめられます。</p>
                ${on ? `<p class="shelf-share__now">いま見せているもの: ${pub.habits.length ? icons : 'なし（6つの習慣を「続けてる」に置くと出ます）'}</p>
                    <a class="shelf-share__link" href="https://kimito.link/dashboard/longevity/ranking/" target="_blank" rel="noopener">kimito.link で仲間の棚を見る ↗</a>` : ''}
                ${this.shareMsg ? `<p class="shelf-share__msg" role="status">${this.esc(this.shareMsg)}</p>` : ''}
                ${this.shareNeedsLogin ? '<button type="button" class="btn btn--primary shelf-share__login" id="shelf-share-login">ログインする</button>' : ''}
            </div>
            <p class="shelf-note">${on ? '棚はこの端末に保存されます。見せる分だけを kimito.link に送っています。' : '棚はこの端末の中だけに保存され、外には送りません。'}</p>
        `;
    },

    shareNeedsLogin: false,

    signedIn() { return typeof YEAuth !== 'undefined' && YEAuth.isSignedIn(); },

    /** 見せる分を送る。{ ok, reason }（reason: 'signed-out' | 'failed'）。 */
    pushShare(shelf) {
        if (typeof YESync === 'undefined' || !YESync.pushShelf) return Promise.resolve({ ok: false, reason: 'failed' });
        return YESync.pushShelf(shelf).then(r => (r && r.ok) ? { ok: true } : { ok: false, reason: (r && r.reason) || 'failed' });
    },

    toggleShare() {
        const turnOn = !this.sharing();
        // ゲストの3日間は棚を使えるが、見せる先は kimito.link のアカウントなので送れない。送る前にログインへ案内する。
        if (!this.signedIn()) {
            this.shareMsg = shelfShareFailMsg('signed-out', turnOn);
            this.shareNeedsLogin = true;
            this.render();
            return;
        }
        const payload = turnOn ? shelfPublicHabits(this.load()) : { habits: [], best: null };
        this.shareMsg = '送っています…';
        this.shareNeedsLogin = false;
        this.render();
        this.pushShare(payload).then(r => {
            if (r.ok) {
                YEStorage.set(SHELF_SHARE_KEY, turnOn);
                this.shareMsg = turnOn ? 'ランキングで見せるようにしました。' : '見せるのをやめて、kimito.link から消しました。';
            } else {
                this.shareMsg = shelfShareFailMsg(r.reason, turnOn);
                this.shareNeedsLogin = r.reason === 'signed-out';
            }
            this.render();
        });
    },

    modeVal: 'doing',

    mode() {
        const r = document.querySelector('input[name="shelf-mode"]:checked');
        this.modeVal = r && r.value === 'curious' ? 'curious' : 'doing';
        return this.modeVal;
    },

    /** ほかの画面（1分チェックの結果）から1つ置く。置けたら true。 */
    addFromOutside(id, status) {
        const before = this.load();
        const next = shelfAddPreset(before, id, status, new Date());
        return this.save(next) !== false;
    },

    update(fn) {
        const before = shelfPublicHabits(this.load());
        const next = fn(this.load(), new Date());
        if (this.save(next) === false) return;
        this.shareMsg = '';
        this.shareNeedsLogin = false;
        this.render();
        // 見せている人は、見せる分が変わったときだけ送り直す（失敗しても棚は端末にある。次の変更で送る）
        const after = shelfPublicHabits(next);
        if (this.sharing() && JSON.stringify(before) !== JSON.stringify(after)) {
            this.pushShare(after).then(r => {
                if (!r.ok) { this.shareMsg = 'kimito.link に送れませんでした。次に棚を変えたときに送ります。'; this.render(); }
            });
        }
    },

    bind() {
        const root = document.getElementById('shelf-screen');
        root.querySelectorAll('[data-preset]').forEach(b => b.addEventListener('click', () => {
            const m = this.mode();
            this.update((s, d) => shelfAddPreset(s, b.dataset.preset, m, d));
        }));
        root.querySelectorAll('[data-best]').forEach(b => b.addEventListener('click', () => this.update(s => shelfToggleBest(s, b.dataset.best))));
        root.querySelectorAll('[data-doing]').forEach(b => b.addEventListener('click', () => this.update((s, d) => shelfMakeDoing(s, b.dataset.doing, d))));
        root.querySelectorAll('[data-remove]').forEach(b => b.addEventListener('click', () => this.update(s => shelfRemove(s, b.dataset.remove))));
        const share = document.getElementById('shelf-share');
        if (share) share.addEventListener('click', () => this.toggleShare());
        const shareLogin = document.getElementById('shelf-share-login');
        if (shareLogin) shareLogin.addEventListener('click', () => {
            if (typeof YEAuth !== 'undefined' && YEAuth.openSignIn) YEAuth.openSignIn().catch(() => {});
        });
        const form = document.getElementById('shelf-form');
        form.addEventListener('submit', (e) => {
            e.preventDefault();
            const v = document.getElementById('shelf-input').value;
            const m = this.mode();
            this.update((s, d) => shelfAddCustom(s, v, m, d));
        });
    }
};

if (typeof document !== 'undefined') {
    document.addEventListener('DOMContentLoaded', () => ShelfScreen.render());
}
