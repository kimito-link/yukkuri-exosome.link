/**
 * GET /api/store-version → { "ios": "0.2.1" }（Cloudflare Pages Functions）
 *
 * App Store で「いま入手できる」版を Apple の公開 lookup から読む。
 * 画面の更新案内（src/js/app-update.js）は、この版が app-release.json の shell.ios に
 * 届いているときだけ案内を出す＝審査中・公開待ちの版では出さない。
 * 読めないときは { "ios": null } を返す（案内は出ない・アプリはふつうに使える）。
 */
const APP_ID = '6775201794';
const LOOKUP = `https://itunes.apple.com/lookup?id=${APP_ID}&country=jp`;
const VERSION_RE = /^\d+(\.\d+){0,3}$/;

export async function onRequestGet(context) {
  const cache = caches.default;
  const cacheKey = new Request(new URL('/api/store-version?cache=1', context.request.url).toString());
  try {
    const hit = await cache.match(cacheKey);
    if (hit) return hit;
  } catch (e) {}

  let ios = null;
  try {
    const res = await fetch(LOOKUP, { headers: { accept: 'application/json' } });
    if (res.ok) {
      const data = await res.json();
      const v = data && Array.isArray(data.results) && data.results[0] && data.results[0].version;
      if (typeof v === 'string' && VERSION_RE.test(v)) ios = v;
    }
  } catch (e) {}

  const res = new Response(JSON.stringify({ ios }), {
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': ios ? 'public, max-age=600' : 'no-store',
    },
  });
  if (ios) {
    try { context.waitUntil(cache.put(cacheKey, res.clone())); } catch (e) {}
  }
  return res;
}
