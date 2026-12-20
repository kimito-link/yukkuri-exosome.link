/**
 * 1分チェック（5問で「次の1つ」のセルフケアを見つける）
 *
 * ★2026-12-08 andshelf の「5ステップ診断（3つの入口から次の1本）」の考え方を取り入れた。
 *   デザイン・文言は借りない。仕組みだけ:
 *     - 入口を3つに分ける（気になること／いまの習慣から次の1つ／生活リズム）
 *     - 5問・約1分。結果は「次の1つ」だけ（たくさん並べない）
 *     - 結果から記録（ホーム）や LINE へつなぐ
 *
 * ★やらないこと
 *   - 「診断」と呼ばない。体の状態を判定しない。結果は「次にやってみる行動」だけ。
 *   - 効果・効能を言わない（.claude/skills/longevity/SKILL.md、knowledge-pack/guardrails.md）。
 *     キャラのひとことは「行動・選択」をほめるだけで、体の変化には触れない。
 *   - 答えを保存しない・送らない。この画面を閉じたら消える（ゲストでもそのまま使える）。
 */

/** 結果になる習慣。id は selfcare.js の SELFCARE_ITEMS と同じ。並び順は同点のときの優先順。 */
const CHECK_HABITS = {
    sleep: {
        icon: '😴', char: 'tanunee', expression: 'smile',
        title: '寝る前のスマホを、いつもより10分早く置く',
        line: '眠りって、記録してみると自分のクセが見えてくるのよ。まずは今夜だけでいいわ。'
    },
    water: {
        icon: '💧', char: 'konta', expression: 'smileOpen',
        title: '起きたら、まずコップ1杯の水',
        line: 'まずはコップ1杯からだよ！ボクもいっしょに飲むよ！'
    },
    food: {
        icon: '🥗', char: 'rink', expression: 'smileOpen',
        title: 'お皿の色を、1つだけ増やす',
        line: 'お皿の色を数えるの、けっこう楽しいでしょ！りんくはきいろが好き！'
    },
    exercise: {
        icon: '🏃', char: 'konta', expression: 'smile',
        title: '1日10分だけ、歩く',
        line: '10分なら、近くまで行って帰ってくるだけだよ！いっしょに歩こうよ！'
    },
    skincare: {
        icon: '✨', char: 'tanunee', expression: 'smileOpen',
        title: '洗顔のあと、こすらずにそっと保湿',
        line: 'いつものケアを、ちょっとていねいにするだけ。それでじゅうぶんよ。'
    },
    hair_care: {
        icon: '💇', char: 'rink', expression: 'smile',
        title: 'シャンプーのとき、指の腹で1分だけもみほぐす',
        line: '指の腹で、くるくる1分。気持ちいい〜。'
    }
};
const CHECK_HABIT_ORDER = ['sleep', 'water', 'food', 'exercise', 'skincare', 'hair_care'];

/**
 * 3つの入口。各5問。選択肢の s は「どの習慣に何点」。
 * multi: true の問いは「いくつでも」。done を持つ選択肢は「もう続けている」＝結果から外す。
 */
