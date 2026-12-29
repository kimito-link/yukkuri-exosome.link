/**
 * ★正本: kimito-link/kimitolink-linktree の shared/kimito-hub/kimito-person-core.js
 *   姉妹サービス側のこのファイルは自動同期で上書きされる。直接編集せず、正本を直すこと
 *   （本家 main にマージされると、各姉妹リポに同期 PR が自動で立つ）。
 *
 * 役目: 人の表示の「決まり」だけを持つ（素の JS・依存なし）。決まりと理由は React / Expo 版
 *   kimito-person-core.ts の冒頭に書いてある（同じ決まり。kimito-person-core.test.ts が両方を同じ表で見張る）。
 *   ★X の URL はここで組まない（各アプリの person-link の正本（canonical の印のファイル）1つだけで組む）。
 *
 * 使い方:
 *   <script src="/js/kimito-person-core.js"></script>
 *   window.KimitoPersonCore.formatFollowers(12345); // → 'フォロワー 1.2万人'
 *   Node（テスト）では require('./kimito-person-core.js') で同じものが返る。
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.KimitoPersonCore = api;
})(typeof window !== 'undefined' ? window : typeof globalThis !== 'undefined' ? globalThis : null, function () {
  'use strict';

  var KIMITO_LINK_ORIGIN = 'https://kimito.link';

  function normalizeXUsername(raw) {
    var s = String(raw == null ? '' : raw).trim().replace(/^@+/, '');
    return /^[A-Za-z0-9_]{1,15}$/.test(s) ? s : null;
  }

  function kimitoProfileHref(raw) {
    var u = normalizeXUsername(raw);
    return u ? KIMITO_LINK_ORIGIN + '/' + encodeURIComponent(u.toLowerCase()) + '/' : null;
  }

  function kimitoPersonHref(raw) {
    var u = normalizeXUsername(raw);
    return u ? KIMITO_LINK_ORIGIN + '/x-user/' + encodeURIComponent(u.toLowerCase()) + '/' : null;
  }

  var FOLLOWERS_UNKNOWN = 'フォロワー未取得';

  /** 数字の部分だけ。1万以上は「1.2万」（小数1桁、切り捨て）、未満は「1,234」。丸い札の数字に使う。 */
  function formatFollowersCount(n) {
    if (n >= 10000) return (Math.floor(n / 1000) / 10).toLocaleString('ja-JP') + '万';
    return Math.floor(n).toLocaleString('ja-JP');
  }

  /** 1万以上は「フォロワー 1.2万人」（小数1桁、切り捨て）、未満は「フォロワー 1,234人」。取れていなければ「フォロワー未取得」。 */
  function formatFollowers(n) {
    if (typeof n !== 'number' || !isFinite(n) || n < 0) return FOLLOWERS_UNKNOWN;
    return 'フォロワー ' + formatFollowersCount(n) + '人';
  }

  var DEMO_BADGE = '【デモ】';

  var DEMO_PEOPLE = Object.freeze([
    Object.freeze({ key: 'rinku', name: 'ゆっくりりんく', username: 'yukkurilink', hasKimitoPage: true }),
    Object.freeze({ key: 'konta', name: 'ゆっくりこん太', username: 'yukkurikonta', hasKimitoPage: true }),
    Object.freeze({ key: 'tanunee', name: 'ゆっくりたぬ姉', username: 'yukkuritanunee', hasKimitoPage: true })
  ]);

  function isDemoUsername(raw) {
    var u = normalizeXUsername(raw);
    if (!u) return false;
    var low = u.toLowerCase();
    for (var i = 0; i < DEMO_PEOPLE.length; i += 1) if (DEMO_PEOPLE[i].username === low) return true;
    return false;
  }

  /**
   * 人のアイコンをくっきりした大きい版にする（2026-12-29 iPhone のエクソソーム「わたし」で丸が
   * ぼけていた: X ログインの Clerk 画像は X の _normal＝48px の中継で、大きく出すとピンボケ）。
   * img.clerk.com が X のアイコンを中継していれば元の X の URL に戻し、_normal・_bigger・_mini を _400x400 に。
   * それ以外の URL・読めない URL はそのまま返す（壊さない）。
   */
  function sharpAvatarUrl(raw) {
    var url = String(raw == null ? '' : raw).trim();
    if (!url) return '';
    try {
      var parsed = new URL(url);
      if (parsed.hostname === 'img.clerk.com') {
        var token = parsed.pathname.replace(/^\/+/, '').split('/')[0];
        var b64 = token.replace(/-/g, '+').replace(/_/g, '/');
        while (b64.length % 4) b64 += '=';
        var src = JSON.parse(atob(b64)).src;
        var inner = typeof src === 'string' ? new URL(src) : null;
        if (inner && inner.protocol === 'https:' && inner.hostname === 'pbs.twimg.com' && inner.pathname.indexOf('/profile_images/') === 0) {
          url = inner.toString();
        }
      }
    } catch (e) { /* 読めなければ元のまま */ }
    if (url.indexOf('pbs.twimg.com/profile_images/') === -1) return url;
    return url.replace(/_(normal|bigger|mini)(\.[A-Za-z0-9]+)(\?|$)/, '_400x400$2$3');
  }

  return {
    KIMITO_LINK_ORIGIN: KIMITO_LINK_ORIGIN,
    normalizeXUsername: normalizeXUsername,
    kimitoProfileHref: kimitoProfileHref,
    kimitoPersonHref: kimitoPersonHref,
    FOLLOWERS_UNKNOWN: FOLLOWERS_UNKNOWN,
    formatFollowersCount: formatFollowersCount,
    formatFollowers: formatFollowers,
    DEMO_BADGE: DEMO_BADGE,
    DEMO_PEOPLE: DEMO_PEOPLE,
    isDemoUsername: isDemoUsername,
    sharpAvatarUrl: sharpAvatarUrl,
    KIMITO_CREATE_PAGE_HREF: KIMITO_LINK_ORIGIN + '/dashboard/',
    KIMITO_CREATE_PAGE_LABEL: 'kimito.link でページを作る'
  };
});
