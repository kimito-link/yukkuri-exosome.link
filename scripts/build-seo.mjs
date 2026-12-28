#!/usr/bin/env node
/**
 * build-seo.mjs — exosome.kimito.link の「検索エンジンが辿れる道」を src/ から作る。
 *
 * ■ なぜ要るか（2026-11-09 本番実測）
 *   - /sitemap.xml が 404。basics/・treatment/ などの解説ページを検索エンジンへ知らせる一覧が無かった。
 *   - 24ページ中21ページに canonical（代表URL）が無かった。旧ドメイン yukkuri-exosome.link は 308 で
 *     こちらへ来るが、代表URLの宣言が無いと評価が分かれやすい。
 *   - robots.txt は Cloudflare の自動分だけで、sitemap の場所を書いていなかった。
 *
 * ■ 何をするか
 *   1. src/**\/index.html のうち canonical が無いものに、場所から作った代表URLを足す（あるものは触らない）
 *   2. src/sitemap.xml を作る（自分専用の画面 PERSONAL は載せない）
 *   3. src/robots.txt を作る
 *   4. （2026-12-05 追加）解説記事の一覧 /articles/ の中身を、各記事の JSON-LD（Article）から作る。
 *      ヘッダーの「記事」とパンくずが指していた /#articles はトップ（アプリ画面）に無く、行き止まりだった。
 *   5. （同）各解説記事の見出しの下に、JSON-LD の dateModified から「更新日」を出す（日付の正本は JSON-LD の1か所）。
 *   6. （同）用語集 /glossary/ の用語を、src/js/glossary.js の GLOSSARY_TERMS から HTML に書き出す。
 *      これまで本文は JS で描くだけで、HTML には用語が1つも無かった（検索エンジン・JS無しの環境から読めない）。
 *      JS は読み込み後に同じ場所を描き直すので、見た目と操作（検索・絞り込み・開閉）は変わらない。
 *
 *   4〜6 は HTML の中の <!-- seo:名前:start --> 〜 <!-- seo:名前:end --> の間だけを書き換える（手で書き換えない）。
 *
 * 使い方: node scripts/build-seo.mjs          # 書き込む
 *         node scripts/build-seo.mjs --check  # 書き込まずに、ずれていたら exit 1（test から呼ぶ）
 */
import { readFileSync, writeFileSync, readdirSync, statSync, existsSync } from "node:fs";
import { join, relative, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import vm from "node:vm";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
export const SRC = join(ROOT, "src");
export const ORIGIN = "https://exosome.kimito.link";
/** ログインした本人だけの画面。検索結果に出しても役に立たないので sitemap に載せない（ページ自体は触らない）。 */
export const PERSONAL = new Set(["/me/", "/garden/", "/boost/", "/shelf/"]);

/** src 相対の index.html → 公開パス（/ や /basics/what-is-exosome/）。 */
export function pathOf(rel) {
  const p = rel.replace(/\\/g, "/").replace(/index\.html$/, "");
  return "/" + p;
}

/** canonical が無ければ </title> の直後に足す。 */
export function addCanonical(html, url) {
  if (/rel="canonical"/.test(html)) return html;
  const m = html.match(/<\/title>/);
  if (!m) return html;
  const i = m.index + m[0].length;
  return html.slice(0, i) + `\n    <link rel="canonical" href="${url}">` + html.slice(i);
}

export function renderSitemap(paths) {
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    "<!-- 自動生成: node scripts/build-seo.mjs（手で書き換えない） -->",
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    // lastmod は解説記事の JSON-LD dateModified（日付の正本）だけから出す。無いページには書かない
    // （IndexNow の週1送信 scripts/indexnow-submit.mjs が lastmod で「最近変わったページ」を選ぶ）。
    ...paths.map((e) => {
      const { path, lastmod } = typeof e === "string" ? { path: e } : e;
      const lm = lastmod && /^\d{4}-\d{2}-\d{2}/.test(lastmod) ? `<lastmod>${lastmod.slice(0, 10)}</lastmod>` : "";
      return `  <url><loc>${ORIGIN}${path}</loc>${lm}</url>`;
    }),
    "</urlset>",
    "",
  ].join("\n");
}

export const ROBOTS = `User-agent: *\nAllow: /\n\nSitemap: ${ORIGIN}/sitemap.xml\n`;

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (name === "index.html") out.push(p);
  }
  return out;
}

const esc = (s) =>
  String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** <!-- seo:name:start -->…<!-- seo:name:end --> の間を inner に置き換える。目印が無ければそのまま返す。 */
export function fillBlock(html, name, inner) {
  const start = `<!-- seo:${name}:start -->`;
  const end = `<!-- seo:${name}:end -->`;
  const a = html.indexOf(start);
  const b = html.indexOf(end);
  if (a < 0 || b < a) return html;
  return html.slice(0, a + start.length) + inner + html.slice(b);
}

