/**
 * ログイン中かをサーバーの「自分は誰？」で決める（Web・iOS・Android で同じ決め方）
 *
 * ★window.Clerk・cookie・localStorage では決めない。アプリ（Capacitor・TWA）では Clerk の読み込みが
 *   遅い・失敗することがあり、ログイン中の人にゲストの入口が出るため。決め方の部品は
 *   auth-state.mjs（キット templates/auth-state/ の無改変コピー）。
 * ★分からないとき（通信の失敗・5xx・時間切れ・サーバーに口が無い）は何も変えない。
 *   ゲストの入口を出すのは 401/403 のときだけ。localStorage の記録には触れない。
 * ★dynamic import() は iOS 15 の WebView でも動く。読めなければ unknown 扱いで何もしない。
 *
 * 依存: auth-mode.js が呼ぶ（YEServerAuth.resolve）
 */
(function () {
    'use strict';

    var ME_URL = 'https://kimito.link/api/me';
    var SELF_SRC = (document.currentScript && document.currentScript.src) || '';
    var current = { status: 'loading', user: null };
    var pending = null;

    /**
     * 殻ごとの違い（印の渡し方）はここに閉じ込める。Web・Capacitor・TWA とも同じ。
     * ★Clerk がもう読めていれば、その人の印（Bearer）を付けて聞く（kimito.link の /api/hub/summary と同じ印）。
     *   読めていなければ待たずに Cookie だけで聞く。
     * ★Cookie だけで聞いて 401/403 が返ったときは「分からない」にする（503 に置き換える）。
     *   Clerk の __session は短い寿命で、kimito.link 宛てに届くとは限らない（exosome.kimito.link 側で
     *   ログインしていても 401 になりうる）。ここでゲストにすると、ログイン中の人を勝手にログアウト
     *   扱いにしてしまう。ゲストと決めるのは、印を付けて聞いても 401/403 のときだけ。
     *   Cookie だけでも 200 で人が返れば、それは確かな「ログイン中」として使う。
     */
    function clerkToken() {
        try {
            var c = window.Clerk;
            if (!c || !c.loaded || !c.session || typeof c.session.getToken !== 'function') return Promise.resolve(null);
            return Promise.resolve(c.session.getToken()).catch(function () { return null; });
        } catch (e) { return Promise.resolve(null); }
    }

    function fetchMe(opts) {
        return clerkToken().then(function (token) {
            var headers = { 'Accept': 'application/json' };
            if (token) headers.Authorization = 'Bearer ' + token;
            return fetch(ME_URL, {
                method: 'GET',
                credentials: 'include',
                headers: headers,
                signal: opts && opts.signal
            }).then(function (res) {
                if (!token && (res.status === 401 || res.status === 403)) {
                    return new Response(null, { status: 503 });
                }
                return res;
            });
        });
    }

    function resolve() {
        if (pending) return pending;
        pending = import(SELF_SRC.replace(/server-auth\.js(\?.*)?$/, 'auth-state.mjs'))
            .then(function (mod) {
                return mod.resolveAuthState({ fetchMe: fetchMe }).then(function (result) {
                    current = mod.nextAuthState(current, result);
                    return { state: current, view: mod.authView(current) };
                });
            })
            .catch(function () {
                return { state: { status: 'unknown', user: null }, view: { showGuestCta: false, showAccount: false, showPlaceholder: true } };
            })
            .then(function (r) { pending = null; return r; });
        return pending;
    }

    window.YEServerAuth = { resolve: resolve, getState: function () { return current; }, _fetchMe: fetchMe };
})();
