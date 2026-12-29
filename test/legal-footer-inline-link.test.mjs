// 2026-12-29 りんくの iPhone: マイページ下の運営表記が「は、 kimito-link.com （」と文の途中で大きく空いた。
// 文の中のリンクに押しやすさの高さ（min-height）と inline-flex が付いていたため。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../src/css/style.css', import.meta.url), 'utf8');

function rulesFor(selectorRe) {
  const out = [];
  const re = /([^{}]+)\{([^{}]*)\}/g;
  let m;
  while ((m = re.exec(css))) {
    const sels = m[1].replace(/\/\*[\s\S]*?\*\//g, '').split(',').map((s) => s.trim());
    if (sels.some((s) => selectorRe.test(s))) out.push({ sels, body: m[2] });
  }
  return out;
}

test('運営表記のリンク全部に押しやすさの高さを付けない（文の中のリンクで行が空く）', () => {
  const bare = rulesFor(/^#kimito-legal-footer a$/);
  for (const r of bare) {
    assert.doesNotMatch(r.body, /min-height|inline-flex/, '#kimito-legal-footer a 全体に高さ・inline-flex が付いている');
  }
});

test('文の中のリンクは文字として流す', () => {
  const inline = rulesFor(/^#kimito-legal-footer p:first-child a$/);
  assert.ok(inline.length > 0, '#kimito-legal-footer p:first-child a の決まりが無い');
  assert.match(inline.map((r) => r.body).join(''), /display:\s*inline;/);
  assert.match(inline.map((r) => r.body).join(''), /min-height:\s*0/);
});

test('一覧のリンクは押しやすい高さのまま', () => {
  const list = rulesFor(/^#kimito-legal-footer li a$/);
  assert.ok(list.some((r) => /min-height:\s*var\(--tap-min\)/.test(r.body)));
});
