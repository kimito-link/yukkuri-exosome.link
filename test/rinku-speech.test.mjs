// りんくの台詞に「〜のだ」「ボク」を使わない（りんくさんの決定。一人称は「りんく」）。
// こん太・たぬ姉の口調は対象外。話者がりんくと分かる台詞だけを見る。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
function walk(dir, out = []) {
  for (const n of fs.readdirSync(dir)) {
    if (n === 'vendor') continue;
    const p = path.join(dir, n);
    if (fs.statSync(p).isDirectory()) walk(p, out);
    else if (/\.(html|js)$/.test(n)) out.push(p);
  }
  return out;
}
const NG = /のだ|ボク/;
const files = walk(path.join(root, 'src'));

test('JS のデータで char/speaker が rink の台詞に「のだ」「ボク」がない', () => {
  const hits = [];
  for (const f of files.filter((x) => x.endsWith('.js'))) {
    const lines = fs.readFileSync(f, 'utf8').split(/\r?\n/);
    lines.forEach((line, i) => {
      if (/^\s*(\/\/|\*)/.test(line)) return;
      if (/(?:char|speaker):\s*'rink'/.test(line) && NG.test(line)) hits.push(`${path.relative(root, f)}:${i + 1} ${line.trim()}`);
      // cinema のように speaker が前の行にある形
      if (/^\s*line:\s*'/.test(line) && NG.test(line)) {
        const before = lines.slice(Math.max(0, i - 4), i).join('\n');
        if (/speaker:\s*'rink'/.test(before)) hits.push(`${path.relative(root, f)}:${i + 1} ${line.trim()}`);
      }
    });
  }
  assert.deepEqual(hits, []);
});

test('HTML の会話で、名前が「りんく」の吹き出しに「のだ」「ボク」がない', () => {
  const hits = [];
  for (const f of files.filter((x) => x.endsWith('.html'))) {
    const s = fs.readFileSync(f, 'utf8');
    const re = /<div class="dialog__name">りんく<\/div>\s*<div class="dialog__bubble">([\s\S]*?)<\/div>/g;
    let m;
    while ((m = re.exec(s))) if (NG.test(m[1])) hits.push(`${path.relative(root, f)}: ${m[1].replace(/<[^>]+>/g, '').trim()}`);
  }
  assert.deepEqual(hits, []);
});

test('ホーム・あいさつ・キャラ設定のりんくの台詞に「のだ」「ボク」がない', () => {
  const today = fs.readFileSync(path.join(root, 'src/js/today.js'), 'utf8');
  const block = today.slice(today.indexOf('const TODAY_LINES = {'), today.indexOf('konta:', today.indexOf('const TODAY_LINES = {')));
  assert.ok(!NG.test(block.replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '')), 'TODAY_LINES.rink');
  const done = today.match(/rink:\s+'([^']*)',\s*\n\s*konta:/);
  assert.ok(done && !NG.test(done[1]), 'TODAY_DONE_LINES.rink');
  const common = fs.readFileSync(path.join(root, 'src/js/common.js'), 'utf8');
  const rink = common.slice(common.indexOf('rink: {'), common.indexOf('konta: {'));
  assert.match(rink, /firstPerson: 'りんく'/);
  assert.ok(!/ending: 'なのだ'/.test(rink));
});
