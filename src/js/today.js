/**
 * Today（ホーム）画面
 *
 * ★2026-11 の再設計。以前のホームは記録フォームを全部ひらいたまま縦に並べており、
 *   スマホで約11画面ぶんあった。「開いたら何をすればいいか」が見えず、毎日は開きにくい。
 *
 *   いまの形:
 *     1. あいさつ（時間帯と日で変わる3人組のひとこと）＋ 直近14日のあしあと
 *     2. きょうの3つ（からだに合図／ミニ知識／ひとこと）— 30秒で終わる
 *     3. いまの時間におすすめの記録を1つだけ
 *     4. 体内マップ（その場でタップして合図を送れる）
 *     5. きろく（睡眠・肌・疲労回復など）は閉じた行。開いたときにだけ中身を描く
 *     6. 寄り道（読みもの・眺める画面）は小さなタイル
 *
 * ★やらないこと（HANDOFF-20260824.md §5。足したくなっても足さない）:
 *   - 「まだ記録がありません」の催促、途切れたことへの警告、未読バッジ
 *   - 連続日数をいちばん上に置く（1日空くとゼロに戻る数字は置かない。
 *     かわりに「直近14日で何日」。空いても1つ減るだけ）
 *   - 肌スコアの下降の強調、写真のビフォーアフターの自動表示
 *   続けたくなる理由は、失う怖さではなく「明日の1枚」に置く。
 *
 * ★効果・効能を言う文は書かない（.claude/skills/longevity/SKILL.md）。
 *   ここの文言は「記録した」「合図を送った」までで止める。
 */

/* ------------------------------------------------------------------
 * 純粋な関数（DOM に触らない。test/today-screen.test.mjs が直接呼ぶ）
 * ------------------------------------------------------------------ */

/** 時間帯。朝 5–11 / 昼 11–17 / 夕 17–22 / 夜 22–5 */
function todaySlot(hour) {
    if (hour >= 5 && hour < 11) return 'morning';
    if (hour >= 11 && hour < 17) return 'day';
    if (hour >= 17 && hour < 22) return 'evening';
    return 'night';
}

const TODAY_GREETING = {
    morning: { icon: '☀️', text: 'おはよう' },
    day:     { icon: '🌤', text: 'こんにちは' },
    evening: { icon: '🌇', text: 'おかえり' },
    night:   { icon: '🌙', text: 'こんばんは' }
};

/**
 * 3人組のひとこと。キャラ × 時間帯。
 * 口調: りんく=一人称「りんく」・「〜でしょ／〜じゃん／〜しよっ」（「〜のだ」「ボク」は使わない）／こん太=「〜だよ」／たぬ姉=「〜ね・〜わよ」（友達の距離。講義にしない）
 */
const TODAY_LINES = {
    rink: {
        morning: ['おはよう！まずはお水を一杯、いっしょに飲もっ。', 'おはよう〜。今日の朝ごはん、何色あった？'],
        day:     ['やっほー！お昼は何色食べた？りんくはきいろ！', '来てくれた！いまの体の調子、ちょっと教えてほしいな。'],
        evening: ['おかえり！今日できたこと、ひとつだけ教えてほしいな。', 'おつかれさま！りんくは今日、いっぱい笑った！'],
        night:   ['そろそろねむい…。「おやすみ」を押して、いっしょに寝よっ。', '夜ふかし？りんくもそう。でもそろそろ寝よっ。']
    },
    konta: {
        morning: ['おはよう！今日は1個だけでいいから、体を動かしてみようよ！', 'おはよう！伸びをひとつ、いっしょにやろうよ！'],
        day:     ['午後はちょっと眠くなる時間だね。立ち上がって伸びをしようよ！', 'お水、飲んでる？ボクはいま飲んだところだよ！'],
        evening: ['今日もおつかれさま！お風呂はぬるめでゆっくりだよ。', 'おかえり！今日はどのくらい歩いた？ちょっとでも花マルだよ！'],
        night:   ['今日もよく動いたね。あとは寝るだけだよ！', 'おやすみ前に、深呼吸をみっつ。いっしょにやろうよ。']
    },
    tanunee: {
        morning: ['おはよう。ゆうべは眠れた？まずは眠りの記録からつけてみてね。', 'おはよう。今日もあなたのペースでいいのよ。'],
        day:     ['ねえ、ちゃんと休憩してる？水分もわすれないでね。', '来てくれてうれしいわ。今日はどんな一日になってる？'],
        evening: ['今日もよくがんばったわね。寝る前に肌の調子だけ、ちょっと見ておかない？', 'おかえりなさい。まずはひと息ついてね。記録はそのあとでいいわよ。'],
        night:   ['もうこんな時間ね。続きは明日にして、今日はもう休みましょ。', '今日もおつかれさま。あなたはじゅうぶんやってるわよ。']
    }
};

const TODAY_DONE_LINES = {
    rink:    'きょうの3つ、ぜんぶできた！あとはのんびりしよっ〜。',
    konta:   'きょうの3つ、コンプリートだよ！また明日もいっしょにやろう！',
    tanunee: 'きょうの3つ、そろったわね。今日はもうじゅうぶんよ。'
};

/** 年始からの通算日（毎日ひとつ進む数字。キャラとセリフの持ち回りに使う） */
function todayDayIndex(date) {
    return Math.floor((date - new Date(date.getFullYear(), 0, 0)) / 86400000);
}

/**
 * 「ロンジェビティ・スキル」＝動画で紹介された7つの柱（mindcare.js の冒頭と同じ）。
 * 食事・睡眠・運動・つながり・医療・美容・生きがい。きょう記録があった柱に印がつく。
 * ・点数や年齢には換算しない（longevity.js の scoreToFeelText と同じ方針）。数えるのは「印のついた柱の数」だけ。
 * ・医療は「次回の予定」か「先生に聞きたいこと」が残っているとき（毎日の記録ではないので、予定があれば点く）。
 */
const LONGEVITY_PILLARS = [
    { id: 'food',     label: '食事' },
    { id: 'sleep',    label: '睡眠' },
    { id: 'exercise', label: '運動' },
    { id: 'connect',  label: 'つながり' },
    { id: 'medical',  label: '医療' },
    { id: 'beauty',   label: '美容' },
    { id: 'ikigai',   label: '生きがい' }
];