const CHECK_KINDS = {
    concern: {
        icon: '🌱', title: '気になることから',
        desc: 'いま気になっていることから、次の1つを見つける',
        questions: [
            { q: 'いま、いちばん気になるのは？', options: [
                { t: '眠りのこと', s: { sleep: 3 } },
                { t: '肌のこと', s: { skincare: 3 } },
                { t: 'なんだか疲れやすい', s: { sleep: 1, exercise: 1, water: 1 } },
                { t: '髪や頭皮のこと', s: { hair_care: 3 } },
                { t: '食事のかたより', s: { food: 3 } }
            ] },
            { q: '寝る前にスマホを見ている時間は？', options: [
                { t: 'ほとんど見ない', s: {} },
                { t: '30分くらい', s: { sleep: 1 } },
                { t: '1時間以上', s: { sleep: 2 } }
            ] },
            { q: '1日に飲む水やお茶は？', options: [
                { t: 'たっぷり飲んでいる', s: {} },
                { t: 'コップ4〜5杯くらい', s: { water: 1 } },
                { t: 'あまり飲まない', s: { water: 2 } }
            ] },
            { q: '1日に歩く時間は？', options: [
                { t: '30分以上', s: {} },
                { t: '10〜30分', s: { exercise: 1 } },
                { t: 'ほとんど歩かない', s: { exercise: 2 } }
            ] },
            { q: 'ごはんの色（野菜・きのこ・海藻など）は？', options: [
                { t: 'いろいろな色がある', s: {} },
                { t: '日による', s: { food: 1 } },
                { t: '茶色と白が多い', s: { food: 2 } }
            ] }
        ]
    },
    next: {
        icon: '🧺', title: 'いまの習慣から次の1つ',
        desc: 'もう続けていることを教えて。重ならない1つを見つける',
        questions: [
            { q: 'もう続けていることは？（いくつでも）', multi: true, options: [
                { t: '7時間くらい眠る', done: 'sleep' },
                { t: '水をこまめに飲む', done: 'water' },
                { t: '色のあるごはん', done: 'food' },
                { t: '歩く・体を動かす', done: 'exercise' },
                { t: 'ていねいなスキンケア', done: 'skincare' },
                { t: '頭皮・髪のケア', done: 'hair_care' }
            ] },
            { q: '新しく足すなら、いつがいい？', options: [
                { t: '朝', s: { water: 2, exercise: 1 } },
                { t: '昼', s: { exercise: 2, food: 1 } },
                { t: '夜', s: { sleep: 2, skincare: 1, hair_care: 1 } }
            ] },
            { q: 'かけられる時間は？', options: [
                { t: '1分', s: { water: 2, hair_care: 1 } },
                { t: '5分くらい', s: { skincare: 2, food: 1 } },
                { t: '10分以上', s: { exercise: 2, sleep: 1 } }
            ] },
            { q: '好きなのはどれ？', options: [
                { t: '体を動かすこと', s: { exercise: 2 } },
                { t: 'ごはん', s: { food: 2 } },
                { t: 'のんびりすること', s: { sleep: 1, skincare: 1, hair_care: 1 } }
            ] },
            { q: '続けやすいのは？', options: [
                { t: '毎日同じことをする', s: { water: 1, sleep: 1 } },
                { t: '日によって変える', s: { food: 1, exercise: 1 } },
                { t: '気が向いたときにやる', s: { skincare: 1, hair_care: 1 } }
            ] }
        ]
    },
    rhythm: {
        icon: '🕐', title: '生活リズムから',
        desc: '1日の流れから、無理なく足せる1つを見つける',
        questions: [
            { q: '寝る時間はそろっている？', options: [
                { t: 'だいたい同じ', s: {} },
                { t: '平日と休日でずれる', s: { sleep: 1 } },
                { t: '日によってばらばら', s: { sleep: 2 } }
            ] },
            { q: '朝起きて、まずすることは？', options: [
                { t: '水を飲む', s: {} },
                { t: 'スマホを見る', s: { water: 1 } },
                { t: 'すぐ支度をする', s: { water: 1 } }
            ] },
            { q: '座っている時間は？', options: [
                { t: '少なめ', s: {} },
                { t: '半日くらい', s: { exercise: 1 } },
                { t: 'ほぼ1日', s: { exercise: 2 } }
            ] },
            { q: 'ごはんの時間は？', options: [
                { t: 'だいたい決まっている', s: {} },
                { t: '抜くことがある', s: { food: 1 } },
                { t: '夜おそくなりがち', s: { food: 1, sleep: 1 } }
            ] },
            { q: 'お風呂は？', options: [
                { t: '湯船につかることが多い', s: {} },
                { t: 'シャワーで済ませることが多い', s: { sleep: 1 } },
                { t: '夜おそくなりがち', s: { sleep: 1, skincare: 1 } }
            ] }
        ]
    }
};

/**
 * 答えから「次の1つ」を決める（DOM に触らない。test/check.test.mjs が直接呼ぶ）。
 * answers[i] は i 問目の選択肢の番号（multi の問いは番号の配列）。
 * 戻り値: { habit, reasons, allDone }
 *   habit   … 結果の習慣 id（allDone のときは null）
 *   reasons … その習慣に点を入れた答えの文（最大2つ。「〜と答えてくれたから」に使う）
 *   allDone … 6つぜんぶ「もう続けている」と答えた
 */
