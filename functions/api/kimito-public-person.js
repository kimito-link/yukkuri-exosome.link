/**
 * kimito.link の公開ページから、その人の表示名・プロフィール写真を読む（無料。X は呼ばない）。
 *
 * GET /api/kimito-public-person?u=abc,def
 *   → { people: { abc: { username, name, profileImage } } }
 *
 * ★公開ページがある人だけ返す。先に kimito.link の /api/public-page/exists で
 *   「公開ページがあるか」を聞き、true の人だけページを読む（非公開にした人・退会した人は返さない）。
 * ★読むのは誰でも見られる公開ページの HTML だけ。Clerk の鍵も X の鍵も使わない。書き込みもしない。
 * ★ゆっくりエクソソームは静的サイトで、ブラウザから kimito.link の HTML は読めない（CORS）ので、
 *   同じ場所のこの受け口が代わりに読む。
 */

const EXISTS_URL = "https://kimito.link/api/public-page/exists";
const NAME_RE = /^[a-z0-9_]{1,15}$/;
const MAX_NAMES = 10;

const HEADERS = {
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "public, max-age=60",
};

export function parseNames(raw) {
  return [...new Set(
    String(raw ?? "")
      .split(",")
      .map((s) => s.trim().replace(/^[@＠]+/, "").toLowerCase())
      .filter((s) => NAME_RE.test(s)),
  )].slice(0, MAX_NAMES);
}

function decodeEntities(s) {
  return String(s)
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

function safeImage(url) {
  if (typeof url !== "string") return "";
  try {
    const u = new URL(url);
    if (u.protocol !== "https:") return "";
    if (u.hostname === "pbs.twimg.com" || u.hostname === "img.clerk.com") return u.href;
  } catch { /* 形が違えば写真なし */ }
  return "";
}

/** 公開ページの HTML から表示名と写真を取り出す。見つからなければ null。 */
export function parsePublicPersonHtml(html, username) {
  const key = String(username || "").toLowerCase();
  if (!html || !key) return null;
  let name = "";
  let image = "";

  // 1) 構造化データ（Person）: name と image
  const ld = html.match(/"@type":"Person","name":"((?:[^"\\]|\\.)*)","alternateName":"@([^"]+)"[\s\S]{0,2000}?"image":"([^"]+)"/);
  if (ld && ld[2].toLowerCase() === key) {
    try { name = JSON.parse('"' + ld[1] + '"'); } catch { name = ld[1]; }
    image = ld[3].replace(/\\\//g, "/");
  }

  // 2) 題名: 「表示名 (@ID) | kimito.link」
  if (!name) {
    const og = html.match(/<meta property="og:title" content="([^"]*)"/);
    const t = og ? decodeEntities(og[1]) : "";
    const m = t.match(/^(.*)\s\(@([^)]+)\)\s\|\s*kimito\.link\s*$/);
    if (m && m[2].toLowerCase() === key) name = m[1].trim();
  }

  if (!image) {
    const img = html.match(/https:\/\/pbs\.twimg\.com\/profile_images\/[^"'\\\s]+/);
    if (img) image = img[0];
  }

  if (!name) return null;
  return { username: key, name, profileImage: safeImage(image) };
}

async function readPerson(username, fetchImpl) {
  const res = await fetchImpl("https://kimito.link/" + encodeURIComponent(username) + "/", {
    headers: { Accept: "text/html" },
  });
  if (!res.ok) return null;
  const html = await res.text();
  return parsePublicPersonHtml(html, username);
}

export async function lookupPublicPeople(names, fetchImpl = fetch) {
  const people = {};
  const checked = [];
  const openPages = [];
  if (names.length === 0) return { people, checked, open: openPages };
  let pages = null;
  try {
    const res = await fetchImpl(EXISTS_URL + "?u=" + names.map(encodeURIComponent).join(","));
    if (res.ok) {
      const body = await res.json();
      pages = body && typeof body.pages === "object" && body.pages ? body.pages : {};
    }
  } catch { /* 聞けなければ誰も確かめられていない */ }
  if (!pages) return { people, checked, open: openPages };
  for (const n of names) if (typeof pages[n] === "boolean") checked.push(n);
  const open = names.filter((n) => pages[n] === true);
  openPages.push(...open);
  await Promise.all(open.map(async (n) => {
    try {
      const p = await readPerson(n, fetchImpl);
      if (p) people[n] = p;
    } catch { /* 読めなければ入れない */ }
  }));
  return { people, checked, open: openPages };
}

export async function onRequestGet({ request }) {
  const names = parseNames(new URL(request.url).searchParams.get("u"));
  const { people, checked, open } = await lookupPublicPeople(names);
  return new Response(JSON.stringify({ people, checked, open }), { status: 200, headers: HEADERS });
}
