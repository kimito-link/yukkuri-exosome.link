/**
 * 記録の端末間引き継ぎ（ログインした人だけ）
 *
 * ★ログインしていない人には何も起きない。このファイルは一度も通信しない。
 *   端末内の localStorage が唯一の正、という今までの前提は変わらない。
 *
 * ★同期は「サーバーへの複製」であって「端末の記録の置き換え」ではない。
 *   サーバー側が古い内容で上書きされるようなことがあっても、端末の記録は消さない。
 *   健康の記録なので、失われる方向の動きは作らない。
 *
 * ★同期の状態を画面で煽らない（HANDOFF-20260824.md §5 / longevity SKILL.md）。
 *   「まだ同期していません」「◯日ぶんが未保存です」の類は出さない。
 *   失敗しても黙って次の機会に回す。記録そのものは端末に残っているので実害がない。
 *
 * 対象: 日次の記録だけ。設定（bodyclock_times 等）と写真は同期しない。
 *
 * 依存: common.js（YEStorage / getTodayKey）, auth.js（YEAuth）
 */

(function () {
    'use strict';

    var SYNC_ENDPOINT = 'https://kimito.link/api/app/exosome-sync';

    /**
     * 同期する記録の種類。
     * ★ここに設定系（bodyclock_times 等）を足さないこと。端末ごとに違ってよいもの。
     * ★写真（photolog / IndexedDB）も足さないこと。
     */
    var SYNC_PREFIXES = ['selfcare', 'mindcare', 'sleep', 'fatigue', 'skin', 'boost', 'meal', 'daily_quiz'];
    // daily_quiz（その日のクイズの {answered, correct}）は kimito.link のランキングの
    // 「クイズ」種目が数える（参加を選んだ人だけ。1日10問まで）。2026-11-12 追加。

    var DATE_RE = /^(\d{4}-\d{2}-\d{2})$/;

    /** localStorage から「日付 → その日の記録」を組み立てる。 */
    function collectLocalDays() {
        var byDate = {};
        for (var i = 0; i < localStorage.length; i++) {
            var raw = localStorage.key(i);
            if (!raw || raw.indexOf('ye_') !== 0) continue;
            var key = raw.slice(3); // ye_ を外す
            var idx = key.lastIndexOf('_');
            if (idx < 0) continue;
            var prefix = key.slice(0, idx);
            var date = key.slice(idx + 1);
            if (SYNC_PREFIXES.indexOf(prefix) < 0) continue;
            if (!DATE_RE.test(date)) continue;

            var val = YEStorage.get(key, null);
            if (val === null) continue;
            if (!byDate[date]) byDate[date] = {};
            byDate[date][prefix] = val;
        }
        return byDate;
    }

    /** サーバーから受け取った1日分を localStorage に書き戻す。 */
    function applyDayToLocal(date, dayObj) {
        if (!dayObj || typeof dayObj !== 'object') return;
        for (var prefix in dayObj) {
            if (!Object.prototype.hasOwnProperty.call(dayObj, prefix)) continue;
            if (SYNC_PREFIXES.indexOf(prefix) < 0) continue; // 知らない種類は書かない
            YEStorage.set(prefix + '_' + date, dayObj[prefix]);
        }
    }

    function authedFetch(method, body) {
        return YEAuth.getSyncToken().then(function (token) {
            if (!token) return null; // 未ログイン。何もしない。
            var opts = {
                method: method,
                headers: { 'Authorization': 'Bearer ' + token }
            };
            if (body) {
                opts.headers['Content-Type'] = 'application/json';
                opts.body = JSON.stringify(body);
            }
            return fetch(SYNC_ENDPOINT, opts).then(function (res) {
                if (!res.ok) throw new Error('sync ' + method + ' failed: ' + res.status);
                return res.json();
            });
        });
    }

    /* ───────────────────────────────────────────────────────────────────
     * 記録の持ち主（2026-12-23 全アプリ点検で発見）
     *
     * ★実損の型: A がログインして記録 → ログアウト（記録は端末に残る）→ 同じ端末で B が
     *   ログイン → sync() が端末の記録を「今ログインしている B」のアカウントへ送っていた。
     *   A の健康の記録が B のアカウントに混ざる。
     *
     * ★直し方: 端末の記録に「誰の記録か」の印（ye_records_owner = Clerk のユーザーID）を付ける。
     *   印と今の人が違うときは、端末の記録を送らずに「前の人の預かり」（ye_records_stash_<ID>）へ
     *   そのまま移し、画面からは外す。消さない（まだ送れていない日があっても失わない）。
     *   前の人がまたログインしたら、預かりを端末へ戻してから突き合わせる。
     * ★印が無い記録（ログインせずに付けた記録・この直しより前の記録）は、最初にログインした人のものにする
     *   （今までどおり。ゲストで付けてからログインする流れを壊さない）。
     * ★印と預かりは YEStorage.set を通さない（ゲストの関所に止められると、移したのに印が残らない）。
     * ─────────────────────────────────────────────────────────────────── */
    var OWNER_KEY = 'ye_records_owner';
    var STASH_PREFIX = 'ye_records_stash_';

    function readRaw(key) {
        try { var raw = localStorage.getItem(key); return raw ? JSON.parse(raw) : null; } catch (e) { return null; }
    }
    function writeRaw(key, value) {
        try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch (e) { return false; }
    }

    function recordsOwner() {
        var v = readRaw(OWNER_KEY);
        return typeof v === 'string' && v ? v : null;
    }

    /** 端末の記録キー（ye_<種類>_<日付>）を全部挙げる。 */
    function localRecordKeys() {
        var keys = [];
        for (var i = 0; i < localStorage.length; i++) {
            var raw = localStorage.key(i);
            if (!raw || raw.indexOf('ye_') !== 0) continue;
            var key = raw.slice(3);
            var idx = key.lastIndexOf('_');
            if (idx < 0) continue;
            if (SYNC_PREFIXES.indexOf(key.slice(0, idx)) < 0) continue;
            if (!DATE_RE.test(key.slice(idx + 1))) continue;
            keys.push(raw);
        }
        return keys;
    }

    /**
     * 端末の記録を前の持ち主の預かりへ移す。
     * ★預かりに書けたことを確かめてから端末のキーを外す（容量不足で書けなければ何も外さない）。
     * @returns {boolean} 移せたら true
     */
    function stashLocalRecords(ownerId) {
        var keys = localRecordKeys();
        if (keys.length === 0) return true;
        var stashKey = STASH_PREFIX + ownerId;
        var stash = readRaw(stashKey) || {};
        for (var i = 0; i < keys.length; i++) {
            var raw = localStorage.getItem(keys[i]);
            if (raw === null) continue;
            if (!Object.prototype.hasOwnProperty.call(stash, keys[i])) stash[keys[i]] = raw; // 預かりにある分を古い端末の値で上書きしない
        }
        if (!writeRaw(stashKey, stash)) return false;
        for (var j = 0; j < keys.length; j++) localStorage.removeItem(keys[j]);
        return true;
    }

    /** 自分の預かりがあれば端末へ戻す（端末に同じキーがあるときは端末を優先）。 */
    function restoreStash(userId) {
        var stashKey = STASH_PREFIX + userId;
        var stash = readRaw(stashKey);
        if (!stash || typeof stash !== 'object') return false;
        for (var k in stash) {
            if (!Object.prototype.hasOwnProperty.call(stash, k)) continue;
            if (localStorage.getItem(k) !== null) continue;
            try { localStorage.setItem(k, stash[k]); } catch (e) { return false; } // 戻しきれなければ預かりは残す
        }
        localStorage.removeItem(stashKey);
        return true;
    }

    /**
     * 今ログインしている人に端末の記録を合わせる。
     * @returns {{ok:boolean, switched:boolean}} ok=false のときは送受信しない
     */
    function claimLocalRecords(userId) {
        var owner = recordsOwner();
        var switched = false;
        if (owner && owner !== userId) {
            if (!stashLocalRecords(owner)) return { ok: false, switched: false };
            switched = true;
        }
        if (owner !== userId && !writeRaw(OWNER_KEY, userId)) return { ok: false, switched: switched };
        if (restoreStash(userId)) switched = true;
        return { ok: true, switched: switched };
    }

    /** 端末の記録が今ログインしている人のものか（送る前の確かめ）。印が無ければ未確認なので送らない。 */
    function ownsLocalRecords() {
        if (typeof YEAuth === 'undefined' || !YEAuth.getUserId) return Promise.resolve(false);
        return YEAuth.getUserId().then(function (uid) {
            return !!uid && recordsOwner() === uid;
        });
    }

    /**
     * サーバーとローカルを突き合わせる。
     * - サーバーにしか無い日付 → ローカルへ書く（機種変更・2台目の初回）
     * - ローカルにしか無い日付 → サーバーへ送る
     * - 両方にある日付 → 触らない（サーバーの内容が正。日付キー単位の後勝ち）
     * ★先に claimLocalRecords で持ち主を合わせる。前の人の記録は送らない。
     */
    function sync() {
        if (typeof YEAuth === 'undefined' || !YEAuth.isSignedIn() || !YEAuth.getUserId) {
            return Promise.resolve({ skipped: true });
        }

        return YEAuth.getUserId().then(function (uid) {
            if (!uid) return { skipped: true };
            var claim = claimLocalRecords(uid);
            if (!claim.ok) return { skipped: true };
            return syncOwned().then(function (result) {
                result = result || {};
                result.switched = claim.switched;
                return result;
            });
        });
    }

    function syncOwned() {
        var local = collectLocalDays();

        return authedFetch('GET').then(function (res) {
            if (!res || !res.ok) return { skipped: true };
            var remote = res.days || {};

            // サーバー → ローカル
            for (var date in remote) {
                if (!Object.prototype.hasOwnProperty.call(remote, date)) continue;
                if (local[date]) continue; // 両方にある日は触らない
                try {
                    applyDayToLocal(date, JSON.parse(remote[date]));
                } catch (e) { /* 壊れた1日分は飛ばす。他の日を巻き添えにしない。 */ }
            }

            // ローカル → サーバー
            var toPush = {};
            var pushCount = 0;
            for (var d in local) {
                if (!Object.prototype.hasOwnProperty.call(local, d)) continue;
                if (remote[d]) continue;
                toPush[d] = JSON.stringify(local[d]);
                pushCount++;
            }
            if (pushCount === 0) return { pulled: true, pushed: 0 };
            return authedFetch('POST', { days: toPush }).then(function () {
                return { pulled: true, pushed: pushCount };
            });
        });
    }

    /**
     * 1日分だけ送る（記録した直後に呼ぶ）。
     * ★失敗しても投げっぱなしにしない代わりに、画面には出さない。
     *   記録は既に端末に確定しているので、次回の sync() で拾える。
     */
    function pushToday() {
        if (typeof YEAuth === 'undefined' || !YEAuth.isSignedIn()) {
            return Promise.resolve({ skipped: true });
        }
        return ownsLocalRecords().then(function (owns) {
            // ★持ち主が今の人でなければ送らない（次の sync() が持ち主を合わせてから送る）。
            if (!owns) return { skipped: true };
            var date = getTodayKey();
            var local = collectLocalDays();
            if (!local[date]) return { skipped: true };

            var days = {};
            days[date] = JSON.stringify(local[date]);
            return authedFetch('POST', { days: days });
        }).catch(function () {
            return { failed: true }; // 黙って諦める。次の機会に送る。
        });
    }

    /* ───────────────────────────────────────────────────────────────────
     * kimito.link ハブへの利用サマリ送信
     *
     * 「1ログインで全サービス」の共通アカウント基盤で、各サービスの利用状況を
     * kimito.link のダッシュボードに横断表示する（＝パスポートカード）。
     *
     * 受け口: kimitolink-linktree/app/api/hub/summary/route.ts
     * 契約:   kimitolink-linktree/docs/KIMITO-LINK-HUB-STRATEGY-DESIGN.md
     *
     * ★このファイルの原則をそのまま守る:
     *   未ログインなら何もしない / 失敗しても画面に出さない / 記録本体を巻き添えにしない。
     * ─────────────────────────────────────────────────────────────────── */

    var HUB_SUMMARY_URL = 'https://kimito.link/api/hub/summary';
    var HUB_APP_KEY = 'exosome';
    var HUB_LAST_SENT_KEY = 'hub_last_sent';
    var HUB_TIMEOUT_MS = 5000;

    /**
     * ★受け口が黙って捨てる値を、送る前に弾く。
     *
     *   kimito.link 側 lib/hub-metadata.ts は、送った項目が**全部**濾されると
     *   既存サマリを空 {} で上書きし、しかも {ok:true} を返す。
     *   ＝ 200 を見ても「保存された」とは限らない。
     *
     *   count : 数値のみ・負値と非有限は捨てる・小数は切り捨て
     *   label : 1〜40文字・★半角スペースと制御文字を1つでも含むと捨てる
     */
    function hubSendableCount(v) {
        return typeof v === 'number' && isFinite(v) && v >= 0;
    }

    function hubSendableLabel(v) {
        if (typeof v !== 'string' || v.length < 1 || v.length > 40) return false;
        for (var i = 0; i < v.length; i++) {
            var c = v.charCodeAt(i);
            if (c <= 0x20 || c === 0x7f) return false;
        }
        return true;
    }

    /**
     * 利用サマリをハブへ送る（best-effort）。
     *
     * ★呼ぶ側は待たないこと（記録の保存を遅らせない）。
     * ★★app_total_days は使わない。書き込みが src/index.html:91 の1箇所だけで、
     *   トップページを開いた日しか加算されない既存バグがあるため
     *   （garden.js のバッジと me.js の表示が実態より少なく出る）。
     *   記録から数えた collectLocalDays() の日数が正しい。
     */
    function pushHubSummary() {
        try {
            if (typeof YEAuth === 'undefined' || !YEAuth.isSignedIn()) return Promise.resolve({ skipped: true });

            var days = Object.keys(collectLocalDays()).length;
            var streak = YEStorage.get('app_streak', 0);
            if (!hubSendableCount(days) || !hubSendableCount(streak)) return Promise.resolve({ skipped: true });
            if (!hubSendableLabel('記録日数') || !hubSendableLabel('連続')) return Promise.resolve({ skipped: true });

            var summary = {
                count: Math.floor(days),
                label: '記録日数',
                count2: Math.floor(streak),
                label2: '連続'
            };

            // ★同じ内容を続けて送らない（受け口は毎回 Clerk API を2回叩く）。
            var fingerprint = summary.count + '/' + summary.count2;
            if (YEStorage.get(HUB_LAST_SENT_KEY, null) === fingerprint) {
                return Promise.resolve({ skipped: true });
            }

            // ★前の人の記録の日数を今の人のパスポートに出さない（持ち主が合っているときだけ送る）。
            return ownsLocalRecords().then(function (owns) {
                if (!owns) return null;
                return YEAuth.getSyncToken();
            }).then(function (token) {
                if (!token) return { skipped: true }; // 未ログイン・持ち主違い。何もしない。
                var opts = {
                    method: 'POST',
                    // ★Cookie は送らない。受け口は credentials を許可していない。
                    //   独自ヘッダも足さない（許可は Authorization と Content-Type のみ）。
                    headers: {
                        'Authorization': 'Bearer ' + token,
                        'Content-Type': 'application/json'
                    },
                    body: JSON.stringify({ appKey: HUB_APP_KEY, summary: summary })
                };
                if (typeof AbortSignal !== 'undefined' && AbortSignal.timeout) {
                    opts.signal = AbortSignal.timeout(HUB_TIMEOUT_MS);
                }
                return fetch(HUB_SUMMARY_URL, opts).then(function (res) {
                    // ★リトライしない。次の記録で上書きされる。
                    if (res.ok) YEStorage.set(HUB_LAST_SENT_KEY, fingerprint);
                    return { sent: res.ok };
                });
            }).catch(function () {
                return { failed: true }; // 黙って諦める。記録は端末にある。
            });
        } catch (e) {
            return Promise.resolve({ failed: true });
        }
    }

    /**
     * ケア棚の「見せる」分を kimito.link へ送る（2026-12-08〜。shelf.js の ShelfScreen から呼ぶ）。
     * shelf は shelfPublicHabits() の戻り値＝決まった6つの習慣の「続けてる」だけ。
     * 見せるのをやめたときは { habits: [], best: null } を送る（受け口が消す）。
     * ★本人が選んだ操作の結果なので、ほかの同期と違って成否を返す（画面で正直に伝える）。
     */
    function pushShelf(shelf) {
        // ★失敗の理由を返す（2026-12-22 実損）。未ログインでも「電波のよいところで」と出ていて、
        //   Wi-Fi につながっている人を迷わせた。未ログインは reason: 'signed-out' で返し、画面がログインへ案内する。
        if (typeof YEAuth === 'undefined' || !YEAuth.isSignedIn()) return Promise.resolve({ ok: false, reason: 'signed-out' });
        return authedFetch('POST', { shelf: { habits: shelf.habits || [], best: shelf.best || null } }).then(function (res) {
            if (res === null) return { ok: false, reason: 'signed-out' }; // Clerk のセッションが無い（軽いフラグだけ残っていた）
            return { ok: !!(res && res.ok), reason: res && res.ok ? undefined : 'failed' };
        }).catch(function (e) {
            var m = e && e.message ? e.message : '';
            if (/ 401$/.test(m)) return { ok: false, reason: 'signed-out' };
            return { ok: false, reason: 'failed' };
        });
    }

    window.YESync = {
        sync: sync,
        pushToday: pushToday,
        pushShelf: pushShelf,
        pushHubSummary: pushHubSummary,
        _collectLocalDays: collectLocalDays, // 検証用
        _claimLocalRecords: claimLocalRecords // 検証用
    };
})();
