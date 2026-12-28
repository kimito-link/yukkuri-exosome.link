// デザイン仕様（_docs/DESIGN-SYSTEM.md）のトークンと、崩れやすい決まりを固定する。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const spec = read('_docs/DESIGN-SYSTEM.md');
const css = read('src/css/style.css');
const app = read('src/css/app.css');
const today = read('src/css/today.css');
const boost = read('src/css/boost.css');
const lp = read('src/css/lp.css');
const clinic = fs.readFileSync(path.join(root, 'src/css/lp-clinic.css'));
const claude = read('CLAUDE.md');
const readme = read('README.md');

function token(name) {
  const m = css.match(new RegExp(`${name}:\\s*([^;]+);`));
  assert.ok(m, `${name} が style.css に無い`);
  return m[1].trim();
}

function contrast(fg, bg) {
  const lin = (c) => {
    c /= 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  const lum = (hex) => {
    const h = hex.replace('#', '');
    const r = parseInt(h.slice(0, 2), 16);
    const g = parseInt(h.slice(2, 4), 16);
    const b = parseInt(h.slice(4, 6), 16);
    return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  };
  const L1 = lum(fg);
  const L2 = lum(bg);
  const lighter = Math.max(L1, L2);
  const darker = Math.min(L1, L2);
  return (lighter + 0.05) / (darker + 0.05);
}

test('仕様書があり、主軸と採用しなかったグリッドが書いてある', () => {
  assert.match(spec, /Apple Human Interface Guidelines/);
  assert.match(spec, /Ant Design の 24 カラムグリッド/);
  assert.match(spec, /--tap-min: 44px/);
  assert.match(claude, /_docs\/DESIGN-SYSTEM\.md/);
  assert.match(readme, /_docs\/DESIGN-SYSTEM\.md/);
});

test('余白・文字・タップのトークンが仕様どおり', () => {
  assert.equal(token('--space-1'), '4px');
  assert.equal(token('--space-2'), '8px');
  assert.equal(token('--space-3'), '12px');
  assert.equal(token('--space-4'), '16px');
  assert.equal(token('--space-5'), '24px');
  assert.equal(token('--space-6'), '32px');
  assert.equal(token('--tap-min'), '44px');
  assert.equal(token('--tap-comfortable'), '48px');
  assert.equal(token('--text-caption'), '0.75rem');
  assert.equal(token('--radius-card'), '16px');
  assert.equal(token('--color-bg').toUpperCase(), '#FFFAF3');
  assert.equal(token('--color-primary').toLowerCase(), '#c9899a');
});

test('補助文とローズの文字は、地色と白とベージュで 4.5:1 以上', () => {
  const muted = token('--color-text-muted');
  const ink = token('--color-primary-ink');
  const strong = token('--color-primary-strong');
  for (const bg of ['#FFFAF3', '#ffffff', '#f4ede4']) {
    assert.ok(contrast(muted, bg) >= 4.5, `muted ${muted} on ${bg}`);
    assert.ok(contrast(ink, bg) >= 4.5, `ink ${ink} on ${bg}`);
  }
  assert.ok(contrast('#ffffff', strong) >= 4.5, `white on ${strong}`);
});

test('ログインとタブ名とメモの分類は、タップ最小 44px を使う', () => {
  assert.match(app, /\.app-brand__login \{[\s\S]*?min-height:\s*var\(--tap-min\)/);
  assert.match(app, /\.app-tab__label \{[\s\S]*?font-size:\s*var\(--text-caption\)/);
  assert.match(boost, /\.boost-cat \{[\s\S]*?min-height:\s*var\(--tap-min\)/);
  assert.match(today, /\.t-word__share \{[^}]*min-height:\s*var\(--tap-min\)/);
  assert.match(lp, /\.lp-top__login \{[\s\S]*?min-height:\s*var\(--tap-min\)/);
  assert.match(css, /\.site-footer__nav a \{[\s\S]*?min-width:\s*var\(--tap-min\)/);
});

test('メディアクエリは max-width / min-width のまま（iOS 15 の WebView）', () => {
  const files = ['src/css/style.css', 'src/css/app.css', 'src/css/today.css', 'src/css/lp.css', 'src/css/lp-clinic.css', 'src/css/present.css'];
  for (const f of files) {
    const text = read(f);
    assert.equal((text.match(/@media\s*\(\s*width\s*[<>]=/g) || []).length, 0, f);
  }
});

test('lp-clinic.css は CRLF のまま', () => {
  assert.ok(clinic.includes(Buffer.from('\r\n')), 'CRLF が無い');
  const lf = clinic.toString('utf8').split('\n').filter((line, i, arr) => i < arr.length - 1 && !line.endsWith('\r'));
  assert.deepEqual(lf, []);
});

test('ブランドのローズは飾り用として残し、リンク色は濃いローズにする', () => {
  assert.match(css, /--color-primary:\s*#c9899a/);
  assert.match(css, /a \{\s*color:\s*var\(--color-primary-ink\)/);
  assert.match(css, /\.btn--primary \{\s*background:\s*var\(--color-primary-strong\)/);
});
