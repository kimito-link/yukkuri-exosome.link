// ★AIスロップの型を、このリポの画面ぜんぶで「ゼロのまま」にする（2026-12-08 りんく「全体設計としてこれにならないようにして」）。
// 元の資料: clockmaker「AIで失敗しがちなHTMLコーディング」https://speakerdeck.com/clockmaker/261205-ai-slop
// no-regression の check-ai-slop.mjs（web-ios-android）は PR の「足した行」だけを見る。
// ここは 2026-12-08 に全ページから一度消した型を、昔の行も含めてファイル全体で見張る（戻ったら赤）。
// 判定の正本・型のID: https://github.com/kimito-link/web-ios-android/blob/main/docs/ai-rules/21_NO_AI_SLOP.md
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const SRC = join(ROOT, 'src');

function walk(dir, exts, out = []) {
  for (const name of readdirSync(dir)) {
    if (name === 'vendor' || name === 'node_modules') continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, exts, out);
    else if (exts.some((e) => name.endsWith(e)) && !name.endsWith('.min.css')) out.push(p);
  }
  return out;
}
const pages = walk(SRC, ['.html']);
const styles = walk(SRC, ['.css']);
const read = (p) => readFileSync(p, 'utf8');
const rel = (p) => relative(ROOT, p).replace(/\\/g, '/');

function offenders(files, re) {
  const hits = [];
  for (const f of files) {
    read(f).split('\n').forEach((line, i) => {
      if (/slop-ok\s*[:：]/i.test(line)) return;
      if (re.test(line)) hits.push(`${rel(f)}:${i + 1}  ${line.trim().slice(0, 100)}`);
    });
  }
  return hits;
}

test('C1: rgba()/hsla() のカンマ書きを使わない（rgb(0 0 0 / 0.5) と書く）', () => {
  assert.deepEqual(offenders([...styles, ...pages], /\b(?:rgba|hsla)\(\s*[\d.]+%?\s*,/), []);
});

test('D4: letter-spacing を 0.15em 以上に広げない（和文の字間が空きすぎる）', () => {
  const hits = offenders([...styles, ...pages], /letter-spacing\s*:\s*(?:0?\.(?:1[5-9]|[2-9])|[1-9])[\d.]*em/);
  assert.deepEqual(hits, []);
});

test('D3: 見出し・強調ラベル・ボタンの頭に絵文字を付けない', () => {
  const emojiHead = /<(?:h[1-6]|strong)\b[^>]*>\s*(?:\p{Extended_Pictographic}|\p{Emoji_Presentation})|class="btn[^"]*"[^>]*>\s*(?:\p{Extended_Pictographic}|\p{Emoji_Presentation})/u;
  const generators = ['scripts/generate-privacy-page.mjs'].map((p) => join(ROOT, p));
  assert.deepEqual(offenders([...pages, ...generators], emojiHead), []);
});

test('D1: 紫〜藍のグラデーションを使わない（ブランド色はローズ・ゴールド・モカ・スモークブルー）', () => {
  const purple = (r, g, b) => {
    const max = Math.max(r, g, b) / 255; const min = Math.min(r, g, b) / 255; const d = max - min;
    if (d === 0) return false;
    const R = r / 255; const G = g / 255; const B = b / 255;
    let h = max === R ? ((G - B) / d) % 6 : max === G ? (B - R) / d + 2 : (R - G) / d + 4;
    h = (h * 60 + 360) % 360;
    const l = (max + min) / 2; const s = d / (1 - Math.abs(2 * l - 1));
    return h >= 245 && h <= 300 && s >= 0.35 && l > 0.15 && l < 0.9;
  };
  const hits = [];
  for (const f of [...styles, ...pages]) {
    read(f).split('\n').forEach((line, i) => {
      if (!/gradient\s*\(/.test(line) || /slop-ok/.test(line)) return;
      const colors = [...line.matchAll(/#([0-9a-f]{6})\b|rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/gi)].map((m) => (m[1]
        ? [0, 2, 4].map((k) => parseInt(m[1].slice(k, k + 2), 16))
        : [m[2], m[3], m[4]].map(Number)));
      if (colors.some(([r, g, b]) => purple(r, g, b))) hits.push(`${rel(f)}:${i + 1}`);
    });
  }
  assert.deepEqual(hits, []);
});

test('H1: div に role="dialog" の自作モーダルを作らない（<dialog> を使う）', () => {
  assert.deepEqual(offenders(pages, /<div\b[^>]*\brole\s*=\s*["']dialog["']/i), []);
});

test('W1/W2: LP の見出しを「〜を、〜。」のポエム調にしない（何が見られるかを書く）', () => {
  const lp = read(join(SRC, 'lp/index.html'));
  const titles = [...lp.matchAll(/<(h[1-4])\b[^>]*>([\s\S]*?)<\/\1>/g)].map((m) => m[2].replace(/<[^>]+>/g, ''));
  assert.ok(titles.length >= 8, '見出しが拾えていない');
  const poem = titles.filter((t) => /[をがから]、[^、]*。$/.test(t) || /、[^、]{0,12}。$/.test(t));
  assert.deepEqual(poem, []);
});

test('D2: カード・注意書きに「角丸＋片側だけの太線」を付けない（区切りは面と1pxの枠で）', () => {
  // 会話の吹き出し（誰が話しているかを色で示す）と、CSSの三角形（両側 transparent）は除く。
  const allowed = /bubble|__say|chat|glossary__item-text|transparent|slop-ok/;
  const hits = [];
  for (const f of [...styles, ...pages]) {
    const lines = read(f).split('\n');
    lines.forEach((line, i) => {
      if (!/border-(?:left|right)\s*:\s*[3-9]px\s+solid/.test(line) || allowed.test(line)) return;
      // ルールの頭（セレクタ）を遡って、吹き出しなら除く
      let j = i; while (j > 0 && !/\{/.test(lines[j])) j--;
      if (allowed.test(lines[j])) return;
      hits.push(`${rel(f)}:${i + 1}  ${lines[j].trim()}`);
    });
  }
  assert.deepEqual(hits, []);
});
