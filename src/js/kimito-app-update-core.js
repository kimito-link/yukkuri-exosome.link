/**
 * ★正本: kimito-link/kimitolink-linktree の shared/kimito-hub/kimito-app-update-core.js
 *   姉妹サービス側のこのファイルは自動同期で上書きされる。直接編集せず、正本を直すこと
 *   （本家 main にマージされると、各姉妹リポに同期 PR が自動で立つ）。
 *
 * 役目: アプリの更新の案内を「出さない／ふつうの案内／更新必須」のどれにするかを決める（素の JS・依存なし）。
 *   決まりと理由は React / Expo 版 kimito-app-update-core.ts の冒頭に書いてある（同じ決まり。
 *   kimito-app-update-core.test.ts が両方を同じ表で見張る）。
 *
 * 使い方:
 *   <script src="/js/kimito-app-update-core.js"></script>（ほかの更新の部品より先に読む）
 *   var core = window.KimitoAppUpdateCore;
 *   core.decideKimitoUpdate({ currentVersion: '1.0.3', storeVersion: '1.0.4', minimumVersion: null, dismissed: false });
 *   // → 'optional'
 *   Node（テスト）では require('./kimito-app-update-core.js') で同じものが返る。
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.KimitoAppUpdateCore = api;
})(typeof window !== 'undefined' ? window : typeof globalThis !== 'undefined' ? globalThis : null, function () {
  'use strict';

  function isKimitoVersion(v) {
    return typeof v === 'string' && /^\d+(\.\d+)*$/.test(v.trim());
  }

  /** a が新しければ 1、同じなら 0、古ければ -1。足りない桁・数字でない桁は 0。 */
  function compareKimitoVersions(a, b) {
    var pa = String(a == null ? '' : a).trim().split('.');
    var pb = String(b == null ? '' : b).trim().split('.');
    var n = Math.max(pa.length, pb.length);
    for (var i = 0; i < n; i += 1) {
      var da = parseInt(pa[i] == null ? '' : pa[i], 10) || 0;
      var db = parseInt(pb[i] == null ? '' : pb[i], 10) || 0;
      if (da !== db) return da < db ? -1 : 1;
    }
    return 0;
  }

  /**
   * @param {{currentVersion?: string|null, storeVersion?: string|null, storeHasNewer?: boolean,
   *          minimumVersion?: string|null, dismissed?: boolean}} p
   * @returns {'none'|'optional'|'required'}
   */
  function decideKimitoUpdate(p) {
    p = p || {};
    var current = isKimitoVersion(p.currentVersion) ? p.currentVersion.trim() : null;
    if (!current) return 'none';
    // ストアの版が渡されたのに形が読めないときは出さない（決まり4。storeHasNewer は版名を渡さないときだけ使う。2026-12-29 neon 指摘）
    if (p.storeVersion != null && !isKimitoVersion(p.storeVersion)) return 'none';
    var store = isKimitoVersion(p.storeVersion) ? p.storeVersion.trim() : null;
    var newer = store ? compareKimitoVersions(store, current) > 0 : p.storeHasNewer === true;
    if (!newer) return 'none';
    var minimum = isKimitoVersion(p.minimumVersion) ? p.minimumVersion.trim() : null;
    var required =
      minimum !== null &&
      compareKimitoVersions(current, minimum) < 0 &&
      (store === null || compareKimitoVersions(store, minimum) >= 0);
    if (required) return 'required';
    return p.dismissed ? 'none' : 'optional';
  }

  return {
    isKimitoVersion: isKimitoVersion,
    compareKimitoVersions: compareKimitoVersions,
    decideKimitoUpdate: decideKimitoUpdate
  };
});
