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
            id: 'beauty', name: '美容', lead: '肌や見た目のケア',
            tag: '#美容垢さんと繋がりたい',
            questions: [
                { q: '日焼け止めは、毎日ぬっている？', a: ['ほとんどぬらない', '出かける日だけ', '毎日ぬる'] },
                { q: '気になるところを、先生に相談したことはある？', a: ['ない', '調べたことはある', '相談したことがある'] }
            ],
            tips: [
                '日焼け止めを毎日ぬってみよう。毎日ぬった人たちのほうが、4年半後の肌の光による老化の進み方がゆるやかだった、という比較試験があるのだ。',
                '日焼け止めはもう習慣になってるね。気になるところは、施術イメージで「こうなったら…」を見てから先生に聞くと話しやすいのだ。'
            ],
            entry: { href: '../beauty-sim/', text: '施術イメージを見てみる（写真は端末の中だけ）' }
        },
        {
            id: 'move', name: '運動・歩く', lead: '歩数や体を動かす習慣',
            tag: '#ダイエット垢さんと繋がりたい',
            questions: [
                { q: '1日にどれくらい歩く？', a: ['3,000歩より少ない', '3,000〜8,000歩くらい', '8,000歩より多い'] },
                { q: '息がはずむくらいの運動は、週に1回以上ある？', a: ['ない', 'たまにある', '毎週ある'] }
            ],
            tips: [
                'まずは今日の歩数を記録してみよう。歩数が多い人ほど亡くなるリスクが低い傾向が、たくさんの研究をまとめた分析で報告されているのだ（関連の報告）。',
                'いいペースなのだ。仲間とランキングで見せ合うと、続けやすくなるのだ。'
            ],
            entry: { href: 'https://kimito.link/dashboard/longevity/ranking/', text: '歩数ランキングに参加する（kimito.link）', ext: true }
        },
        {
            id: 'sleep', name: '睡眠', lead: 'よく眠る習慣',
            tag: '#早寝早起き',
            questions: [
                { q: 'ふだん、何時間くらい眠れている？', a: ['6時間より少ない', '6〜7時間くらい', '7時間以上'] },
                { q: '寝る時間は、だいたい同じ？', a: ['日によってバラバラ', 'ときどきずれる', 'だいたい同じ'] }
            ],
            tips: [
                'まずは7時間眠れた日を数えてみよう。寝不足が続くと、満腹のサインが下がって空腹のサインが上がり、次の日に食べすぎやすくなることが分かっているのだ。',
                'よく眠れてるね。7時間眠れた日の数は、kimito.link のランキングで仲間と見せ合えるのだ。'
            ],
            entry: { href: '../', text: 'このアプリで睡眠を記録する' }
        },
        {
            id: 'fast', name: 'ファスティング', lead: '空腹の時間を意識する',
            tag: '#ダイエット垢さんと繋がりたい',
            questions: [
                { q: '空腹の時間を意識したことはある？', a: ['はじめて', 'ときどき', '続けている'] },
                { q: '持病や、毎日飲んでいる薬はある？', a: ['ある', 'わからない', 'ない'], safety: true }
            ],
            tips: [
                '記録した日を数えるところから始めよう。長さを競うものじゃないのだ。空腹の時間とオートファジーの話は、多くがまだ動物の研究の段階なのだ。',
                '続けてるね。ランキングは「記録した日数」だけで、何時間がんばったかは競わないのだ。'
            ],
            entry: { href: 'https://kimito.link/dashboard/longevity/ranking/', text: '記録した日を数える（kimito.link）', ext: true }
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
            var n = document.createElement('span'); n.className = 'st-goal__name'; n.textContent = g.name + 'をがんばりたい';
            var l = document.createElement('span'); l.className = 'st-goal__lead'; l.textContent = g.lead;
            b.appendChild(n); b.appendChild(l);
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
            var h = document.createElement('h3'); h.className = 'st-result__name';
            h.textContent = g.name;
            var badge = document.createElement('span'); badge.className = 'st-result__badge';
            badge.textContent = going ? 'つづけてる' : 'はじめの一歩';
            h.appendChild(badge);
            var p = document.createElement('p'); p.className = 'st-result__tip'; p.textContent = g.tips[going ? 1 : 0];
            card.appendChild(h); card.appendChild(p);
            if (needsDoctor) {
                var w = document.createElement('p'); w.className = 'st-result__warn';
                w.textContent = '持病や薬があるときは、空腹の時間をつくる前に先生に相談してね。';
                card.appendChild(w);
            }
            var a = document.createElement('a'); a.className = 'st-result__link';
            a.href = g.entry.href; a.textContent = g.entry.text;
            if (g.entry.ext) {
                a.target = '_blank'; a.rel = 'noopener'; a.setAttribute('data-ref-link', '');
                if (typeof RefPartner !== 'undefined' && RefPartner.getKimitoUrlWithRef) a.href = RefPartner.getKimitoUrlWithRef(g.entry.href);
            }
            card.appendChild(a);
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
        return names + 'をがんばりたい！一緒に続ける仲間をさがしています\n' + tags.slice(0, 2).join(' ');
    }

    function renderShare() {
        var text = shareText();
        $('st-share-lead').textContent = '美容垢・ダイエット垢みたいに、同じ目標の人とつながると続けやすいのだ。シェアする文はXで自由に書き換えられるのだ。';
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
            $('st-guide').textContent = 'おつかれさま！「まずはこれ」をひとつだけやってみて、同じ目標の仲間とつながるのだ。';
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
