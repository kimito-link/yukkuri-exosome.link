import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

test('AASA は JSON で、自分のアプリを指す', () => {
  const j = JSON.parse(read('src/.well-known/apple-app-site-association'));
  assert.ok(j.applinks.details[0].appIDs.includes('8922HQ842P.com.kimito.link.yukkuriexosome'));
});

test('.well-known は JSON の Content-Type で返す', () => {
  assert.match(read('_headers'), /apple-app-site-association\n\s+Content-Type: application\/json/);
  assert.match(read('vercel.json'), /apple-app-site-association[\s\S]*?application\/json/);
});

test('ページごとの app-argument が、そのページの URL', () => {
  const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? (e.name === 'vendor' ? [] : walk(path.join(d, e.name))) : e.name === 'index.html' ? [path.join(d, e.name)] : []);
  for (const f of walk(path.join(root, 'src'))) {
    const dir = path.relative(path.join(root, 'src'), path.dirname(f)).split(path.sep).join('/');
    if (!dir) continue; // アプリのトップはバナーを出さない（safari-footer-line.test）
    const url = 'https://exosome.kimito.link/' + (dir ? dir + '/' : '');
    const s = fs.readFileSync(f, 'utf8');
    assert.ok(s.includes(`app-argument=${url}"`), `${f}: app-argument`);
    assert.ok(s.includes(`property="og:url" content="${url}"`), `${f}: og:url`);
    assert.ok(s.includes('al:android:package'), `${f}: al:*`);
  }
});
