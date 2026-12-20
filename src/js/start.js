/**
 * 何をがんばりたい？ 1分チェック（試作）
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

    function renderShare() {
        var text = shareText();
        $('st-share-preview').textContent = text;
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