/**
 * 7つの柱の「きょうの印」。
 * input: { care: セルフケアのid配列, mind: 心と社会のケアのid（配列かSet）, sleepDone, skin: 肌チェックの数, medical }
 * 戻り値: [{ id, label, on }] を LONGEVITY_PILLARS と同じ順で。
 */
function longevityPillars(input) {
    const i = input || {};
    const care = new Set(i.care || []);
    const mind = Array.from(i.mind || []);
    const has = (prefix) => mind.some((id) => String(id).indexOf(prefix) === 0);
    const on = {
        food: care.has('food') || care.has('water'),
        sleep: !!i.sleepDone || care.has('sleep'),
        exercise: care.has('exercise'),
        connect: has('connect_'),
        medical: !!i.medical,
        beauty: care.has('skincare') || care.has('hair_care') || (i.skin || 0) > 0,
        ikigai: has('ikigai_')
    };
    return LONGEVITY_PILLARS.map((p) => ({ id: p.id, label: p.label, on: !!on[p.id] }));
}

/** 「こんなふうに見られます」の3コマの線画（人の顔の写真は使わない。顔は丸と目の点だけの記号） */
const TODAY_DEMO_ICONS = {
    photo: '<svg viewBox="0 0 64 64" width="64" height="64" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><rect x="18" y="6" width="28" height="52" rx="5"/><path d="M28 10h8"/><circle cx="32" cy="28" r="7"/><path d="M26 40h12"/><rect x="42" y="42" width="14" height="11" rx="2" fill="#fff"/><path d="M45 42v-3a4 4 0 0 1 8 0v3"/></svg>',
    frame: '<svg viewBox="0 0 64 64" width="64" height="64" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><circle cx="32" cy="32" r="20"/><circle cx="25" cy="29" r="1.6" fill="currentColor" stroke="none"/><circle cx="39" cy="29" r="1.6" fill="currentColor" stroke="none"/><path d="M26 39c3 3 9 3 12 0"/><ellipse cx="32" cy="32" rx="26" ry="28" stroke-dasharray="4 4"/></svg>',
    slide: '<svg viewBox="0 0 64 64" width="64" height="64" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><circle cx="32" cy="32" r="22"/><circle cx="25" cy="29" r="1.6" fill="currentColor" stroke="none"/><circle cx="39" cy="29" r="1.6" fill="currentColor" stroke="none"/><path d="M26 39c3 3 9 3 12 0"/><path d="M32 6v52"/><circle cx="32" cy="32" r="7" fill="#fff"/><path d="m29.5 29.5-3 2.5 3 2.5M34.5 29.5l3 2.5-3 2.5"/></svg>'
};

/** 入口カードの線画アイコン（絵文字は使わない）。色は文字色のまま、currentColor で描く */
const TODAY_ICONS = {
    check:  '<svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" focusable="false"><circle cx="12" cy="12" r="9"/><path d="m8 12.4 2.8 2.8L16.2 9.6"/></svg>',
    shelf:  '<svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" focusable="false"><path d="M4 20V5h16v15"/><path d="M4 12.5h16"/><path d="M4 20h16"/><path d="M8 8v1.5M12 8v1.5M16 8v1.5"/></svg>',
    ticket: '<svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" focusable="false"><path d="M3.5 8.5a1.5 1.5 0 0 0 0 7V18h17v-2.5a1.5 1.5 0 0 1 0-7V6h-17z"/><path d="M14 6v12" stroke-dasharray="2 2.4"/></svg>',
    book:   '<svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" focusable="false"><path d="M4 5.5C6.5 4.5 9.5 4.5 12 6c2.5-1.5 5.5-1.5 8-.5V19c-2.5-1-5.5-1-8 .5-2.5-1.5-5.5-1.5-8-.5z"/><path d="M12 6v13.5"/></svg>',
    camera: '<svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" focusable="false"><path d="M4 8h3l1.6-2.2h6.8L17 8h3v11H4z"/><circle cx="12" cy="13.2" r="3.4"/></svg>'
};

/**
 * 今日のあいさつ。同じ日・同じ時間帯なら何度開いても同じ人が同じことを言う
 * （開くたびに変わると落ち着かない）。時間帯が変わると人が変わる。
 */
function pickTodayLine(date, allDone) {
    const slot = todaySlot(date.getHours());
    const order = ['rink', 'konta', 'tanunee'];
    const idx = todayDayIndex(date);
    const slotNo = ['morning', 'day', 'evening', 'night'].indexOf(slot);
    const charKey = order[(idx + slotNo) % order.length];
    if (allDone) {
        return { charKey, slot, expression: 'smileOpen', message: TODAY_DONE_LINES[charKey] };
    }
    const lines = TODAY_LINES[charKey][slot];
    return { charKey, slot, expression: 'smile', message: lines[idx % lines.length] };
}

/**
 * 「いまのおすすめ」を1つ選ぶ。
 * state: { sleepPending, sleepDone, fatigueDone, skinDone, mindDone, boostDone }
 * 戻り値: { key, icon, title, desc, action: {type:'section'|'link', target} }
 *
 * ★時間帯の一番手が済んでいたら、まだの記録を順に当てる。
 *   ぜんぶ済んでいたら記録は勧めず、眺める画面へ（催促を続けない）。
 */
function pickNowCard(hour, state) {
    const s = state || {};
    const cards = {
        wake:    { key: 'wake',    icon: '☀️', title: '「おはよう」を押す', desc: 'ゆうべの眠りが記録されるよ', action: { type: 'section', target: 'sleep' } },
        bed:     { key: 'bed',     icon: '🌙', title: '寝る前に「おやすみ」', desc: '枕元でタップするだけ。時計いらず', action: { type: 'section', target: 'sleep' } },
        fatigue: { key: 'fatigue', icon: '🩺', title: 'けさの体の感じを残す', desc: '5つのうち、ひとつだけでもOK', action: { type: 'section', target: 'fatigue' } },
        boost:   { key: 'boost',   icon: '💊', title: '点滴・サプリを記録する', desc: '今日とったものをタップするだけ', action: { type: 'link', target: 'boost/' } },
        skin:    { key: 'skin',    icon: '📷', title: '肌の調子をひとつ残す', desc: '鏡を見たついでに10段階でタップ', action: { type: 'section', target: 'skin' } },
        mind:    { key: 'mind',    icon: '🌷', title: '今日のうれしかったこと', desc: '誰かと話した、何かを学んだ、をタップ', action: { type: 'section', target: 'mindcare' } },
        look:    { key: 'look',    icon: '🔄', title: '入れ替わりリングを眺める', desc: '今日の記録はそろったよ。あとは眺めるだけ', action: { type: 'link', target: 'turnover/' } }
    };
    const done = {
        wake: !s.sleepPending, bed: !!s.sleepPending, fatigue: !!s.fatigueDone,
        boost: !!s.boostDone, skin: !!s.skinDone, mind: !!s.mindDone
    };
    const slot = todaySlot(hour);
    const orderBySlot = {
        morning: ['wake', 'fatigue', 'skin', 'mind', 'boost'],
        day:     ['wake', 'boost', 'mind', 'fatigue', 'skin'],
        evening: ['skin', 'mind', 'boost', 'fatigue'],
        night:   ['bed', 'skin', 'mind']
    };
    for (const key of orderBySlot[slot]) {
        if (!done[key]) return cards[key];
    }
    return cards.look;
}