/** ページの JSON-LD のうち @type が Article のものを返す（無ければ null）。 */
export function readArticleLd(html) {
  const re = /<script type="application\/ld\+json">([\s\S]*?)<\/script>/g;
  let m;
  while ((m = re.exec(html))) {
    try {
      const j = JSON.parse(m[1]);
      if (j && j["@type"] === "Article") return j;
    } catch {
      /* 壊れた JSON-LD は別の検査の仕事。ここでは読み飛ばす */
    }
  }
  return null;
}

/** 2026-12-05 → 2026年12月5日 */
export function jaDate(iso) {
  const [y, mo, d] = iso.split("-").map(Number);
  return `${y}年${mo}月${d}日`;
}

/** 記事の見出しの下に出す日付。JSON-LD にある日付だけを出す（無い日付は作らない）。 */
export function renderDates(ld) {
  const parts = [];
  if (ld.datePublished) parts.push(`公開日: <time datetime="${esc(ld.datePublished)}">${jaDate(ld.datePublished)}</time>`);
  if (ld.dateModified) parts.push(`更新日: <time datetime="${esc(ld.dateModified)}">${jaDate(ld.dateModified)}</time>`);
  return parts.length ? `<p class="article__date">${parts.join(" ／ ")}</p>` : "";
}

/** 記事の h1 の直後に日付の目印が無ければ足し、中身を JSON-LD から入れる。 */
export function addArticleDates(html, ld) {
  const inner = renderDates(ld);
  if (!inner) return html;
  if (!html.includes("<!-- seo:dates:start -->")) {
    const h = html.indexOf('<header class="article__header">');
    if (h < 0) return html;
    const close = html.indexOf("</h1>", h);
    if (close < 0) return html;
    const i = close + "</h1>".length;
    html = html.slice(0, i) + "\n                    <!-- seo:dates:start --><!-- seo:dates:end -->" + html.slice(i);
  }
  return fillBlock(html, "dates", inner);
}

/** 一覧での並び（読む順）。ここに無い記事は各分類の最後にパス順で並ぶ（足し忘れても一覧からは漏れない）。 */
export const ARTICLE_ORDER = [
  "/basics/what-is-exosome/",
  "/basics/vs-supernatant/",
  "/basics/vs-stem-cell/",
  "/treatment/types/",
  "/treatment/choose/",
];
/** 分類（JSON-LD の articleSection）の並びと、一覧ページでの見出し・アンカー。 */
export const SECTIONS = [
  { name: "基礎", id: "basics", title: "基礎：エクソソームを知る" },
  { name: "施術", id: "treatment", title: "施術：点滴・注射を考える前に" },
];

function sortArticles(arts) {
  const rank = (p) => {
    const i = ARTICLE_ORDER.indexOf(p);
    return i < 0 ? ARTICLE_ORDER.length : i;
  };
  return [...arts].sort((a, b) => rank(a.path) - rank(b.path) || a.path.localeCompare(b.path));
}

function groupBySection(arts) {
  const known = SECTIONS.map((s) => ({ ...s, items: [] }));
  const other = [];
  for (const a of sortArticles(arts)) {
    const s = known.find((k) => k.name === a.section);
    (s ? s.items : other).push(a);
  }
  const groups = known.filter((g) => g.items.length);
  if (other.length) groups.push({ name: "その他", id: "others", title: "その他", items: other });
  return groups;
}

/** /articles/ の一覧（見出し・カード）。 */
export function renderArticlesList(arts) {
  const groups = groupBySection(arts);
  return (
    "\n" +
    groups
      .map(
        (g) => `                <section class="article__section" id="${g.id}">
                    <h2 class="article__h2">${esc(g.title)}</h2>
                    <div class="cards">
${g.items
  .map(
    (a) => `                        <a href="..${a.path}" class="card">
                            <div class="card__inner">
                                <h3 class="card__title">${esc(a.headline)}</h3>
                                <p class="card__desc">${esc(a.description)}</p>
${a.dateModified ? `                                <p class="article__date"><time datetime="${esc(a.dateModified)}">${jaDate(a.dateModified)}</time> 更新</p>\n` : ""}                                <span class="card__cta">読む →</span>
                            </div>
                        </a>`,
  )
  .join("\n")}
                    </div>
                </section>`,
      )
      .join("\n") +
    "\n                "
  );
}

const ldScript = (obj) =>
  `<script type="application/ld+json">\n${JSON.stringify(obj, null, 2)}\n    </script>`;

/** /articles/ の JSON-LD（パンくず＋記事の並び）。 */
export function renderArticlesLd(arts) {
  const url = `${ORIGIN}/articles/`;
  const ordered = groupBySection(arts).flatMap((g) => g.items);
  return (
    "\n    " +
    ldScript({
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "ホーム", item: `${ORIGIN}/` },
        { "@type": "ListItem", position: 2, name: "解説記事", item: url },
      ],
    }) +
    "\n    " +
    ldScript({
      "@context": "https://schema.org",
      "@type": "ItemList",
      name: "エクソソームの解説記事一覧",
      url,
      numberOfItems: ordered.length,
      itemListElement: ordered.map((a, i) => ({
        "@type": "ListItem",
        position: i + 1,
        url: ORIGIN + a.path,
        name: a.headline,
      })),
    }) +
    "\n    "
  );
}

