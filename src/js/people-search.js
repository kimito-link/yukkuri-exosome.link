/**
 * シリーズの仲間をさがす（X 風のアカウント検索）
 *
 * ★打つ前: 「最近の検索」（最近見た人＝写真・表示名・@ID、最近の検索語、消す）。履歴はこの端末だけ。
 * ★打っている途中: 写真・表示名・@ID・フォロワー数の候補（部分一致）。
 * ★候補の出どころは無料のものだけ。有料の X Search は呼ばない。Clerk の鍵もブラウザに置かない。
 *   1. この端末で最近見た人
 *   2. このアプリが見本に使っているシリーズの3人（ゆっくり3人）
 *   3. kimito.link の公開登録者の部分一致検索（https://kimito.link/api/public-page/search。無料・読み取り専用）
 *   ※ 公開検索の受け口がまだ無い間（404）は、完全一致の @ID だけ ../api/kimito-public-person へフォールバックする。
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

    var SEARCH_URL = 'https://kimito.link/api/public-page/search';
    var PROFILE_URL = '../api/kimito-public-person';
    var MAX_CANDIDATES = 12;
    var SERIES_PEOPLE = (PL.DEMO_PEOPLE || []).map(function (p) {
        return { username: p.username, name: p.name, profileImage: '', followersCount: null };
    });

    var input = document.getElementById('people-search-input');
    var panel = document.getElementById('people-search-panel');
    var known = {}; // 小文字の @ID → { username, name, profileImage, followersCount }
    var pageState = {}; // 小文字の @ID → true/false（公開ページがあるか）
    var seq = 0;

    function key(u) { return String(u || '').toLowerCase(); }

    function normalizeQuery(raw) {
        var s = String(raw || '').trim();
        var m = s.match(/^(?:https?:\/\/)?(?:www\.|mobile\.)?(?:x\.com|twitter\.com)\/@?([A-Za-z0-9_]+)/i);
        if (m) s = m[1];
        return s.replace(/^[@＠]+/, '').trim();
    }

    function cleanFollowersCount(raw) {
        return typeof raw === 'number' && Number.isFinite(raw) && raw >= 0 ? Math.floor(raw) : null;
    }

    function safeImage(url) {
        if (typeof url !== 'string' || !url.trim()) return '';
        try {
            var u = new URL(url.trim());
            return u.protocol === 'https:' && !u.username && !u.password ? u.href : '';
        } catch (e) {
            return '';
        }
    }

    function rememberKnown(p) {
        if (!p || !p.username) return;
        var k = key(p.username);
        var prev = known[k] || {};
        var fc = cleanFollowersCount(p.followersCount);
        known[k] = {
            username: p.username,
            name: p.name || prev.name || p.username,
            profileImage: safeImage(p.profileImage) || prev.profileImage || '',
            followersCount: fc !== null ? fc : (cleanFollowersCount(prev.followersCount))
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
            // ★大きい版に（X の 48px のままだと 44px の丸でもぼやける。js/kimito-person-core.js）。
            var core = typeof window !== 'undefined' ? window.KimitoPersonCore : null;
            img.src = core && core.sharpAvatarUrl ? core.sharpAvatarUrl(p.profileImage) : p.profileImage;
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
        body.appendChild(el('span', 'people-row__followers', PL.formatFollowers(cleanFollowersCount(p.followersCount))));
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

    function mergeCandidates(local, remote) {
        var out = [];
        var seen = {};
        function push(p) {
            if (!p || !p.username) return;
            var k = key(p.username);
            if (seen[k] || isHidden(p)) return;
            seen[k] = true;
            out.push(known[k] || p);
        }
        // kimito.link 公開検索の結果（最新の表示名・写真・フォロワー数付き）を先に覚えつつ並べる
        (remote || []).forEach(push);
        (local || []).forEach(push);
        return out.slice(0, MAX_CANDIDATES);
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
            if (state === 'error') {
                box.appendChild(el('p', 'people-empty', 'ほかの候補を読み込めませんでした。少し待ってから、もう一度入れてください。'));
            }
        } else if (state === 'loading') {
            box.appendChild(el('p', 'people-empty', 'さがしています…'));
        } else if (state === 'error') {
            box.appendChild(el('p', 'people-empty', '候補を読み込めませんでした。少し待ってから、もう一度入れてください。'));
        } else {
            box.appendChild(el('p', 'people-empty', '「' + q + '」に合う人は見つかりませんでした。'));
        }
        panel.appendChild(box);
    }

    /**
     * kimito.link の公開ページがある登録者を部分一致で探す（無料・読み取り専用・CORS 許可）。
     * 答え: { status: 'ok', people: [...] } | { status: 'not_found' } | { status: 'error' }
     */
    function searchRemote(q) {
        return fetch(SEARCH_URL + '?q=' + encodeURIComponent(q), { credentials: 'omit' })
            .then(function (res) {
                if (res.status === 404) return { status: 'not_found', people: [] };
                if (!res.ok) return { status: 'error', people: [] };
                return res.json().then(function (body) {
                    if (!body || !Array.isArray(body.people)) return { status: 'error', people: [] };
                    var cleaned = [];
                    body.people.forEach(function (raw) {
                        var u = PL.normalizeXUsername(raw && raw.username);
                        if (!u) return;
                        cleaned.push({
                            username: u,
                            name: typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim() : u,
                            profileImage: safeImage(raw.profileImage),
                            followersCount: cleanFollowersCount(raw.followersCount)
                        });
                    });
                    return { status: 'ok', people: cleaned };
                });
            })
            .catch(function () { return { status: 'error', people: [] }; });
    }

    /**
     * 同じ場所の受け口に聞く。初期表示の「最近見た人・ゆっくり3人」の公開有無確認と、
     * 公開検索受け口が 404 のときの完全一致フォールバックに使う。
     */
    function fetchProfiles(usernames) {
        var names = usernames.map(key).filter(function (u, i, arr) { return u && arr.indexOf(u) === i; });
        if (!names.length) return Promise.resolve({ ok: true, people: {}, checked: [], open: [] });
        return fetch(PROFILE_URL + '?u=' + names.map(encodeURIComponent).join(','), { credentials: 'omit' })
            .then(function (res) { return res.ok ? res.json() : null; })
            .then(function (body) {
                if (!body) return { ok: false, people: {}, checked: [], open: [] };
                return {
                    ok: true,
                    people: body.people && typeof body.people === 'object' ? body.people : {},
                    checked: Array.isArray(body.checked) ? body.checked : [],
                    open: Array.isArray(body.open) ? body.open : []
                };
            })
            .catch(function () { return { ok: false, people: {}, checked: [], open: [] }; });
    }

    function applyCheck(result) {
        var openMap = {};
        result.open.forEach(function (u) { openMap[key(u)] = true; });
        Object.keys(result.people).forEach(function (k) {
            openMap[key(k)] = true;
            rememberKnown(result.people[k]);
        });
        var gone = [];
        result.checked.forEach(function (u) {
            var k = key(u);
            var isOpen = !!openMap[k];
            pageState[k] = isOpen;
            if (!isOpen) gone.push(k);
        });
        if (gone.length) H.forgetRecentPeople(gone);
        return gone;
    }

    function update() {
        var my = ++seq;
        var q = normalizeQuery(input.value);
        if (!q) { renderRecents(); return; }
        var local = localCandidates(q);
        renderCandidates(q, local, 'loading');
        searchRemote(q).then(function (res) {
            if (my !== seq) return;
            if (res.status === 'ok') {
                res.people.forEach(function (p) {
                    pageState[key(p.username)] = true;
                    rememberKnown(p);
                });
                var merged = mergeCandidates(localCandidates(q), res.people);
                renderCandidates(q, merged, 'done');
                return;
            }
            var exact = PL.normalizeXUsername(q);
            var exactKey = exact ? key(exact) : '';
            // 完全一致の写しへ回すのは、公開検索の受け口がまだ無い（404）ときだけ。通信失敗・上限（error）は
            // 「見つかりませんでした」と同じに見せず、読み込めなかったと出す（部分一致の候補があるかもしれないため）。
            var canExactFallback = res.status === 'not_found' && !!exact && exact.length >= 2 && pageState[exactKey] !== false && !local.some(function (p) { return key(p.username) === exactKey; });
            if (canExactFallback) {
                fetchProfiles([exact]).then(function (result) {
                    if (my !== seq) return;
                    if (!result.ok) {
                        renderCandidates(q, localCandidates(q), 'error');
                        return;
                    }
                    applyCheck(result);
                    var list = localCandidates(q);
                    var p = result.people[exactKey];
                    if (!p && pageState[exactKey] === true) p = known[exactKey] || { username: exact, name: exact, profileImage: '', followersCount: null };
                    if (p && !list.some(function (c) { return key(c.username) === exactKey; })) list.push(p);
                    renderCandidates(q, list, 'done');
                });
                return;
            }
            renderCandidates(q, localCandidates(q), res.status === 'not_found' ? 'done' : 'error');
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

    // 最初は打つ前の「最近の検索」。保存済みのフォロワー数を known へ先に引き継ぎ、公開ページの有無と写真・表示名を読む。
    H.loadRecentPeople().forEach(rememberKnown);
    renderRecents();
    var initial = H.loadRecentPeople().map(function (p) { return p.username; }).concat(SERIES_PEOPLE.map(function (p) { return p.username; }));
    fetchProfiles(initial).then(function (result) {
        var gone = applyCheck(result);
        if (!normalizeQuery(input.value)) {
            renderRecents();
        } else if (gone.length) {
            update();
        }
    });
})();