/** 直近 n 日のマス目（古い順）。activeKeys は 'YYYY-MM-DD' の配列 */
function buildDayDots(date, activeKeys, n) {
    const set = new Set(activeKeys || []);
    const out = [];
    for (let i = n - 1; i >= 0; i--) {
        const d = new Date(date);
        d.setDate(d.getDate() - i);
        const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        out.push({ key, day: d.getDate(), active: set.has(key), today: i === 0 });
    }
    return out;
}

if (typeof module !== 'undefined' && module.exports) {
    module.exports = { longevityPillars, LONGEVITY_PILLARS, todaySlot, pickTodayLine, pickNowCard, buildDayDots, todayDayIndex, TODAY_LINES, TODAY_DONE_LINES };
}

/* ------------------------------------------------------------------
 * 画面
 * ------------------------------------------------------------------ */

/** ホームの「からだに合図」で使う短い呼び名（selfcare.js の SELFCARE_ITEMS と同じ id） */
const TODAY_CARE_SHORT = {
    sleep: '7時間ねむる',
    skincare: 'スキンケア',
    hair_care: '頭皮ケア',
    water: '水分 1.5L',
    food: '彩りごはん',
    exercise: '20分うごく'
};

/** きろくの行。render は開いたときに1回だけ呼ぶ */
const TODAY_SECTIONS = [
    { id: 'longevity', icon: '🧬', title: '今週の手ごたえ', mount: 'today-longevity', render: () => renderLongevityScore('today-longevity') },
    { id: 'sleep',     icon: '🛏', title: '睡眠',           mount: 'today-sleep',     render: () => renderSleepLog('today-sleep') },
    { id: 'skin',      icon: '📷', title: '肌の調子',       mount: 'today-skin',      render: () => renderSkinCheck('today-skin') },
    { id: 'fatigue',   icon: '🩺', title: '疲れの抜けぐあい', mount: 'today-fatigue', render: () => renderFatigueCheck('today-fatigue') },
    { id: 'mindcare',  icon: '🌷', title: '心とつながり',   mount: 'today-mindcare',  render: () => renderMindCare('today-mindcare') },
    { id: 'reminder',  icon: '📅', title: '次回の予定',     mount: 'today-reminder',  render: () => renderNextReminder('today-reminder') },
    { id: 'memo',      icon: '💬', title: '先生に聞きたいこと', mount: 'today-memo',  render: () => renderDoctorMemo('today-memo') },
    { id: 'photo',     icon: '📸', title: '写真で残す',     mount: 'today-photo',     render: () => renderPhotoLog('today-photo').catch((err) => console.error('Photo Log failed:', err)) }
];

