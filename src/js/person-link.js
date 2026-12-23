// 人の表示（アイコン・名前・@ID・フォロワー数）と、押すとその人の X へ直接飛ぶリンクの決まった作り方。
// 写した元: web-ios-android の templates/person-chip/person-link.mjs（ルール本文 docs/ai-rules/25_PERSON_DISPLAY.md）。
//   りんく 2026-12-23「人を出すところは全部、アイコン・アカウント名・@ID・フォロワー数をセットで出す。
//   押すと、その人のアカウントに直接飛べるようにする」。
// ★このリポは素の JS（モジュールにしない）なので、中身は同じで window.YEPersonLink と module.exports に出す。
//   X のプロフィールの URL はこのファイルの中だけで組む（scripts/check-person-display.mjs が、ほかの場所で組むと赤にする）。
// person-link: canonical
(function () {
    'use strict';

    /** X のユーザー名として正しい形（英数字と _、1〜15文字）。先頭の @ は外して見る。 */
    function normalizeXUsername(raw) {
        var s = String(raw == null ? '' : raw).trim().replace(/^@+/, '');
        return /^[A-Za-z0-9_]{1,15}$/.test(s) ? s : null;
    }

    /**
     * その人の X のプロフィールへのリンク先。
     * shell: 'web' / 'capacitor-ios'（target="_blank" で外へ）/ 'capacitor-android'（twitter:// で X アプリへ）。
     * 名前が正しくなければ null（リンクにしない）。
     */
    function xProfileHref(rawUsername, shell) {
        var u = normalizeXUsername(rawUsername);
        if (!u) return null;
        if (shell === 'capacitor-android') return 'twitter://user?screen_name=' + encodeURIComponent(u);
        return 'https://x.com/' + encodeURIComponent(u);
    }

    /** Capacitor の殻の中かどうかから shell を決める。Android は TWA（ふつうの Chrome）なので 'web'。 */
    function detectShell(win) {
        try {
            var w = win || (typeof window !== 'undefined' ? window : null);
            var p = w && w.Capacitor && typeof w.Capacitor.getPlatform === 'function' ? w.Capacitor.getPlatform() : null;
            if (p === 'android') return 'capacitor-android';
            if (p === 'ios') return 'capacitor-ios';
        } catch (e) { /* 読めなければ Web 扱い */ }
        return 'web';
    }

    /** フォロワー数の見せ方。数が分からないときは null（「0人」と出さない）。 */
    function formatFollowers(n) {
        if (typeof n !== 'number' || !isFinite(n) || n < 0) return null;
        if (n >= 10000) {
            var man = Math.floor(n / 1000) / 10;
            return 'フォロワー ' + man.toLocaleString('ja-JP') + '万人';
        }
        return 'フォロワー ' + Math.floor(n).toLocaleString('ja-JP') + '人';
    }

    /**
     * 1人分の札に出すもの。足りないものを missing に返す（試験と画面の確認で使う）。
     * ★フォロワー数が分からない人は followersLabel が null。そのときは数の欄を出さない（「—」にしない）。
     */
    function personCard(input, shell) {
        var p = input || {};
        var handle = normalizeXUsername(p.username);
        var name = typeof p.name === 'string' && p.name.trim() ? p.name.trim() : (handle ? '@' + handle : null);
        var card = {
            iconUrl: typeof p.iconUrl === 'string' && p.iconUrl ? p.iconUrl : null,
            name: name,
            handleLabel: handle ? '@' + handle : null,
            followersLabel: formatFollowers(p.followers),
            href: xProfileHref(handle, shell || 'web'),
            external: true
        };
        card.ariaLabel = card.name ? card.name + '（' + (card.handleLabel || 'X') + '）を X で開く' : null;
        card.missing = ['iconUrl', 'name', 'handleLabel', 'followersLabel', 'href'].filter(function (k) { return card[k] == null; });
        return card;
    }

    var api = {
        normalizeXUsername: normalizeXUsername,
        xProfileHref: xProfileHref,
        detectShell: detectShell,
        formatFollowers: formatFollowers,
        personCard: personCard
    };
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    if (typeof window !== 'undefined') window.YEPersonLink = api;
})();
