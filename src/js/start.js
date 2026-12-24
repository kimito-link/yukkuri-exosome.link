/**
 * 何をがんばりたい？ 1分チェック
 *
 * ★入口を「施術」ではなく「がんばりたいこと」から始める。施術は美容を選んだ人への選択肢のひとつ。
 * ★答えはこの画面のメモリの中だけで使う。送信しない・localStorage にも保存しない。
 * ★結果は「まずはこれ」という習慣の提案で、健康や病気の判定はしない。
 *   書き方は .claude/skills/longevity（言えることは強く、言えないことは言わない）。
 *   ファスティングは長さを競わせない。食事を減らす方向の助言はしない。
 */
(function () {
    'use strict';

    var SHARE_URL = 'https://exosome.kimito.link/start/';

    // 選択肢の値: 0=まだ / 1=ときどき / 2=できてる
    var GOALS = [
        {
            id: 'beauty', char: '../images/characters/tanunee/tanuki-yukkuri-smile-mouth-open-360.webp', charName: 'たぬ姉', icon: '<path d="M12 3l1.8 4.6L18.5 9l-4.7 1.4L12 15l-1.8-4.6L5.5 9l4.7-1.4z"/><path d="M18.5 15l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z"/>', name: '美容', tag: '#美容垢さんと繋がりたい',
            questions: [
                { q: '日焼け止めは毎日？', a: ['ぬらない', 'ときどき', '毎日'] },
                { q: '先生に相談したことは？', a: ['ない', '調べた', 'ある'] }
            ],
            tips: ['日焼け止めを毎日ぬる', '施術イメージで「こうなったら」を見る'],
            entry: { href: '../beauty-sim/', text: '施術イメージを見る' }
        },
        {
            id: 'move', char: '../images/characters/konta/kitsune-yukkuri-smile-mouth-open-360.webp', charName: 'こん太', icon: '<path d="M4 16c2 0 3-1 4-3l2-4 4 2 2 4h3a2 2 0 0 1 0 4H5a1 1 0 0 1-1-1z"/><path d="M10 9l1-3"/>', name: '運動', tag: '#ダイエット垢さんと繋がりたい',
            questions: [
                { q: '1日の歩数は？', a: ['3千歩未満', '3千〜8千', '8千歩以上'] },
                { q: '息がはずむ運動は？', a: ['しない', 'たまに', '毎週'] }
            ],
            tips: ['今日の歩数を記録する', '歩数ランキングで仲間と見せ合う'],
            entry: { href: 'https://kimito.link/dashboard/longevity/ranking/', text: '歩数ランキング', ext: true }
        },
        {
            id: 'sleep', char: '../images/characters/link/link-yukkuri-half-eyes-mouth-closed-360.webp', charName: 'りんく', icon: '<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>', name: '睡眠', tag: '#早寝早起き',
            questions: [
                { q: 'ふだんの睡眠は？', a: ['6時間未満', '6〜7時間', '7時間以上'] },
                { q: '寝る時間は同じ？', a: ['バラバラ', 'ときどき', 'だいたい'] }
            ],
            tips: ['7時間眠れた日を数える', '睡眠ランキングで仲間と見せ合う'],
            entry: { href: '../', text: '睡眠を記録する' }
        },
        {
            id: 'fast', char: '../images/characters/link/link-yukkuri-smile-mouth-open-360.webp', charName: 'りんく', icon: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l3 2"/><path d="M9 3h6"/>', name: 'ファスティング', tag: '#ダイエット垢さんと繋がりたい',
            questions: [
                { q: '空腹の時間を意識してる？', a: ['はじめて', 'ときどき', '続けてる'] },
                { q: '持病や毎日の薬は？', a: ['ある', 'わからない', 'ない'], safety: true }
            ],
            tips: ['記録した日を数える（長さは競わない）', '記録した日を仲間と見せ合う'],
            entry: { href: 'https://kimito.link/dashboard/longevity/ranking/', text: '記録した日を数える', ext: true }
        }
    ];

    var state = { goals: [], answers: {} };

    function $(id) { return document.getElementById(id); }

    function showStep(step) {
        document.querySelectorAll('[data-st-step]').forEach(function (el) {
            el.hidden = el.getAttribute('data-st-step') !== step;
        });
        var first = document.querySelector('[data-st-step="' + step + '"]');
        if (first && first.scrollIntoView) first.scrollIntoView({ block: 'start' });
    }

    function goalById(id) {
        for (var i = 0; i < GOALS.length; i++) if (GOALS[i].id === id) return GOALS[i];
        return null;
    }

    function renderGoals() {
        var box = $('st-goals');
        GOALS.forEach(function (g) {
            var b = document.createElement('button');
            b.type = 'button';
            b.className = 'st-goal';
            b.setAttribute('aria-pressed', 'false');
            b.setAttribute('data-st-goal', g.id);
            var img = document.createElement('img');
            img.className = 'st-goal__char'; img.src = g.char; img.alt = ''; img.width = 64; img.height = 64; img.loading = 'lazy';
            var ic = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
            ic.setAttribute('viewBox', '0 0 24 24'); ic.setAttribute('class', 'st-goal__icon'); ic.setAttribute('aria-hidden', 'true');
            ic.innerHTML = g.icon;
            var n = document.createElement('span'); n.className = 'st-goal__name'; n.textContent = g.name;
            b.appendChild(img); b.appendChild(ic); b.appendChild(n);
            b.addEventListener('click', function () {
                var i = state.goals.indexOf(g.id);
                if (i === -1) state.goals.push(g.id); else state.goals.splice(i, 1);
                b.setAttribute('aria-pressed', i === -1 ? 'true' : 'false');
                $('st-to-check').disabled = !state.goals.length;
            });
            box.appendChild(b);
        });
    }

    function questionKeys() {
        var keys = [];
        GOALS.forEach(function (g) {
            if (state.goals.indexOf(g.id) === -1) return;
            g.questions.forEach(function (q, qi) { keys.push(g.id + ':' + qi); });
        });
        return keys;
    }

    function updateResultButton() {
        var ok = questionKeys().every(function (k) { return k in state.answers; });
        $('st-to-result').disabled = !ok;
    }

    function renderQuestions() {
        var box = $('st-questions');
        box.innerHTML = '';
        GOALS.forEach(function (g) {
            if (state.goals.indexOf(g.id) === -1) return;
            var h = document.createElement('h3'); h.className = 'st-q__goal'; h.textContent = g.name;
            box.appendChild(h);
            g.questions.forEach(function (q, qi) {
                var key = g.id + ':' + qi;
                var fs = document.createElement('fieldset'); fs.className = 'st-q';
                var lg = document.createElement('legend'); lg.textContent = q.q; fs.appendChild(lg);
                var row = document.createElement('div'); row.className = 'st-q__choices';
                q.a.forEach(function (label, ai) {
                    var b = document.createElement('button');
                    b.type = 'button'; b.className = 'st-choice'; b.textContent = label;
                    b.setAttribute('aria-pressed', state.answers[key] === ai ? 'true' : 'false');
                    b.addEventListener('click', function () {
                        state.answers[key] = ai;
                        row.querySelectorAll('.st-choice').forEach(function (x) { x.setAttribute('aria-pressed', x === b ? 'true' : 'false'); });
                        updateResultButton();
                    });
                    row.appendChild(b);
                });
                fs.appendChild(row);
                box.appendChild(fs);
            });
        });
        updateResultButton();
    }

    function chosenGoals() {
        return GOALS.filter(function (g) { return state.goals.indexOf(g.id) !== -1; });
    }

    function renderResults() {
        var box = $('st-results');
        box.innerHTML = '';
        chosenGoals().forEach(function (g) {
            // 習慣の質問（safety 以外）の合計で「まずはこれ」を選ぶ。判定ではなく次の一歩の出し分け。
            var sum = 0, n = 0, needsDoctor = false;
            g.questions.forEach(function (q, qi) {
                var v = state.answers[g.id + ':' + qi];
                if (q.safety) { if (v !== 2) needsDoctor = true; return; }
                sum += v; n++;
            });
            var going = n && sum / n >= 1.5;
            var card = document.createElement('div'); card.className = 'st-result';
            var face = document.createElement('img');
            face.className = 'st-result__char'; face.src = g.char; face.alt = g.charName; face.width = 56; face.height = 56;
            var body = document.createElement('div'); body.className = 'st-result__body';
            var h = document.createElement('p'); h.className = 'st-result__name';
            h.textContent = g.name;
            var badge = document.createElement('span'); badge.className = 'st-result__badge';
            badge.textContent = going ? 'つづけてる' : 'はじめの一歩';
            h.appendChild(badge);
            var p = document.createElement('p'); p.className = 'st-result__tip'; p.textContent = g.tips[going ? 1 : 0];
            body.appendChild(h); body.appendChild(p);
            card.appendChild(face); card.appendChild(body);
            if (needsDoctor) {
                var w = document.createElement('p'); w.className = 'st-result__warn';
                w.textContent = '始める前に先生に相談してね';
                body.appendChild(w);
            }
            var a = document.createElement('a'); a.className = 'st-result__link';
            a.href = g.entry.href; a.textContent = g.entry.text;
            if (g.entry.ext) {
                a.target = '_blank'; a.rel = 'noopener'; a.setAttribute('data-ref-link', '');
                if (typeof RefPartner !== 'undefined' && RefPartner.getKimitoUrlWithRef) a.href = RefPartner.getKimitoUrlWithRef(g.entry.href);
            }
            body.appendChild(a);
            box.appendChild(card);
        });
        renderShare();
    }

    function shareText() {
        var goals = chosenGoals();
        var names = goals.map(function (g) { return g.name; }).join('・');
        var tags = [];
        goals.forEach(function (g) { if (tags.indexOf(g.tag) === -1) tags.push(g.tag); });
        // つながり用のタグ（〜と繋がりたい）を先に。多すぎると読まれないので2つまで。
        tags.sort(function (a, b) { return (b.indexOf('繋がりたい') !== -1) - (a.indexOf('繋がりたい') !== -1); });
        return names + 'がんばりたい！仲間募集中\n' + tags.slice(0, 2).join(' ');
    }


    // ---------- タイムラインのイメージ ----------
    // 1件目は本人がシェアする文そのもの。2件目からはゆっくり3人の【デモ】（りんく 2026-12-23「架空の @ID を出さない。
    // 見本にはゆっくり3人を使い【デモ】と付ける」）。@ID は3人の本物の X（kimito.link にページがある）。
    var C = '../images/characters/';
    var SAMPLE_POSTS = [
        { who: 'こん太', handle: '@yukkurikonta', img: C + 'konta/kitsune-yukkuri-smile-mouth-open-360.webp',
          text: '今日はエレベーターより階段にしたぞ！ #ダイエット垢さんと繋がりたい', cardLabel: '今日あるいた', cardNum: '8,432', cardUnit: '歩' },
        { who: 'りんく', handle: '@yukkurilink', img: C + 'link/link-yukkuri-half-eyes-mouth-closed-360.webp',
          text: '寝る前はスマホを置く作戦、続いてるのだ #早寝早起き', cardLabel: '今月、7時間眠れた日', cardNum: '12', cardUnit: '日' },
        { who: 'たぬ姉', handle: '@yukkuritanunee', img: C + 'tanunee/tanuki-yukkuri-smile-mouth-open-360.webp',
          text: '記録をつけてるだけで続くのよね #美容垢さんと繋がりたい', cardLabel: 'ファスティング', cardNum: '記録14', cardUnit: '日目' }
    ];

    function el(tag, cls, text) {
        var e = document.createElement(tag);
        if (cls) e.className = cls;
        if (text != null) e.textContent = text;
        return e;
    }

    function post(o) {
        var art = el('article', 'st-post' + (o.mine ? ' st-post--mine' : ''));
        var av = o.img ? el('img', 'st-post__av') : el('span', 'st-post__av st-post__av--me', 'あなた');
        if (o.img) { av.src = o.img; av.alt = ''; av.width = 40; av.height = 40; }
        var main = el('div', 'st-post__main');
        var head = el('p', 'st-post__head');
        // ★人の表示（りんく 2026-12-23）: 見本の3人は名前・@ID・フォロワー未取得をまとめて、押すと kimito.link のページ。
        var who = head;
        if (o.handle && !o.mine) {
            who = el('a', 'st-post__person');
            who.href = 'https://kimito.link/' + o.handle.replace(/^@/, '') + '/';
            who.target = '_blank';
            who.rel = 'noopener';
            head.appendChild(who);
        }
        who.appendChild(el('strong', null, o.who));
        if (o.handle) who.appendChild(el('span', 'st-post__handle', ' ' + o.handle));
        if (o.handle && !o.mine) who.appendChild(el('span', 'st-post__handle', 'フォロワー未取得'));
        if (!o.mine) head.appendChild(el('span', 'st-post__tag', '【デモ】'));
        main.appendChild(head);
        main.appendChild(el('p', 'st-post__text', o.text));
        var card = el('div', 'st-post__card');
        if (o.cardNum) {
            card.appendChild(el('span', 'st-post__card-label', o.cardLabel));
            var num = el('span', 'st-post__card-num', o.cardNum);
            num.appendChild(el('small', null, o.cardUnit));
            card.appendChild(num);
            card.appendChild(el('span', 'st-post__card-foot', '同じ習慣の仲間とすれちがい ・ kimito.link'));
        } else {
            card.classList.add('st-post__card--link');
            card.appendChild(el('span', 'st-post__card-label', 'exosome.kimito.link'));
            card.appendChild(el('span', 'st-post__card-title', '何をがんばりたい？ 1分チェック'));
        }
        main.appendChild(card);
        art.appendChild(av); art.appendChild(main);
        return art;
    }

    function renderTimeline(text) {
        var box = $('st-tl');
        if (!box) return;
        box.innerHTML = '';
        // ★本人の行は @ID を作らない（架空の @ID を出さない。ログイン前なので本物の @ID も分からない）。
        box.appendChild(post({ mine: true, who: 'あなた', handle: '', text: text }));
        var tags = chosenGoals().map(function (g) { return g.tag; });
        SAMPLE_POSTS.filter(function (p) { return tags.some(function (t) { return p.text.indexOf(t) !== -1; }); })
            .concat(SAMPLE_POSTS).filter(function (p, i, a) { return a.indexOf(p) === i; })
            .slice(0, 3).forEach(function (p) { box.appendChild(post(p)); });
    }


    // ---------- ランキングのイメージ【デモ】（ゆっくり3人。本物の人数・順位には混ぜない） ----------
    // 睡眠は「7時間眠れた日数」で競う（長さ勝負にしない）。ファスティングは競わせないので出さない。
    var DEMO_PEOPLE = { 'りんく': { id: 'yukkurilink' }, 'こん太': { id: 'yukkurikonta' }, 'たぬ姉': { id: 'yukkuritanunee' } };
    var RANKS = {
        move: { label: '今月の歩数ランキング【デモ】', unit: '歩', rows: [['こん太', 'konta/kitsune-yukkuri-smile-mouth-open-360.webp', '182,410'], ['りんく', 'link/link-yukkuri-smile-mouth-open-360.webp', '165,300'], ['たぬ姉', 'tanunee/tanuki-yukkuri-smile-mouth-open-360.webp', '141,020']] },
        sleep: { label: '今月、7時間眠れた日ランキング【デモ】', unit: '日', rows: [['たぬ姉', 'tanunee/tanuki-yukkuri-smile-mouth-open-360.webp', '18'], ['りんく', 'link/link-yukkuri-half-eyes-mouth-closed-360.webp', '15'], ['こん太', 'konta/kitsune-yukkuri-smile-mouth-open-360.webp', '11']] }
    };

    function renderRanking() {
        var box = $('st-rank');
        if (!box) return;
        var key = state.goals.indexOf('sleep') !== -1 && state.goals.indexOf('move') === -1 ? 'sleep' : 'move';
        var r = RANKS[key];
        $('st-rank-label').textContent = r.label;
        box.innerHTML = '';
        r.rows.forEach(function (row, i) {
            var li = el('li', 'st-rank__row');
            li.appendChild(el('span', 'st-rank__no', String(i + 1)));
            // ★人の表示（アイコン・名前・@ID・フォロワー数）。押すとその人の kimito.link のページ。デモなのでフォロワー数は測っていない。
            var who = DEMO_PEOPLE[row[0]];
            var person = el('a', 'st-rank__person');
            person.href = 'https://kimito.link/' + who.id + '/';
            person.target = '_blank';
            person.rel = 'noopener';
            var img = el('img', 'st-rank__av'); img.src = C + row[1]; img.alt = ''; img.width = 32; img.height = 32;
            person.appendChild(img);
            var names = el('span', 'st-rank__name', row[0]);
            names.appendChild(el('small', 'st-rank__handle', '@' + who.id));
            names.appendChild(el('small', 'st-rank__handle', 'フォロワー未取得'));
            person.appendChild(names);
            li.appendChild(person);
            // 押せると見て分かるように、行の右に「›」（kimito.link の歩くランキングと同じ）
            person.appendChild(el('span', 'st-rank__go', '›'));
            var v = el('span', 'st-rank__val', row[2]); v.appendChild(el('small', null, r.unit));
            li.appendChild(v);
            box.appendChild(li);
        });
        var me = el('li', 'st-rank__row st-rank__row--me');
        me.appendChild(el('span', 'st-rank__no', '?'));
        me.appendChild(el('span', 'st-rank__av st-post__av--me', 'あなた'));
        me.appendChild(el('span', 'st-rank__name', 'ここにあなたが入るのだ'));
        box.appendChild(me);
    }

    function renderShare() {
        var text = shareText();
        renderTimeline(text);
        renderRanking();
        $('st-share-x').href = 'https://x.com/intent/post?text=' + encodeURIComponent(text) + '&url=' + encodeURIComponent(SHARE_URL);
        var rank = document.querySelector('.st-share [data-ref-link]');
        if (rank && typeof RefPartner !== 'undefined' && RefPartner.getKimitoUrlWithRef) rank.href = RefPartner.getKimitoUrlWithRef('https://kimito.link/dashboard/longevity/ranking/');
    }

    function init() {
        if (!$('st-goals')) return;
        renderGoals();
        $('st-to-check').addEventListener('click', function () { renderQuestions(); showStep('check'); });
        $('st-back').addEventListener('click', function () { showStep('goal'); });
        $('st-to-result').addEventListener('click', function () {
            renderResults(); showStep('result');
            $('st-guide').textContent = 'ひとつだけやってみるのだ！';
        });
        $('st-restart').addEventListener('click', function () {
            state = { goals: [], answers: {} };
            document.querySelectorAll('[data-st-goal]').forEach(function (b) { b.setAttribute('aria-pressed', 'false'); });
            $('st-to-check').disabled = true;
            showStep('goal');
        });
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