const TodayScreen = {
    photoCount: null,

    /** 記録の状態をまとめて読む（読むだけ。書かない） */
    readState() {
        const todayKey = getTodayKey();
        const care = YEStorage.get(`selfcare_${todayKey}`, []) || [];
        const quests = App.getTodayQuests();
        const skin = Object.keys(getTodaySkinScores() || {}).length;
        const fat = Object.keys(getTodayFatigueScores() || {}).length;
        const mind = getTodayMindcare().size;
        const sleepRec = getTodaySleep();
        const sleepPending = !!getPendingSleep();
        const boost = getBoostActiveData();
        const mindIds = Array.from(getTodayMindcare());
        const rem = typeof getNextReminder === 'function' ? getNextReminder() : null;
        const medical = !!(rem && rem.date && daysDiff(rem.date) >= 0) || (typeof getOpenMemoCount === 'function' && getOpenMemoCount() > 0);
        return {
            care, quests, skin, fat, mind, mindIds, medical, sleepRec, sleepPending, boost,
            now: {
                sleepPending,
                sleepDone: !!sleepRec,
                fatigueDone: fat > 0,
                skinDone: skin > 0,
                mindDone: mind > 0,
                boostDone: boost.items.length > 0
            }
        };
    },

    /** きろくの行の右に出す一言。未記録のときは何も出さない（催促にしない） */
    sectionStatus(id, st) {
        switch (id) {
            case 'longevity': {
                const score = calcLongevityScore();
                return score && score.hasAny ? scoreToFeelText(score.total) : '';
            }
            case 'sleep':
                if (st.sleepPending) return 'おやすみ中';
                return st.sleepRec ? fmtDuration(st.sleepRec.minutes) : '';
            case 'skin': return st.skin > 0 ? `${st.skin} / ${SKIN_ITEMS.length}` : '';
            case 'fatigue': return st.fat > 0 ? `${st.fat} / ${FATIGUE_ITEMS.length}` : '';
            case 'mindcare': return st.mind > 0 ? `${st.mind}こ` : '';
            case 'reminder': {
                const r = getNextReminder();
                if (!r || !r.date) return '';
                const diff = daysDiff(r.date);
                if (diff === 0) return '今日';
                return diff > 0 ? `あと${diff}日` : formatReminderDate(r.date);
            }
            case 'memo': {
                const n = getOpenMemoCount();
                return n > 0 ? `${n}件` : '';
            }
            case 'photo': return this.photoCount ? `${this.photoCount}枚` : '';
            default: return '';
        }
    },

    stepsHtml(st) {
        const q = st.quests;
        const steps = [
            {
                done: q.care.done, href: '#today-bodymap', char: 'konta',
                title: 'からだに合図を送る',
                desc: q.care.done ? `${q.care.progress}つ送ったよ` : `下のマップをタップ（${q.care.progress} / 3）`
            },
            {
                done: q.quiz.done, href: 'quiz/', char: 'tanunee',
                title: 'ミニ知識 3問',
                desc: q.quiz.done ? `${q.quiz.correct} / 3 正解` : (q.quiz.progress > 0 ? `つづきから（${q.quiz.progress} / 3）` : '1分でおわるよ')
            },
            {
                done: q.advice.done, href: 'advice/', char: 'rink',
                title: '3人組のひとこと',
                desc: q.advice.done ? '受け取ったよ' : 'タップして受け取る'
            }
        ];
        const doneCount = steps.filter(s => s.done).length;
        const r = 26;
        const c = 2 * Math.PI * r;
        const off = c * (1 - doneCount / steps.length);
        return `
            <section class="t-steps ${doneCount === steps.length ? 't-steps--done' : ''}" aria-label="きょうの3つ">
                <div class="t-steps__head">
                    <div>
                        <h2 class="t-steps__title">きょうの3つ</h2>
                        <p class="t-steps__lead">${doneCount === steps.length ? '今日はこれでじゅうぶん。また明日ね' : 'ぜんぶで1分くらい。できるものだけでOK'}</p>
                    </div>
                    <div class="t-ring" role="img" aria-label="3つのうち${doneCount}つ完了">
                        <svg viewBox="0 0 64 64" width="64" height="64">
                            <circle class="t-ring__bg" cx="32" cy="32" r="${r}"/>
                            <circle class="t-ring__fg" cx="32" cy="32" r="${r}" stroke-dasharray="${c.toFixed(2)}" stroke-dashoffset="${off.toFixed(2)}"/>
                        </svg>
                        <span class="t-ring__num">${doneCount}<small>/3</small></span>
                    </div>
                </div>
                <div class="t-steps__list">
                    ${steps.map(s => `
                        <a href="${s.href}" class="t-step ${s.done ? 't-step--done' : ''}">
                            <span class="t-step__char">${characterPicture(getImagePath(s.char, s.done ? 'smileOpen' : 'smile', 0), { alt: '', width: 44 })}</span>
                            <span class="t-step__body">
                                <span class="t-step__title">${s.title}</span>
                                <span class="t-step__desc">${s.desc}</span>
                            </span>
                            <span class="t-step__mark" aria-hidden="true">${s.done ? '✓' : '›'}</span>
                        </a>
                    `).join('')}
                </div>
            </section>
        `;
    },

    nowHtml(st) {
        const card = pickNowCard(new Date().getHours(), st.now);
        const attrs = card.action.type === 'link'
            ? `href="${card.action.target}"`
            : `href="#today-sec-${card.action.target}" data-open-section="${card.action.target}"`;
        return `
            <a class="t-now" ${attrs}>
                <span class="t-now__icon" aria-hidden="true">${card.icon}</span>
                <span class="t-now__body">
                    <span class="t-now__chip">いまのおすすめ</span>
                    <span class="t-now__title">${card.title}</span>
                    <span class="t-now__desc">${card.desc}</span>
                </span>
                <span class="t-now__arrow" aria-hidden="true">›</span>
            </a>
        `;
    },

    careChipsHtml(st) {
        const checked = new Set(st.care);
        return `
            <div class="t-care" role="group" aria-label="今日やったことをタップ">
                <p class="t-care__hint">今日やったことをタップ。マップが光るよ</p>
                <div class="t-care__chips">
                    ${SELFCARE_ITEMS.map(item => `
                        <button type="button" class="t-care__chip ${checked.has(item.id) ? 'is-on' : ''}" data-care="${item.id}" aria-pressed="${checked.has(item.id)}">
                            <span class="t-care__chip-icon" aria-hidden="true">${item.icon}</span>
                            <span>${TODAY_CARE_SHORT[item.id] || item.subtitle}</span>
                        </button>
                    `).join('')}
                </div>
                <a class="t-care__more" href="selfcare/">くわしく記録する ›</a>
            </div>
        `;
    },

    dotsHtml() {
        const active = App.getRecentDays(14);
        const dots = buildDayDots(new Date(), active, 14);
        return `
            <div class="t-days" aria-label="直近14日のうち${active.length}日ひらきました">
                <div class="t-days__num"><strong>${active.length}</strong><span>/ 14日</span></div>
                <div class="t-days__dots" aria-hidden="true">
                    ${dots.map(d => `<span class="t-days__dot ${d.active ? 'is-on' : ''} ${d.today ? 'is-today' : ''}"></span>`).join('')}
                </div>
                <div class="t-days__cap">この2週間のあしあと</div>
            </div>
        `;
    },

    heroHtml(st) {
        // はじめて来た人（ログインしていない）には、日付・あいさつ・時間帯のセリフは出さない。
        // 「これは何で、いま何ができるか」と、押せるボタンだけを最初の画面に置く。
        if (yeIsGuest()) return this.guestHeroHtml();
        const q = st.quests;
        const allDone = q.care.done && q.quiz.done && q.advice.done;
        const line = pickTodayLine(new Date(), allDone);
        const ch = CHARACTERS[line.charKey];
        const g = TODAY_GREETING[line.slot];
        return `
            <header class="t-hero">
                <div class="t-hero__top">
                    <div>
                        <div class="t-hero__date">${formatDateJp()}</div>
                        <h1 class="t-hero__hello"><span aria-hidden="true">${g.icon}</span> ${g.text}</h1>
                    </div>
                    ${yeIsGuest() ? '' : this.dotsHtml()}
                </div>
                <div class="t-hero__talk">
                    <div class="t-hero__char">${characterPicture(getImagePath(line.charKey, line.expression, 0), { alt: ch.name, width: 84, extra: 'fetchpriority="high"' })}</div>
                    <div class="t-hero__bubble">
                        <div class="t-hero__name" style="color:${ch.color}">${ch.name}</div>
                        <p class="t-hero__msg">${line.message}</p>
                    </div>
                </div>
            </header>
        `;
    },

    /**
     * ロンジェビティ・スキル（7つの柱）の「きょう」。ログインした人の先頭にいつも出す。
     * タップすると、きろくの「今週の手ごたえ」の行が開く。数字は印のついた柱の数だけ（点数・年齢には換算しない）。
     */
    longevityStripHtml(st) {
        const pillars = longevityPillars({ care: st.care, mind: st.mindIds, sleepDone: !!st.sleepRec, skin: st.skin, medical: st.medical });
        const n = pillars.filter((p) => p.on).length;
        const check = '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="m3.5 8.4 3 3 6-6.4"/></svg>';
        return `
            <a class="t-lv" href="#today-sec-longevity" data-open-section="longevity" aria-label="ロンジェビティ・スキル。きょうは7つのうち${n}つに印がついています。タップで今週の手ごたえを開きます">
                <span class="t-lv__head">
                    <span class="t-lv__title">ロンジェビティ・スキル</span>
                    <span class="t-lv__count">きょう <strong>${n}</strong> / 7</span>
                </span>
                <span class="t-lv__pillars" aria-hidden="true">
                    ${pillars.map((p) => `<span class="t-lv__pillar${p.on ? ' is-on' : ''}"><span class="t-lv__mark">${p.on ? check : ''}</span><span class="t-lv__label">${p.label}</span></span>`).join('')}
                </span>
            </a>
        `;
    },

    /**
     * 「こんなふうに見られます」（ログインしていない人だけ）。
     * 施術イメージの使い方を3コマの絵で見せる道具の紹介。加工した結果の写真・見本の顔・前後の比べは出さない
     * （治療の前後写真に見えるのを避けるため。2026-12-09 の会議）。絵は線画のSVGで、実在の人や写真は使わない。
     * ★施術名・料金・クリニック名・LINEは置かない。「イメージ」「効果の予測ではありません」を添える。
     */
    guestDemoHtml() {
        const steps = [
            { icon: 'photo', title: '写真をえらぶ', desc: '端末の中だけで使う' },
            { icon: 'frame', title: '顔の枠をあわせる', desc: '指で動かす' },
            { icon: 'slide', title: '左右に動かして見る', desc: 'イメージを見比べ' }
        ];
        return `
            <a class="t-demo guest-only" href="beauty-sim/" aria-label="施術イメージの使い方。3つの手順を見て、施術イメージを開きます">
                <span class="t-demo__title">こんなふうに見られます</span>
                <span class="t-demo__steps">
                    ${steps.map((t, i) => `
                        <span class="t-demo__step">
                            <span class="t-demo__pic">${TODAY_DEMO_ICONS[t.icon]}<span class="t-demo__no" aria-hidden="true">${i + 1}</span></span>
                            <span class="t-demo__name">${t.title}</span>
                            <span class="t-demo__desc">${t.desc}</span>
                        </span>
                    `).join('')}
                </span>
                <span class="t-demo__note">加工はイメージです。効果の予測ではありません。</span>
            </a>
        `;
    },

    /**
     * ログインしていない人の最初の画面。
     * ・何が得られるかを1文で（がんばりたいことを選ぶと、まずやることが見つかる）
     * ・ログインなしでそのまま押せるボタンを2つ（何をがんばりたい？ start/ ／施術イメージ）
     *   5問の check/ は下の入口（startHtml）に置く。2026-12-22 りんくOK
     * ・りんくは小さく添えるだけ。EPバー・日付・あいさつは、ログインした人だけに出す。
     * ・料金・LINE・外部購入の言葉はここに置かない（アプリ版でもそのまま出る場所のため）
     */
    guestHeroHtml() {
        const ch = CHARACTERS.rink;
        return `
            <header class="t-hero t-hero--guest guest-only">
                <div class="t-fv">
                    <div class="t-fv__head">
                        <div class="t-fv__char">${characterPicture(getImagePath('rink', 'smileOpen', 0), { alt: ch.name, width: 76, extra: 'fetchpriority="high"' })}</div>
                        <div class="t-fv__copy">
                            <h1 class="t-fv__title">登録なしで、<br>1分から試せます</h1>
                            <p class="t-fv__lead">がんばりたいことを選ぶと、まずやることが見つかるよ。</p>
                        </div>
                    </div>
                    <a class="t-fv__cta" href="start/">
                        <span class="t-fv__cta-main">何をがんばりたい？ 1分チェック</span>
                        <span class="t-fv__cta-sub">美容・運動・睡眠・ファスティング・ログイン不要</span>
                    </a>
                    <a class="t-fv__cta t-fv__cta--sub" href="beauty-sim/">
                        <span class="t-fv__cta-main">自分の写真で施術イメージを見る</span>
                        <span class="t-fv__cta-sub">写真は端末の中だけ・ログイン不要</span>
                    </a>
                </div>
            </header>
        `;
    },

    /**
     * ログインのお願いは、試したあとに1行だけ（上のヘッダーにもログインがある）。
     * ログインなしで記録できる3日間（common.js yeGuestTrial）の残りに合わせて言い方を変える。
     */
    guestHtml() {
        const t = yeGuestTrial();
        const lead = t.ended
            ? 'ログインすると、記録をそのまま引き継いで続けられます'
            : t.started
                ? `ログインなしで記録できるのはあと${t.daysLeft}日。記録は端末の中だけ`
                : '3日間はログインなしで記録できます。記録は端末の中だけ';
        return `
            <p class="t-guest guest-only">
                <span class="t-guest__lead">${lead}</span>
                <button type="button" class="t-guest__login" id="today-guest-login">ログイン</button>
            </p>
        `;
    },

    sectionsHtml(st) {
        return `
            <h2 class="app-section-title">きろく</h2>
            <div class="t-secs">
                ${TODAY_SECTIONS.map(sec => `
                    <details class="t-sec" id="today-sec-${sec.id}" data-sec="${sec.id}">
                        <summary class="t-sec__sum">
                            <span class="t-sec__icon" aria-hidden="true">${sec.icon}</span>
                            <span class="t-sec__title">${sec.title}</span>
                            <span class="t-sec__status" data-sec-status="${sec.id}">${this.sectionStatus(sec.id, st)}</span>
                            <span class="t-sec__caret" aria-hidden="true"></span>
                        </summary>
                        <div class="t-sec__body"><div id="${sec.mount}"></div></div>
                    </details>
                `).join('')}
            </div>
        `;
    },

    /**
     * 1分チェック・ケア棚・料金表・施術イメージの入口。寄り道の下に埋もれて見つからなかったので、上に出す。
     * ・ログイン中: 1分チェック／ケア棚／プレミアム／施術イメージ（2×2）
     * ・未ログイン: 何をがんばりたい？と施術イメージは上の大きいボタンにあるので、ここは5問チェックと残りの入口
     * ・ログイン中は上に「何をがんばりたい？」（start/）の横長ボタンを1つ
     * ・アプリ: 料金の入口（プレミアム）は出さず、入門に差し替える
     */
    startHtml() {
        const app = yeIsAppShell();
        const check  = { href: 'check/', icon: 'check', title: '5問セルフケア', desc: '次にやることを1つ' };
        const shelf  = { href: 'shelf/', icon: 'shelf', title: 'わたしのケア棚', desc: '続けてる習慣' };
        const price  = { href: 'price/', icon: 'ticket', title: 'プレミアム', desc: '無料とのちがい' };
        const basics = { href: 'basics/what-is-exosome/', icon: 'book', title: 'エクソソームって何？', desc: '3分で読める入門' };
        const beauty = { href: 'beauty-sim/', icon: 'camera', title: '施術イメージ', desc: '写真は端末の中だけ' };
        const glossary = { href: 'glossary/', icon: 'book', title: '用語集', desc: 'ことばをやさしく' };
        const second = app ? basics : price;
        const guestFourth = app ? glossary : basics;
        const items = yeIsGuest() ? [check, shelf, second, guestFourth] : [check, shelf, second, beauty];
        // 何をがんばりたい？（start/）: 未ログインは上の大きいボタンにあるので、ログイン中だけここに出す
        const goal = yeIsGuest() ? '' : `
            <a class="t-fv__cta t-goal" href="start/">
                <span class="t-fv__cta-main">何をがんばりたい？ 1分チェック</span>
                <span class="t-fv__cta-sub">美容・運動・睡眠・ファスティングの仲間とつづける</span>
            </a>`;
        return `${goal}
            <nav class="t-start" aria-label="ここから試せること">
                ${items.map(t => `
                    <a class="t-start__item" href="${t.href}">
                        <span class="t-start__icon" aria-hidden="true">${TODAY_ICONS[t.icon]}</span>
                        <span class="t-start__title">${t.title}</span>
                        <span class="t-start__desc">${t.desc}</span>
                    </a>
                `).join('')}
            </nav>
        `;
    },

    exploreHtml() {
        const tiles = [
            { href: 'clock/',    icon: '🕐', title: '体内時計', desc: 'いまの体のモード' },
            { href: 'turnover/', icon: '🔄', title: '入れ替わりリング', desc: '体は入れ替え続けている' },
            { href: 'cinema/',   icon: '🎬', title: '細胞シアター', desc: '6幕で見る細胞の中' },
            { href: 'basics/what-is-exosome/', icon: '🧬', title: 'エクソソームって何？', desc: '3分で読める入門' },
            { href: 'glossary/', icon: '📖', title: '用語集', desc: 'ことばをやさしく' },
            { href: 'line/',     icon: '💬', title: 'たぬ姉に聞く', desc: 'LINEでおしゃべり' }
        ].filter((t) => !(t.href === 'line/' && yeIsAppShell())); // アプリ表示では LINE の導線を出さない
        return `
            <h2 class="app-section-title">ちょっと寄り道</h2>
            <div class="t-tiles">
                ${tiles.map(t => `
                    <a class="t-tile" href="${t.href}">
                        <span class="t-tile__icon" aria-hidden="true">${t.icon}</span>
                        <span class="t-tile__title">${t.title}</span>
                        <span class="t-tile__desc">${t.desc}</span>
                    </a>
                `).join('')}
            </div>
        `;
    },

    dailyWordHtml() {
        const q = getDailyWordOfDay();
        const ch = CHARACTERS[q.char];
        return `
            <section class="t-word" aria-label="今日のひとこと">
                <div class="t-word__chip">Today's Words<span class="t-word__topic">${q.topic}</span></div>
                <div class="t-word__body">
                    <span class="t-word__avatar">${characterPicture(getImagePath(q.char, 'smileOpen', 0), { alt: ch.name, width: 52, extra: 'loading="lazy"' })}</span>
                    <p class="t-word__text">${q.text}</p>
                </div>
                <div class="t-word__foot">
                    <span>— ${ch.name}より。一般的な情報です。効果や安全性を保証するものではありません。</span>
                    <button type="button" class="t-word__share" id="daily-share-btn">シェア</button>
                </div>
            </section>
        `;
    },

    downloadHtml() {
        if (window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform()) return '';
        // ホーム画面に置いたウェブアプリ・TWA で開いている人にも出さない（もう入っている）。
        if (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) return '';
        const APPLE = 'https://apps.apple.com/jp/app/id6775201794?ct=yukkuri_exosome_web_top&mt=8';
        const PLAY = 'https://play.google.com/store/apps/details?id=com.kimito.link.yukkuriexosome&referrer=utm_source%3Dyukkuri_exosome_web%26utm_medium%3Dtop%26utm_campaign%3Dweb_install';
        const ua = (navigator.userAgent || '');
        const isIOS = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
        const isAndroid = /Android/.test(ua);
        const appleBadge = `<a href="${APPLE}" target="_blank" rel="noopener" class="store-badge" aria-label="App Storeで入手"><img src="images/store-badges/apple-appstore-ja.svg" alt="App Storeで入手" loading="lazy"></a>`;
        const playBadge = `<a href="${PLAY}" target="_blank" rel="noopener" class="store-badge" aria-label="Google Playで手に入れよう"><img src="images/store-badges/google-play-ja-248.webp" alt="Google Playで手に入れよう" width="124" height="48" loading="lazy"></a>`;
        let badges, note;
        if (isIOS) { badges = appleBadge; note = ''; }
        else if (isAndroid) { badges = playBadge; note = ''; }
        else { badges = appleBadge + playBadge; note = '<p class="app-download__note">スマホで開くと、お使いの端末に合ったストアが表示されます</p>'; }
        return `
            <div class="app-download">
                <div class="app-download__chip">Download</div>
                <h2 class="app-download__title">アプリでもっとゆっくり</h2>
                <p class="app-download__lead">ホーム画面から1タップで開けます。基本無料。</p>
                <div class="app-download__badges">${badges}</div>
                ${note}
            </div>
        `;
    },

    /** 体内マップ（セルフケア＋ブースト）を描き直す */
    paintBodyMap(st) {
        const combined = new Set([...st.care, ...st.boost.activeRegions]);
        renderBodyMap('today-bodymap', combined, 0);
        if (st.boost.hasMito) this.paintMitochondria();
    },

    /** NMN をとった日は、マップに小さな光を足す（以前からの演出） */
    paintMitochondria() {
        const svg = document.querySelector('#today-bodymap .bodymap');
        if (!svg) return;
        const ns = 'http://www.w3.org/2000/svg';
        const group = document.createElementNS(ns, 'g');
        group.setAttribute('class', 'bodymap__mitochondria-group');
        const positions = [
            [60, 60], [140, 60], [80, 120], [120, 120], [70, 140], [130, 140], [90, 170], [110, 170],
            [60, 200], [140, 200], [80, 230], [120, 230], [76, 260], [124, 260], [80, 290], [120, 290],
            [100, 110], [100, 145], [50, 180], [150, 180]
        ];
        positions.forEach((pos, i) => {
            const star = document.createElementNS(ns, 'circle');
            star.setAttribute('cx', pos[0]);
            star.setAttribute('cy', pos[1]);
            star.setAttribute('r', 1.6);
            star.setAttribute('class', 'bodymap__star is-active');
            star.style.animationDelay = (i * 0.18) + 's';
            group.appendChild(star);
        });
        svg.appendChild(group);
    },

    /** 記録が変わったあと、上の3つ・おすすめ・行の一言だけを描き直す（開いている行は触らない） */
    refresh() {
        const st = this.readState();
        const steps = document.getElementById('today-steps');
        if (steps) steps.innerHTML = this.stepsHtml(st);
        const now = document.getElementById('today-now');
        if (now) now.innerHTML = this.nowHtml(st);
        const lv = document.getElementById('today-lv');
        if (lv) lv.innerHTML = this.longevityStripHtml(st);
        TODAY_SECTIONS.forEach(sec => {
            const el = document.querySelector(`[data-sec-status="${sec.id}"]`);
            if (el) el.textContent = this.sectionStatus(sec.id, st);
        });
        return st;
    },

    /** からだに合図（セルフケア項目）をホームから直接つける */
    toggleCare(id) {
        // 3日間が終わったゲストは書けない。ログインを開くだけにする
        // （saveTodayData まで進むと、保存されていないのに「+10 EP」と出てしまう）。
        if (!yeCanRecord({ start: true })) {
            // 3日間が終わったゲスト: 押したものはタブの中に預け、ログインして戻ったら replayPendingCare がつける。
            if (typeof yePendingWrites !== 'undefined') yePendingWrites.holdAction('today-care', id);
            if (typeof yeTrialEndedNotice === 'function') yeTrialEndedNotice();
            if (typeof YEAuth !== 'undefined' && YEAuth.openSignIn) YEAuth.openSignIn().catch(() => {});
            return;
        }
        // ★selfcare.js の保存処理をそのまま使う（EP・達成日・履歴の扱いを2か所に書かない）。
        checkedItems = new Set(loadTodayData());
        if (checkedItems.has(id)) checkedItems.delete(id);
        else checkedItems.add(id);
        saveTodayData();

        const st = this.refresh();
        this.paintBodyMap(st);
        const care = document.getElementById('today-care');
        if (care) care.innerHTML = this.careChipsHtml(st);
    },

    /**
     * ログイン前に押した「からだに合図」を、ログイン後にふだんの保存処理でつける。
     * ★つけるだけ。すでについている項目は触らない（toggle で外してしまわない）。
     */
    replayPendingCare() {
        if (yeIsGuest() || typeof yePendingWrites === 'undefined') return;
        const ids = yePendingWrites.takeActions('today-care').filter(id => typeof id === 'string');
        if (!ids.length) return;
        checkedItems = new Set(loadTodayData());
        const add = ids.filter(id => !checkedItems.has(id));
        if (!add.length) return;
        add.forEach(id => checkedItems.add(id));
        saveTodayData();
        const st = this.refresh();
        this.paintBodyMap(st);
        const care = document.getElementById('today-care');
        if (care) care.innerHTML = this.careChipsHtml(st);
        yePendingWrites.notice();
    },

    openSection(id, scroll) {
        const el = document.getElementById(`today-sec-${id}`);
        if (!el) return;
        el.open = true;
        if (scroll !== false && el.scrollIntoView) {
            el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
    },

    render() {
        const root = document.getElementById('today-screen');
        if (!root) return;
        // 外枠（ヘッダー・タブ）を先に出す。この中で今日のチェックインが済むので、
        // 下の「直近14日」に今日が入る。
        injectAppShell('today', 0);

        // 累計の利用日数（Garden のバッジが読む）。以前のホームと同じ数え方。
        if (yeCanRecord()) {
            const today = getTodayKey();
            if (YEStorage.get('app_last_active', null) === today && YEStorage.get('app_total_days_counted', null) !== today) {
                YEStorage.set('app_total_days', YEStorage.get('app_total_days', 0) + 1);
                YEStorage.set('app_total_days_counted', today);
            }
        }

        const st = this.readState();

        root.innerHTML = `
            <div class="app-screen t-screen">
                ${this.heroHtml(st)}
                ${yeIsGuest() ? this.guestDemoHtml() : `<div id="today-lv">${this.longevityStripHtml(st)}</div>`}
                ${this.startHtml()}
                ${this.guestHtml()}
                <div id="today-steps">${this.stepsHtml(st)}</div>
                <div id="today-now">${this.nowHtml(st)}</div>

                <div id="today-bodymap"></div>
                <div id="today-care">${this.careChipsHtml(st)}</div>

                ${this.dailyWordHtml()}
                ${this.sectionsHtml(st)}
                ${this.exploreHtml()}
                ${this.downloadHtml()}

                <!-- 姉妹アプリへの入口（全アプリ共通の部品 js/kimito-sibling-apps.js）。アプリの中では、その OS のストアのページを開く。 -->
                <div class="t-sibling-apps" data-kimito-sibling-apps data-kimito-self="exosome" style="margin-top:16px"></div>

                ${yeIsAppShell() ? '' : `<!-- LINE公式アカウント導線 -->
                <div class="line-connect" id="line-add-qr">
                    <div class="line-connect__chip">LINE公式アカウント</div>
                    <h2 class="line-connect__title">ゆっくり3人組と、LINEでもつながれます</h2>
                    <p class="line-connect__lead">友だち追加は無料です。スマホではボタンからLINEアプリの友だち追加が開きます。iPadやパソコンでは、下のQRコードをスマホのLINEで読み取ってください。</p>
                    <div class="line-connect__body">
                        <img src="images/line/line-qr.png" alt="LINE公式アカウント友だち追加QRコード" class="line-connect__qr" loading="lazy">
                        <a href="#line-add-qr" class="line-connect__cta" data-line-add data-line-href="https://lin.ee/zMVlevv">
                            <span>LINEで友だち追加する</span>
                        </a>
                    </div>
                    <p class="line-connect__note">iPadやパソコンでボタンを押すと、このQRコードまで移るだけです。LINEアプリが無い端末でも、スマホのLINEで読み取って追加できます。</p>
                </div>`}

                <div class="t-foot-logo">
                    <a href="https://kimito-link.com/" target="_blank" rel="noopener">
                        <img src="images/kimito-link-logo/logo_kimito-link_RGB_color-160.webp" alt="Kimito-Link" width="43" height="32" loading="lazy">
                    </a>
                </div>
            </div>
        `;

        this.paintBodyMap(st);
        this.bind(root);
        if (window.KimitoSiblingApps) window.KimitoSiblingApps.render();

        // 写真の枚数（IndexedDB）はあとから入れる
        if (typeof getAllPhotos === 'function') {
            getAllPhotos().then((list) => {
                this.photoCount = (list || []).length;
                const el = document.querySelector('[data-sec-status="photo"]');
                if (el) el.textContent = this.sectionStatus('photo', st);
            }).catch(() => {});
        }

        // 医師紹介コードで来た人への歓迎バー（初回のみ）。「今週の手ごたえ」の行の前に入る。
        if (typeof RefPartner !== 'undefined' && RefPartner.showWelcomeOnce) RefPartner.showWelcomeOnce();

        if (typeof upgradeLineAddLinks === 'function') upgradeLineAddLinks();
        if (typeof autoShowOnboardingIfNeeded === 'function') autoShowOnboardingIfNeeded(0);

        // #today-sec-sleep のようなリンクで来たら、その行を開く
        const m = /^#today-sec-([a-z]+)$/.exec(location.hash || '');
        if (m) this.openSection(m[1]);
    },

    bind(root) {
        const rendered = new Set();

        // きろくの行: 開いたときに1回だけ中身を描く
        root.querySelectorAll('details.t-sec').forEach((el) => {
            el.addEventListener('toggle', () => {
                const id = el.getAttribute('data-sec');
                if (!el.open || rendered.has(id)) return;
                rendered.add(id);
                const sec = TODAY_SECTIONS.find(s => s.id === id);
                if (sec) sec.render();
            });
        });

        root.addEventListener('click', (e) => {
            const t = e.target instanceof Element ? e.target : null;
            if (!t) return;

            // からだに合図（チップ／マップの点）
            const chip = t.closest('[data-care]');
            if (chip) {
                this.toggleCare(chip.getAttribute('data-care'));
                return;
            }
            const point = t.closest('#today-bodymap .charmap__point');
            if (point) {
                const region = BODY_REGIONS.find(r => r.id === point.getAttribute('data-id'));
                if (region) this.toggleCare(region.careId);
                return;
            }

            // 「からだに合図を送る」→ マップまで移る
            const toMap = t.closest('a[href="#today-bodymap"]');
            if (toMap) {
                e.preventDefault();
                const map = document.getElementById('today-bodymap');
                if (map) map.scrollIntoView({ behavior: 'smooth', block: 'start' });
                return;
            }

            // いまのおすすめ → きろくの行を開く
            const open = t.closest('[data-open-section]');
            if (open) {
                e.preventDefault();
                this.openSection(open.getAttribute('data-open-section'));
                return;
            }

            // 紹介バーの「ロンジェビティ・スコア」→ 行を開いてから見せる
            if (t.closest('.refpartner-welcome__go')) {
                this.openSection('longevity', false);
                return;
            }

            if (t.closest('#today-guest-login')) {
                if (typeof YEAuth !== 'undefined' && YEAuth.openSignIn) {
                    YEAuth.openSignIn().catch(() => App.showToast('ログインを開けませんでした。時間をおいて試してください', '⚠️', 3000));
                }
                return;
            }

            if (t.closest('#daily-share-btn')) {
                const q = getDailyWordOfDay();
                const txt = `【今日のひとこと】\n\n${q.text}\n\n— ${CHARACTERS[q.char].name}（ゆっくりエクソソーム）\n\nhttps://exosome.kimito.link/`;
                if (navigator.share) navigator.share({ text: txt }).catch(() => {});
                else yeCopyText(txt).then((ok) => {
                    if (ok) App.showToast('コピーしました', '📋', 1800);
                    // コピーできない環境では、文を出して手で写してもらう
                    else window.prompt('コピーできなかったので、この文を選んでコピーしてください', txt);
                });
                return;
            }
        });

        // きろくの中で何か入力されたら、上の3つ・おすすめ・行の一言を合わせる
        const secs = root.querySelector('.t-secs');
        if (secs) {
            // ★capture で聞く。肌・疲労のボタンは stopPropagation するので、
            //   ふつうの（bubble の）リスナーには届かない。
            const sync = () => setTimeout(() => {
                this.refresh();
                if (typeof getAllPhotos === 'function') {
                    getAllPhotos().then((list) => {
                        this.photoCount = (list || []).length;
                        const el = document.querySelector('[data-sec-status="photo"]');
                        if (el) el.textContent = this.photoCount ? `${this.photoCount}枚` : '';
                    }).catch(() => {});
                }
            }, 80);
            secs.addEventListener('click', sync, true);
            secs.addEventListener('change', sync, true);
        }

        // 別のタブで記録して戻ってきたとき（クイズ・ひとこと・ブースト）にも合わせる
        document.addEventListener('visibilitychange', () => {
            if (document.visibilityState === 'visible') {
                const st = this.refresh();
                this.paintBodyMap(st);
                const care = document.getElementById('today-care');
                if (care) care.innerHTML = this.careChipsHtml(st);
            }
        });
        window.addEventListener('pageshow', (ev) => {
            if (ev.persisted) {
                const st = this.refresh();
                this.paintBodyMap(st);
            }
        });
    }
};

if (typeof document !== 'undefined') {
    document.addEventListener('DOMContentLoaded', () => {
        TodayScreen.render();
        TodayScreen.replayPendingCare();
    });
}
