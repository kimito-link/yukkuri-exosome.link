/**
 * シリーズの仲間をさがす（X 風のアカウント検索）
 *
 * ★打つ前: 「最近の検索」（最近見た人＝写真・表示名・@ID、最近の検索語、消す）。履歴はこの端末だけ。
 * ★打っている途中: 写真・表示名・@ID の候補。
 * ★候補の出どころは無料のものだけ。有料の X Search は呼ばない。
 *   1. この端末で最近見た人
 *   2. このアプリが見本に使っているシリーズの3人（ゆっくり3人）
 *   3. kimito.link の公開ページがある人（打った @ID とちょうど同じ人。同じ場所の /api/kimito-public-person が公開ページだけ読む）
 * ★公開ページが無いと分かった人は出さない（本人が公開を選んでいない人を公開画面に出さない）。
 * ★押した先は、その人の kimito.link のプロフィールページ（js/person-link.js で組む）。X へは直接飛ばさない。
 * ★用語集の検索（glossary.js）には触らない。
 */
(function () {
    'use strict';

    var PL = window.YEPersonLink;
    var H = window.YEAccountSearchHistory;
    var root = document.getElementById('people-search');
    if (!root || !PL || !H) return;

    var PROFILE_URL = '../api/kimito-public-person';
    var SERIES_PEOPLE = (PL.DEMO_PEOPLE || []).map(function (p) {
        return { username: p.username, name: p.name, profileImage: '' };
    });

    var input = document.getElementById('people-search-input');
    var panel = document.getElementById('people-search-panel');
    var known = {}; // 小文字の @ID → { username, name, profileImage }
    var pageState = {}; // 小文字の @ID → true/false（公開ページがあるか）
    var seq = 0;

    function key(u) { return String(u || '').toLowerCase(); }

    function normalizeQuery(raw) {
        var s = String(raw || '').trim();
        var m = s.match(/^(?:https?:\/\/)?(?:www\.|mobile\.)?(?:x\.com|twitter\.com)\/@?([A-Za-z0-9_]+)/i);
        if (m) s = m[1];
        return s.replace(/^[@＠]+/, '').trim();
    }

    function rememberKnown(p) {
        if (!p || !p.username) return;
        var k = key(p.username);
        var prev = known[k] || {};
        known[k] = {
            username: p.username,
            name: p.name || prev.name || p.username,
            profileImage: p.profileImage || prev.profileImage || ''
        };
    }

    function el(tag, cls, text) {
        var e = document.createElement(tag);
        if (cls) e.className = cls;
        if (text != null) e.textContent = text;
        return e;
    }

    function avatar(p, cls) {
        if (p.profileImage) {
            var img = el('img', cls);
            img.src = p.profileImage;
            img.alt = '';
            img.width = 44;
            img.height = 44;
            img.loading = 'lazy';
            img.referrerPolicy = 'no-referrer';
            return img;
        }
        var ph = el('span', cls + ' people-avatar--empty', (p.name || p.username || '?').slice(0, 1));
        ph.setAttribute('aria-hidden', 'true');
        return ph;
    }

    function personHref(p) {
        return PL.kimitoProfileHref(p.username);
    }

    function onPick(p, queryText) {
        H.rememberRecentPerson(p);
        if (queryText) H.rememberRecentQuery(queryText);
    }

    function personRow(p, queryText) {
        var a = el('a', 'people-row');
        var href = personHref(p);
        if (href) { a.href = href; a.target = '_blank'; a.rel = 'noopener'; }
        a.appendChild(avatar(p, 'people-row__avatar'));
        var body = el('span', 'people-row__body');
        body.appendChild(el('span', 'people-row__name', p.name || p.username));
        body.appendChild(el('span', 'people-row__handle', '@' + p.username));
        body.appendChild(el('span', 'people-row__followers', PL.formatFollowers(null)));
        a.appendChild(body);
        a.appendChild(el('span', 'people-row__go', '›'));
        a.addEventListener('click', function () { onPick(p, queryText); });
        return a;
    }

    function isHidden(p) {
        return pageState[key(p.username)] === false;
    }

    function matches(p, q) {
        var ql = q.toLowerCase();
        return key(p.username).indexOf(ql) !== -1 || String(p.name || '').toLowerCase().indexOf(ql) !== -1;
    }

    function localCandidates(q) {
        var out = [];
        var seen = {};
        var pools = [H.loadRecentPeople(), SERIES_PEOPLE];
        pools.forEach(function (list) {
            list.forEach(function (p) {
                var k = key(p.username);
                if (seen[k] || isHidden(p) || !matches(p, q)) return;
                seen[k] = true;
                out.push(known[k] || p);
            });
        });
        return out;
    }

    function renderRecents() {
        panel.textContent = '';
        var people = H.loadRecentPeople().filter(function (p) { return !isHidden(p); }).map(function (p) { return known[key(p.username)] || p; });
        var queries = H.loadRecentQueries();
        var box = el('div', 'people-recents');
        var head = el('div', 'people-recents__head');
        head.appendChild(el('h2', 'people-recents__title', '最近の検索'));
        if (people.length || queries.length) {
            var clear = el('button', 'people-recents__clear', '消す');
            clear.type = 'button';
            clear.addEventListener('click', function () {
                H.clearRecentSearchHistory();
                renderRecents();
                input.focus();
            });
            head.appendChild(clear);
        }
        box.appendChild(head);

        if (!people.length && !queries.length) {
            box.appendChild(el('p', 'people-empty', '最近見た人や検索した言葉は、まだありません。'));
        }

        if (people.length) {
            var row = el('div', 'people-chips');
            people.forEach(function (p) {
                var a = el('a', 'people-chip');
                var href = personHref(p);
                if (href) { a.href = href; a.target = '_blank'; a.rel = 'noopener'; }
                a.appendChild(avatar(p, 'people-chip__avatar'));
                a.appendChild(el('span', 'people-chip__name', p.name || p.username));
                a.appendChild(el('span', 'people-chip__handle', '@' + p.username));
                a.addEventListener('click', function () { onPick(p, ''); });
                row.appendChild(a);
            });
            box.appendChild(row);
        }

        if (queries.length) {
            var list = el('ul', 'people-queries');
            queries.forEach(function (q) {
                var li = el('li');
                var b = el('button', 'people-query', q.text);
                b.type = 'button';
                b.addEventListener('click', function () {
                    input.value = q.text;
                    update();
                    input.focus();
                });
                li.appendChild(b);
                list.appendChild(li);
            });
            box.appendChild(list);
        }
        panel.appendChild(box);
    }

    function renderCandidates(q, list, state) {
        panel.textContent = '';
        var box = el('div', 'people-candidates');
        if (list.length) {
            list.forEach(function (p) { box.appendChild(personRow(p, q)); });
        } else if (state === 'loading') {
            box.appendChild(el('p', 'people-empty', 'さがしています…'));
        } else {
            box.appendChild(el('p', 'people-empty', '「' + q + '」に合う人は見つかりませんでした。@ID を最後まで入れると見つかることがあります。'));
        }
        panel.appendChild(box);
    }

    /**
     * 同じ場所の受け口に聞く。ブラウザから kimito.link の exists を直接呼ぶと、
     * 途中の応答に CORS の見出しが無く読めないことがあったので、確かめも受け口に任せる。
     * 答え: { people, checked }。checked に無い名前は「分からない」。
     */
    function fetchProfiles(usernames) {
        var names = usernames.map(key).filter(function (u, i, arr) { return u && arr.indexOf(u) === i; });
        if (!names.length) return Promise.resolve({ people: {}, checked: [], open: [] });
        return fetch(PROFILE_URL + '?u=' + names.map(encodeURIComponent).join(','), { credentials: 'omit' })
            .then(function (res) { return res.ok ? res.json() : null; })
            .then(function (body) {
                if (!body) return { people: {}, checked: [], open: [] };
                return {
                    people: body.people && typeof body.people === 'object' ? body.people : {},
                    checked: Array.isArray(body.checked) ? body.checked : [],
                    open: Array.isArray(body.open) ? body.open : []
                };
            })
            .catch(function () { return { people: {}, checked: [], open: [] }; });
    }

    function applyCheck(result) {
        var gone = [];
        var openSet = {};
        (result.open || []).forEach(function (n) { openSet[key(n)] = true; });
        result.checked.forEach(function (n) {
            var k = key(n);
            pageState[k] = !!openSet[k];
            if (!openSet[k]) gone.push(k);
        });
        Object.keys(result.people).forEach(function (k) { rememberKnown(result.people[k]); });
        if (gone.length) H.forgetRecentPeople(gone);
    }

    function update() {
        var my = ++seq;
        var q = normalizeQuery(input.value);
        if (!q) { renderRecents(); return; }
        var local = localCandidates(q);
        var exact = PL.normalizeXUsername(q);
        var exactKey = exact ? key(exact) : '';
        var needRemote = !!exact && exact.length >= 2 && pageState[exactKey] !== false && !local.some(function (p) { return key(p.username) === exactKey; });
        renderCandidates(q, local, needRemote ? 'loading' : 'done');
        if (!needRemote) return;
        fetchProfiles([exact]).then(function (result) {
            if (my !== seq) return;
            applyCheck(result);
            var list = localCandidates(q);
            var p = result.people[exactKey];
            if (!p && pageState[exactKey] === true) p = known[exactKey] || { username: exact, name: exact, profileImage: '' };
            if (p && !list.some(function (c) { return key(c.username) === exactKey; })) list.push(p);
            renderCandidates(q, list, 'done');
        });
    }

    var typingTimer = null;
    function scheduleUpdate() {
        clearTimeout(typingTimer);
        typingTimer = setTimeout(update, 250);
    }

    input.addEventListener('input', scheduleUpdate);
    input.addEventListener('focus', update);
    input.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') {
            var q = normalizeQuery(input.value);
            if (q) H.rememberRecentQuery(q);
        }
    });

    // 最初は打つ前の「最近の検索」。最近見た人とシリーズの3人の公開ページの有無と、写真・表示名を先に読む。
    renderRecents();
    var initial = H.loadRecentPeople().map(function (p) { return p.username; }).concat(SERIES_PEOPLE.map(function (p) { return p.username; }));
    fetchProfiles(initial).then(function (result) {
        applyCheck(result);
        update();
    });
})();