function checkScore(kind, answers) {
    const def = CHECK_KINDS[kind];
    if (!def) throw new Error('unknown kind: ' + kind);
    const score = {};
    const why = {};
    const done = new Set();
    CHECK_HABIT_ORDER.forEach(h => { score[h] = 0; why[h] = []; });
    def.questions.forEach((qq, i) => {
        const a = answers[i];
        const picked = qq.multi ? (Array.isArray(a) ? a : []) : (a == null ? [] : [a]);
        picked.forEach(idx => {
            const opt = qq.options[idx];
            if (!opt) return;
            if (opt.done) done.add(opt.done);
            Object.keys(opt.s || {}).forEach(h => {
                score[h] += opt.s[h];
                if (opt.s[h] > 0) why[h].push({ t: opt.t, p: opt.s[h] });
            });
        });
    });
    const left = CHECK_HABIT_ORDER.filter(h => !done.has(h));
    if (left.length === 0) return { habit: null, reasons: [], allDone: true };
    // 同点は CHECK_HABIT_ORDER の順（sort は安定）
    const habit = left.slice().sort((a, b) => score[b] - score[a])[0];
    const reasons = why[habit].slice().sort((a, b) => b.p - a.p).slice(0, 2).map(r => r.t);
    return { habit, reasons, allDone: false };
}

if (typeof module !== 'undefined' && module.exports) {
    module.exports = { checkScore, CHECK_KINDS, CHECK_HABITS, CHECK_HABIT_ORDER };
}

/* ------------------------------------------------------------------
 * 画面（答えはこの変数の中だけ。保存も送信もしない）
 * ------------------------------------------------------------------ */
