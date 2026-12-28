// sitemap の lastmod を「中身が変わった日」にする配線の見張り（Issue web-ios-android#574）。
// 以前は lastmod が解説記事の dateModified がある5ページだけで、残り19ページは IndexNow の週1送信に1件も載らなかった。
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

test("sitemap の全ページが sitemap-sources.json の規則に当たり、元ファイルもある", () => {
  const out = execFileSync(
    "node",
    ["scripts/sitemap-lastmod.mjs", "--sources", "sitemap-sources.json", "--check-map", "src/sitemap.xml"],
    { encoding: "utf8" },
  );
  assert.match(out, /ページとも対応表にあり/);
});

test("build:pages は dist の sitemap に git の日付を入れる", () => {
  const pkg = JSON.parse(readFileSync("package.json", "utf8"));
  assert.match(pkg.scripts["build:pages"], /&& node scripts\/sitemap-lastmod\.mjs --sources sitemap-sources\.json dist\/sitemap\.xml$/);
});

test("deploy-pages.yml は git の履歴をすべて取る（浅いと止まる）", () => {
  assert.match(readFileSync(".github/workflows/deploy-pages.yml", "utf8"), /uses: actions\/checkout@v4\n\s+with:\n(?:\s+#[^\n]*\n)*\s+fetch-depth: 0/);
});