/** src/js/glossary.js から用語の配列を取り出す（データの正本はあのファイルだけ。ここに写さない）。 */
export function loadGlossary(file = join(SRC, "js", "glossary.js")) {
  const code = readFileSync(file, "utf8") + "\n;globalThis.__seo = { terms: GLOSSARY_TERMS };";
  const ctx = { document: { addEventListener() {}, getElementById() { return null; } } };
  vm.createContext(ctx);
  vm.runInContext(code, ctx, { filename: file });
  return ctx.__seo.terms;
}

const stripTags = (s) => String(s).replace(/<[^>]*>/g, "");

/** 用語集の HTML（JS が描くものと同じ部品名。JS は読み込み後にここを描き直す）。 */
export function renderGlossaryList(terms) {
  return (
    "\n" +
    terms
      .map(
        (t) => `                        <article class="glossary__item" data-term="${esc(t.term)}">
                            <header class="glossary__item-header">
                                <h2 class="glossary__item-term">${esc(t.term)} <span class="glossary__item-reading">${esc(t.reading)}</span></h2>
                                <span class="glossary__item-category">${esc(t.category)}</span>
                                <span class="glossary__item-toggle">▼</span>
                            </header>
                            <div class="glossary__item-body">
                                <div class="glossary__item-content">
                                    <p class="glossary__item-text">${t.explanation}</p>${
                                      t.related && t.related.length
                                        ? `
                                    <div class="glossary__item-related">
                                        <span class="glossary__item-related-label">関連用語：</span>
                                        ${t.related.map((r) => `<span class="glossary__item-related-tag" data-term="${esc(r)}">${esc(r)}</span>`).join("")}
                                    </div>`
                                        : ""
                                    }
                                </div>
                            </div>
                        </article>`,
      )
      .join("\n") +
    "\n                    "
  );
}

/** 用語集の JSON-LD（DefinedTermSet）。説明文はタグを外した文字だけ。 */
export function renderGlossaryLd(terms) {
  const url = `${ORIGIN}/glossary/`;
  return (
    "\n    " +
    ldScript({
      "@context": "https://schema.org",
      "@type": "DefinedTermSet",
      name: "エクソソーム用語集",
      url,
      inLanguage: "ja",
      hasDefinedTerm: terms.map((t) => ({
        "@type": "DefinedTerm",
        name: t.term,
        description: stripTags(t.explanation),
        inDefinedTermSet: url,
      })),
    }) +
    "\n    "
  );
}

/** @returns {{file:string,next:string}[]} 書き込みが要るもの */
export function plan() {
  const files = walk(SRC).sort();
  const writes = [];
  const listed = [];
  const pages = files.map((f) => ({ f, path: pathOf(relative(SRC, f)), cur: readFileSync(f, "utf8") }));
  const articles = [];
  for (const p of pages) {
    if (/name="robots"[^>]*noindex/.test(p.cur)) continue;
    const ld = readArticleLd(p.cur);
    if (ld) {
      p.ld = ld;
      articles.push({
        path: p.path,
        headline: ld.headline,
        description: ld.description,
        dateModified: ld.dateModified,
        section: ld.articleSection,
      });
    }
  }
  let glossary = null;
  for (const { f, path, cur, ld } of pages) {
    if (/name="robots"[^>]*noindex/.test(cur)) continue;
    let next = addCanonical(cur, ORIGIN + path);
    if (ld) next = addArticleDates(next, ld);
    if (path === "/articles/") {
      next = fillBlock(next, "articles-list", renderArticlesList(articles));
      next = fillBlock(next, "articles-ld", renderArticlesLd(articles));
    }
    if (path === "/glossary/") {
      glossary ??= loadGlossary();
      next = fillBlock(next, "glossary-list", renderGlossaryList(glossary));
      next = fillBlock(next, "glossary-count", `${glossary.length}件の用語`);
      next = fillBlock(next, "glossary-ld", renderGlossaryLd(glossary));
    }
    if (next !== cur) writes.push({ file: f, next });
    if (!PERSONAL.has(path)) listed.push({ path, lastmod: ld?.dateModified });
  }
  listed.sort((a, b) => (a.path === "/" ? -1 : b.path === "/" ? 1 : a.path.localeCompare(b.path)));
  for (const [name, body] of [["sitemap.xml", renderSitemap(listed)], ["robots.txt", ROBOTS]]) {
    const f = join(SRC, name);
    if (!existsSync(f) || readFileSync(f, "utf8") !== body) writes.push({ file: f, next: body });
  }
  return writes;
}

const isMain = process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url;
if (isMain) {
  const writes = plan();
  if (process.argv.includes("--check")) {
    if (writes.length) {
      console.error(`[build-seo] ${writes.length} ファイルが古い（node scripts/build-seo.mjs で作り直す）:`);
      for (const w of writes) console.error("  - " + relative(ROOT, w.file));
      process.exit(1);
    }
    console.log("[build-seo] ✓ canonical・sitemap.xml・robots.txt は最新です");
  } else {
    for (const w of writes) writeFileSync(w.file, w.next);
    console.log(`[build-seo] ${writes.length} ファイルを書き込みました`);
  }
}
