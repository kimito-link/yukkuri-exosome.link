/**
 * 「シリーズの仲間をさがす」の「最近見た人」「最近の検索」を端末に覚える（本番 DB には書かない）。
 * localStorage だけ。消す操作で全部消える。
 */
(function () {
    'use strict';

    var PEOPLE_KEY = 'ye_x_account_search_recent_people_v1';
    var QUERIES_KEY = 'ye_x_account_search_recent_queries_v1';
    var MAX_PEOPLE = 12;
    var MAX_QUERIES = 12;

    function readList(key) {
        try {
            var raw = localStorage.getItem(key);
            var parsed = raw ? JSON.parse(raw) : [];
            return Array.isArray(parsed) ? parsed : [];
        } catch (e) { return []; }
    }

    function writeList(key, list) {
        try { localStorage.setItem(key, JSON.stringify(list)); } catch (e) { /* 覚えられなくても検索は動く */ }
    }

    function cleanUsername(raw) {
        var s = String(raw == null ? '' : raw).trim().replace(/^[@＠]+/, '');
        return /^[A-Za-z0-9_]{1,15}$/.test(s) ? s : '';
    }

    function cleanFollowersCount(raw) {
        return typeof raw === 'number' && Number.isFinite(raw) && raw >= 0 ? Math.floor(raw) : null;
    }

    function asPerson(raw) {
        if (!raw || typeof raw !== 'object') return null;
        var username = cleanUsername(raw.username);
        if (!username) return null;
        return {
            username: username,
            name: typeof raw.name === 'string' && raw.name.trim() ? raw.name : username,
            profileImage: typeof raw.profileImage === 'string' ? raw.profileImage : '',
            followersCount: cleanFollowersCount(raw.followersCount),
            seenAt: typeof raw.seenAt === 'number' ? raw.seenAt : 0
        };
    }

    function loadRecentPeople() {
        return readList(PEOPLE_KEY).map(asPerson).filter(Boolean).slice(0, MAX_PEOPLE);
    }

    function loadRecentQueries() {
        return readList(QUERIES_KEY)
            .filter(function (q) { return q && typeof q === 'object' && typeof q.text === 'string' && q.text.trim(); })
            .map(function (q) { return { text: q.text.trim(), at: typeof q.at === 'number' ? q.at : 0 }; })
            .slice(0, MAX_QUERIES);
    }

    function rememberRecentPerson(person) {
        var next = asPerson(person);
        if (!next) return loadRecentPeople();
        next.seenAt = Date.now();
        var key = next.username.toLowerCase();
        var existing = loadRecentPeople();
        var prev = existing.filter(function (p) { return p.username.toLowerCase() === key; })[0];
        if (next.followersCount === null && prev && prev.followersCount !== null) {
            next.followersCount = prev.followersCount;
        }
        var merged = [next].concat(existing.filter(function (p) { return p.username.toLowerCase() !== key; })).slice(0, MAX_PEOPLE);
        writeList(PEOPLE_KEY, merged);
        return merged;
    }

    function rememberRecentQuery(text) {
        var t = String(text == null ? '' : text).trim().replace(/^[@＠]+/, '');
        if (!t) return loadRecentQueries();
        var next = [{ text: t, at: Date.now() }].concat(loadRecentQueries().filter(function (q) { return q.text.toLowerCase() !== t.toLowerCase(); })).slice(0, MAX_QUERIES);
        writeList(QUERIES_KEY, next);
        return next;
    }

    /** 公開ページが無くなったと分かった人を、最近見た人から外す。 */
    function forgetRecentPeople(usernames) {
        var drop = {};
        (usernames || []).forEach(function (u) { drop[String(u).toLowerCase()] = true; });
        var kept = loadRecentPeople().filter(function (p) { return !drop[p.username.toLowerCase()]; });
        writeList(PEOPLE_KEY, kept);
        return kept;
    }

    function clearRecentSearchHistory() {
        try {
            localStorage.removeItem(PEOPLE_KEY);
            localStorage.removeItem(QUERIES_KEY);
        } catch (e) { /* 消せなくても画面は続ける */ }
    }

    var api = {
        loadRecentPeople: loadRecentPeople,
        loadRecentQueries: loadRecentQueries,
        rememberRecentPerson: rememberRecentPerson,
        rememberRecentQuery: rememberRecentQuery,
        forgetRecentPeople: forgetRecentPeople,
        clearRecentSearchHistory: clearRecentSearchHistory
    };
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    if (typeof window !== 'undefined') window.YEAccountSearchHistory = api;
})();

