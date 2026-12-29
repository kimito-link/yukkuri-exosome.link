// 人の表示（アイコン・名前・@ID・フォロワー数）と、押した先の決まった作り方。
// ルール本文: docs/ai-rules/25_PERSON_DISPLAY.md（りんく 2026-12-23 更新版「押すと、その人の kimito.link のプロフィールページを開く。
//   X などへは、そのページから飛ぶ。いきなり X へは飛ばさない」）。
// 写した元: web-ios-android の templates/person-chip/person-link.mjs（中身は同じ。素の JS なので window.YEPersonLink と module.exports に出す）。
// ★各リポはこのファイルをコピーして1か所だけに置き、先頭に `person-link: canonical` の印を残す。
//   X のプロフィールの URL はこのファイルの中だけで組む（check-person-display.mjs が、ほかの場所で組むと赤にする）。
//   xProfileHref は kimito.link のプロフィールページ（`person-link: profile-page` の印の画面）の「X で見る」だけで使う。
// person-link: canonical
(function () {
    'use strict';

    // @ID の形・kimito.link の行き先・フォロワー数の見せ方・見本の人は、シリーズ共通の js/kimito-person-core.js
    // （本家 kimito.link から自動同期）。ページではこのファイルより先に読む。Node（テスト）では require で読む。
    const core = (typeof window !== 'undefined' && window.KimitoPersonCore) ||
      (typeof module !== 'undefined' && module.exports && typeof require === 'function' ? require('./kimito-person-core.js') : null);
    if (!core) throw new Error('person-link.js: kimito-person-core.js を先に読んでください');

    const KIMITO_LINK_ORIGIN = core.KIMITO_LINK_ORIGIN;
    const normalizeXUsername = core.normalizeXUsername;
    /** その人の kimito.link の公開ページ（https://kimito.link/<小文字の名前>/）。名前が正しくなければ null。 */
    const kimitoProfileHref = core.kimitoProfileHref;

    /**
     * その人の X のプロフィール。★人の札からは使わない（kimito.link のプロフィールページの「X で見る」だけ）。
     * shell:
     *   'web'              … ふつうのブラウザ・React Native の Linking（X アプリが入っていればそちらが開く）
     *   'capacitor-ios'    … Capacitor の iOS。target="_blank" で開く（Capacitor が UIApplication.open に渡す）
     *   'capacitor-android'… Capacitor の Android。x.com を allowNavigation に入れているとアプリの中で X の Web が開き、
     *                        戻る道が無い。twitter:// で X アプリへ渡す（許可外の scheme は Bridge が ACTION_VIEW で外へ出す）
     */
    function xProfileHref(rawUsername, shell = 'web') {
      const u = normalizeXUsername(rawUsername);
      if (!u) return null;
      if (shell === 'capacitor-android') return `twitter://user?screen_name=${encodeURIComponent(u)}`;
      return `https://x.com/${encodeURIComponent(u)}`;
    }

    /** Capacitor の殻の中かどうかから shell を決める（ブラウザで呼ぶ）。 */
    function detectShell(win = globalThis.window) {
      try {
        const p = win?.Capacitor?.getPlatform?.();
        if (p === 'android') return 'capacitor-android';
        if (p === 'ios') return 'capacitor-ios';
      } catch { /* 読めなければ Web 扱い */ }
      return 'web';
    }

    const FOLLOWERS_UNKNOWN = core.FOLLOWERS_UNKNOWN;
    /** フォロワー数の見せ方（1万以上は「フォロワー 1.2万人」）。取れていないときは「フォロワー未取得」。 */
    const formatFollowers = core.formatFollowers;
    const DEMO_BADGE = core.DEMO_BADGE;
    /** 見本（デモ）に出してよい人。ゆっくり3人だけ。見本には DEMO_BADGE を付け、本物の人数や順位に混ぜない。 */
    const DEMO_PEOPLE = core.DEMO_PEOPLE;
    const isDemoUsername = core.isDemoUsername;

    /**
     * 1人分の札に出すもの。
     * status: 'member'（ふつう）・'guest'（ログインしていない人）・'deleted'（退会した人）。
     *   guest・deleted は押せない形（href なし）で、@ID と画像を出さない。
     * 押した先: kimito.link の公開ページがあれば（hasKimitoPage）そこ。無ければ inAppProfileHref（アプリの中のプロフィール画面）。
     * createPage: 本人（isSelf）で kimito.link のページがまだ無いときだけ true。画面は「kimito.link でページを作る」を出す
     *   （押したら作る画面へ。本人の操作なしにページを作らない・公開しない）。
     * demo: 見本の人。ゆっくり3人以外は missing に 'demoPerson' を入れる。
     */
    /** 本人にだけ出す「kimito.link でページを作る」の行き先（押したら作る画面へ行くだけ。ページは作らない・公開しない）。 */
    const KIMITO_CREATE_PAGE_HREF = core.KIMITO_CREATE_PAGE_HREF;
    const KIMITO_CREATE_PAGE_LABEL = core.KIMITO_CREATE_PAGE_LABEL;

    /** 公開ページがまだ無い本人にだけ出す案内（作るメリット。2026-12-23 りんく「使うメリットもちゃんと入れて」）。 */
    const KIMITO_PAGE_PITCH = Object.freeze({
      heading: '詳しい内容は kimito.link のページで',
      points: Object.freeze([
        'X でログインするだけで、ページが作れます',
        'リンクと X の投稿が1ページに並びます',
        'ページが見られた数がわかります',
        'X のプロフィールに貼ると、見に来た人があなたのページへ来られます',
      ]),
    });

    function personCard({
      iconUrl, name, username, followers, bio, hasKimitoPage = false, inAppProfileHref = null,
      status = 'member', isSelf = false, demo = false,
    } = {}) {
      if (status === 'guest' || status === 'deleted') {
        const label = status === 'guest' ? 'ゲスト' : '退会したユーザー';
        return {
          iconUrl: null, name: label, handleLabel: null, followersLabel: null, bio: null, href: null,
          clickable: false, createPage: false, demoBadge: null, ariaLabel: label, missing: [],
        };
      }
      const handle = normalizeXUsername(username);
      const kimito = hasKimitoPage ? kimitoProfileHref(handle) : null;
      const inApp = typeof inAppProfileHref === 'string' && inAppProfileHref ? inAppProfileHref : null;
      const card = {
        // ★大きい版に（2026-12-29 iPhone「わたし」の丸がピンボケ: X の 48px をそのまま拡大していた）。
        iconUrl: typeof iconUrl === 'string' && iconUrl ? (core.sharpAvatarUrl ? core.sharpAvatarUrl(iconUrl) : iconUrl) : null,
        name: typeof name === 'string' && name.trim() ? name.trim() : (handle ? `@${handle}` : null),
        handleLabel: handle ? `@${handle}` : null,
        followersLabel: formatFollowers(followers),
        bio: typeof bio === 'string' && bio.trim() ? bio.trim() : null,
        href: kimito ?? inApp,
        clickable: !!(kimito ?? inApp),
        createPage: !!isSelf && !kimito,
        demoBadge: demo ? DEMO_BADGE : null,
      };
      card.ariaLabel = card.name ? `${card.demoBadge ?? ''}${card.name}（${card.handleLabel ?? '@ID なし'}）のプロフィールを開く` : null;
      card.missing = ['iconUrl', 'name', 'handleLabel', 'href'].filter((k) => card[k] == null);
      if (demo && !isDemoUsername(handle)) card.missing.push('demoPerson');
      return card;
    }

    /** 公開ページがあるかを聞く口（kimito.link。GET ?u=a,b,c → { pages: { a: true, b: false } }。名前は小文字・50人まで・CORS は *）。 */
    const KIMITO_PAGE_LOOKUP_URL = `${KIMITO_LINK_ORIGIN}/api/public-page/exists`;

    /**
     * kimito.link の公開ページがあるかをまとめて聞く（一覧なら出す人の名前で1回だけ呼ぶ）。答え: Map<小文字の名前, boolean>。
     * 聞けなかった名前は Map に入らない（＝分からない。personCard には hasKimitoPage: false として渡し、アプリの中のプロフィールへ）。
     * ★X は呼ばない（kimito.link 側は Clerk の登録と公開設定だけを見る）。
     */
    async function fetchKimitoPages(usernames, fetchImpl = globalThis.fetch) {
      const names = [...new Set((usernames ?? []).map(normalizeXUsername).filter(Boolean).map((u) => u.toLowerCase()))];
      const out = new Map();
      for (let i = 0; i < names.length; i += 50) {
        const chunk = names.slice(i, i + 50);
        try {
          const res = await fetchImpl(`${KIMITO_PAGE_LOOKUP_URL}?u=${chunk.map(encodeURIComponent).join(',')}`);
          if (!res?.ok) continue;
          const body = await res.json();
          const pages = body && typeof body.pages === 'object' ? body.pages : {};
          for (const n of chunk) if (typeof pages[n] === 'boolean') out.set(n, pages[n]);
        } catch { /* 聞けなければ分からないまま */ }
      }
      return out;
    }

    var api = {
        KIMITO_LINK_ORIGIN: KIMITO_LINK_ORIGIN,
        normalizeXUsername: normalizeXUsername,
        kimitoProfileHref: kimitoProfileHref,
        xProfileHref: xProfileHref,
        detectShell: detectShell,
        FOLLOWERS_UNKNOWN: FOLLOWERS_UNKNOWN,
        formatFollowers: formatFollowers,
        DEMO_BADGE: DEMO_BADGE,
        DEMO_PEOPLE: DEMO_PEOPLE,
        isDemoUsername: isDemoUsername,
        personCard: personCard,
        KIMITO_CREATE_PAGE_HREF: KIMITO_CREATE_PAGE_HREF,
        KIMITO_CREATE_PAGE_LABEL: KIMITO_CREATE_PAGE_LABEL,
        KIMITO_PAGE_PITCH: KIMITO_PAGE_PITCH,
        KIMITO_PAGE_LOOKUP_URL: KIMITO_PAGE_LOOKUP_URL,
        fetchKimitoPages: fetchKimitoPages
    };
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    if (typeof window !== 'undefined') window.YEPersonLink = api;
})();