const CheckScreen = {
    kind: null,
    step: 0,
    answers: [],

    el() { return document.getElementById('check-container'); },

    esc(s) {
        return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    },

    start() {
        this.kind = null; this.step = 0; this.answers = [];
        const kinds = Object.keys(CHECK_KINDS);
        this.el().innerHTML = `
            <div class="check-start">
                <div class="check-start__chars" aria-hidden="true">
                    ${['rink', 'konta', 'tanunee'].map(k => characterPicture(getImagePath(k, 'smile', 1), { alt: '', width: 64 })).join('')}
                </div>
                <p class="check-start__lead">5問・約1分。答えから、次にやってみる<strong>1つ</strong>を3人組が選ぶよ。どこから始める？</p>
                <div class="check-kinds">
                    ${kinds.map(k => `
                        <button type="button" class="check-kind" data-kind="${k}">
                            <span class="check-kind__icon" aria-hidden="true">${CHECK_KINDS[k].icon}</span>
                            <span class="check-kind__body">
                                <span class="check-kind__title">${CHECK_KINDS[k].title}</span>
                                <span class="check-kind__desc">${CHECK_KINDS[k].desc}</span>
                            </span>
                            <span class="check-kind__arrow" aria-hidden="true">›</span>
                        </button>
                    `).join('')}
                </div>
            </div>
        `;
        this.el().querySelectorAll('[data-kind]').forEach(b => b.addEventListener('click', () => {
            this.kind = b.dataset.kind;
            this.step = 0;
            this.answers = [];
            this.renderQuestion();
        }));
    },

    renderQuestion() {
        const def = CHECK_KINDS[this.kind];
        const total = def.questions.length;
        if (this.step >= total) { this.renderResult(); return; }
        const qq = def.questions[this.step];
        const picked = new Set(qq.multi ? (this.answers[this.step] || []) : []);
        this.el().innerHTML = `
            <div class="quiz">
                <div class="quiz__progress">
                    <span>${this.step + 1} / ${total}</span>
                    <div class="quiz__progress-bar"><div class="quiz__progress-fill" style="width:${(this.step / total) * 100}%"></div></div>
                    <span>${this.esc(def.title)}</span>
                </div>
                <div class="quiz__question">${this.esc(qq.q)}</div>
                <div class="quiz__options" role="group">
                    ${qq.options.map((o, i) => `
                        <button type="button" class="quiz__option ${picked.has(i) ? 'check-option--on' : ''}" data-opt="${i}" ${qq.multi ? `aria-pressed="${picked.has(i)}"` : ''}>${this.esc(o.t)}</button>
                    `).join('')}
                </div>
                <div class="check-nav">
                    <button type="button" class="check-nav__back" id="check-back">‹ もどる</button>
                    ${qq.multi ? `<button type="button" class="btn btn--primary" id="check-next">${picked.size ? 'つぎへ' : 'まだない・つぎへ'}</button>` : ''}
                </div>
            </div>
        `;
        this.el().querySelectorAll('[data-opt]').forEach(b => b.addEventListener('click', () => {
            const i = Number(b.dataset.opt);
            if (qq.multi) {
                const cur = new Set(this.answers[this.step] || []);
                cur.has(i) ? cur.delete(i) : cur.add(i);
                this.answers[this.step] = Array.from(cur).sort();
                this.renderQuestion();
            } else {
                this.answers[this.step] = i;
                this.step++;
                this.renderQuestion();
            }
        }));
        const next = document.getElementById('check-next');
        if (next) next.addEventListener('click', () => {
            if (!this.answers[this.step]) this.answers[this.step] = [];
            this.step++;
            this.renderQuestion();
        });
        document.getElementById('check-back').addEventListener('click', () => {
            if (this.step === 0) { this.start(); return; }
            this.step--;
            this.renderQuestion();
        });
        this.el().scrollIntoView({ block: 'start', behavior: 'smooth' });
    },

    renderResult() {
        const r = checkScore(this.kind, this.answers);
        // ログインなしで記録できる3日間が残っているゲストは、ログインを挟まずホームで記録できる。
        const guest = typeof yeRecordOpen === 'function' ? !yeRecordOpen() : !yeIsMemberMode();
        const startBtn = guest
            ? `<button type="button" class="btn btn--primary" id="check-login">ログインして記録をはじめる</button>`
            : `<a class="btn btn--primary" href="../">ホームで記録する</a>`;
        const actions = `
            <div class="check-result__actions">
                ${startBtn}
                ${!guest && r.habit && typeof ShelfScreen !== 'undefined' ? `<button type="button" class="check-result__shelf" id="check-shelf">🧺 ケア棚の「気になる」に置く</button>` : ''}
                ${typeof yeIsAppShell === 'function' && yeIsAppShell() ? '' : '<a class="check-result__line" href="../line/">💬 たぬ姉にLINEで聞いてみる</a>'}
                <button type="button" class="check-result__again" id="check-again">ほかの入口でもやってみる</button>
            </div>
        `;
        let body;
        if (r.allDone) {
            body = `
                <div class="check-result__char">${characterPicture(getImagePath('tanunee', 'smileOpen', 1), { alt: CHARACTERS.tanunee.name, width: 120 })}</div>
                <h2 class="check-result__title">6つぜんぶ続けているのね</h2>
                <p class="check-result__line-text">新しく足すより、いまのペースを大事にするのがいちばんよ。ちゃんとしてるじゃない。</p>
            `;
        } else {
            const h = CHECK_HABITS[r.habit];
            const ch = CHARACTERS[h.char];
            const reason = r.reasons.length
                ? `<p class="check-result__why">「${r.reasons.map(t => this.esc(t)).join('」「')}」と答えてくれたから、これにしたよ。</p>`
                : '';
            body = `
                <p class="check-result__chip">次の1つ</p>
                <h2 class="check-result__title"><span aria-hidden="true">${h.icon}</span> ${this.esc(h.title)}</h2>
                ${reason}
                <div class="check-result__talk">
                    <div class="check-result__char">${characterPicture(getImagePath(h.char, h.expression, 1), { alt: ch.name, width: 96 })}</div>
                    <div class="check-result__bubble">
                        <div class="check-result__name" style="color:${ch.color}">${ch.name}</div>
                        <p>${this.esc(h.line)}</p>
                    </div>
                </div>
            `;
        }
        this.el().innerHTML = `<div class="check-result">${body}${actions}</div>`;
        const login = document.getElementById('check-login');
        if (login) login.addEventListener('click', () => {
            if (typeof YEAuth !== 'undefined' && YEAuth.openSignIn) YEAuth.openSignIn().catch(() => {});
        });
        const shelfBtn = document.getElementById('check-shelf');
        if (shelfBtn) shelfBtn.addEventListener('click', () => {
            // 置くのは結果の習慣 id だけ（答えそのものは置かない）。保存は shelf.js が持つ
            if (ShelfScreen.addFromOutside(r.habit, 'curious')) {
                shelfBtn.outerHTML = '<a class="check-result__shelf" href="../shelf/">🧺 置いたよ。ケア棚を見る ›</a>';
            }
        });
        document.getElementById('check-again').addEventListener('click', () => this.start());
        this.el().scrollIntoView({ block: 'start', behavior: 'smooth' });
    }
};

if (typeof document !== 'undefined') {
    document.addEventListener('DOMContentLoaded', () => {
        if (document.getElementById('check-container')) CheckScreen.start();
    });
}
