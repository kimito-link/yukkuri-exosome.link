// 検索用の道（canonical・sitemap.xml・robots.txt）が src/ とずれていないかの契約テスト。
// ★なぜ要るか（2026-11-09）: 本番で /sitemap.xml が 404、24ページ中21ページに canonical が無かった。
//   ページを足したのに build-seo を走らせ忘れると、ここで赤になる。
import { test } from "node:test";
import assert from "node:assert/strict";
import { plan, addCanonical, pathOf, renderSitemap, PERSONAL } from "../scripts/build-seo.mjs";

test("src/ の canonical・sitemap.xml・robots.txt が最新（node scripts/build-seo.mjs 済み）", () => {
  assert.deepEqual(plan().map((w) => w.file), []);
});

test("canonical は無いときだけ足し、あるものは書き換えない", () => {
  assert.match(addCanonical("<title>t</title>", "https://x/a/"), /<link rel="canonical" href="https:\/\/x\/a\/">/);
  const own = '<title>t</title><link rel="canonical" href="https://x/own/">';
  assert.equal(addCanonical(own, "https://x/a/"), own);
});

test("場所から公開パスを作る", () => {
  assert.equal(pathOf("index.html"), "/");
  assert.equal(pathOf("basics/what-is-exosome/index.html"), "/basics/what-is-exosome/");
});

test("自分専用の画面は sitemap に載せない", () => {
  const xml = renderSitemap(["/", "/basics/"]);
  for (const p of PERSONAL) assert.ok(!xml.includes(p));
  assert.ok(xml.includes("<loc>https://exosome.kimito.link/basics/</loc>"));
});

// ★2026-12-05: ヘッダーの「記事」とパンくずが /#articles（トップ＝アプリ画面に無い）を指して行き止まりだった。
//   一覧 /articles/ は各記事の JSON-LD から作る。記事を足しても一覧から漏れない・行き止まりに戻らないことを見張る。
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { SRC, readArticleLd, loadGlossary, fillBlock, renderDates } from "../scripts/build-seo.mjs";

function htmlFiles(dir, out = []) {
  for (const n of readdirSync(dir)) {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) htmlFiles(p, out);
    else if (n === "index.html") out.push(p);
  }
  return out;
}

test("解説記事（JSON-LD Article）はすべて /articles/ に載り、更新日が見える", () => {
  const list = readFileSync(join(SRC, "articles", "index.html"), "utf8");
  let n = 0;
  for (const f of htmlFiles(SRC)) {
    const html = readFileSync(f, "utf8");
    const ld = readArticleLd(html);
    if (!ld) continue;
    n++;
    const path = ld.url.replace("https://exosome.kimito.link", "");
    assert.ok(list.includes(`href="..${path}"`), `${path} が一覧に無い`);
    if (ld.dateModified) assert.ok(html.includes(`<time datetime="${ld.dateModified}">`), `${path} に更新日が出ていない`);
  }
  assert.ok(n >= 5, "解説記事が見つからない");
  assert.match(list, /"@type": "ItemList"/);
  assert.match(list, /"@type": "BreadcrumbList"/);
});

test("どこからも /#articles（存在しない場所）へリンクしない", () => {
  for (const f of [...htmlFiles(SRC), join(SRC, "js", "common.js")]) {
    assert.ok(!readFileSync(f, "utf8").includes("#articles"), `${f} に #articles が残っている`);
  }
});

test("用語集の用語が HTML に書き出されている（JS が無くても読める）", () => {
  const html = readFileSync(join(SRC, "glossary", "index.html"), "utf8");
  const terms = loadGlossary();
  assert.ok(terms.length > 10);
  for (const t of terms) assert.ok(html.includes(`data-term="${t.term}"`), `${t.term} が HTML に無い`);
  assert.match(html, /"@type": "DefinedTermSet"/);
});

test("日付は JSON-LD にあるものだけを出す（無い日付は作らない）", () => {
  assert.equal(renderDates({}), "");
  assert.match(renderDates({ dateModified: "2026-12-05" }), /更新日: <time datetime="2026-12-05">2026年12月5日<\/time>/);
  assert.ok(!renderDates({ dateModified: "2026-12-05" }).includes("公開日"));
  assert.equal(fillBlock("a<!-- seo:x:start -->old<!-- seo:x:end -->b", "x", "new"), "a<!-- seo:x:start -->new<!-- seo:x:end -->b");
});
