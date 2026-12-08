// 施術イメージ（/beauty-sim/）の約束を見張る（2026-12-08 りんく）。
//   ・写真は端末の中だけ（送信も保存もしない）
//   ・メニューは提携クリニックの料金一覧にあるものだけ（_docs/SPEC-sejutsu-image-2026-12-08.md）
//   ・画面に料金・クリニック名・医師名を出さない。アプリでは LINE の言葉も出さない
//   ・トップの入口カードに施術イメージがある（2×2）
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const js = read('src/js/beauty-sim.js');
const html = read('src/beauty-sim/index.html');
const css = read('src/css/beauty-sim.css');

// コメントを除いたコード（「fetch は使わない」と書いたコメントに反応しない）
function stripComments(src) {
  return src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"\\])\/\/.*$/gm, '$1');
}
const code = stripComments(js);

test('写真を送らない: fetch / XHR / sendBeacon / WebSocket / Worker / postMessage / フォーム送信を使わない', () => {
  for (const re of [/\bfetch\s*\(/, /XMLHttpRequest/, /sendBeacon/, /WebSocket/, /EventSource/, /\bWorker\s*\(/, /SharedWorker/, /postMessage/, /\.submit\s*\(/, /FormData/, /navigator\.share/, /navigator\.clipboard\.write\(/]) {
    assert.ok(!re.test(code), `beauty-sim.js に ${re} がある`);
  }
});

test('写真を保存しない: localStorage / IndexedDB / Cache / ファイル保存 / 画像の書き出しを使わない', () => {
  for (const re of [/localStorage/, /indexedDB/i, /\bcaches\b/, /\.setItem\s*\(/, /toDataURL/, /toBlob/, /FileReader/, /createWritable/, /showSaveFilePicker/, /\.download\s*=/, /console\.(log|info|warn|error|debug)/]) {
    assert.ok(!re.test(code), `beauty-sim.js に ${re} がある`);
  }
  // sessionStorage は「アプリの中か」を読むだけ（ye_shell の getItem のみ）
  const uses = code.match(/sessionStorage[^;]*;/g) || [];
  for (const u of uses) assert.match(u, /sessionStorage\.getItem\('ye_shell'\)|window\.sessionStorage &&/, u);
});

test('外へ出る import は顔検出の固定版（同じサイトの ../vendor/）だけ', () => {
  const imports = code.match(/import\s*\(([^)]*)\)/g) || [];
  assert.equal(imports.length, 1);
  assert.match(imports[0], /base \+ 'vision_bundle\.mjs'/);
  assert.match(js, /var VISION_BASE = '\.\.\/vendor\/mediapipe-tasks-vision-1\.3\.0\/'/);
  assert.ok(!/https?:\/\//.test(code.replace(/https:\/\/lin\.ee\/[A-Za-z0-9]+/, '')), '外部URLが書かれている');
});

test('顔検出（vendor）の利用状況ログ送信は止めてある', () => {
  const dir = 'src/vendor/mediapipe-tasks-vision-1.3.0/';
  const bundle = read(dir + 'vision_bundle.mjs');
  assert.match(bundle, /flush\(t,e\)\{this\.i=\[\];t\?\.\(\);return;\/\* ye-patch/);
  // 1分ごとの送信タイマーを作らない（setInterval の先が flush のものがない）
  assert.ok(!/setInterval\(\(\)=>\{?this\.flush\(\)/.test(bundle) || /ye-patch/.test(bundle));
  assert.match(read(dir + 'README.md'), /ye-patch/);
  // 同じサイトのファイルだけを読む（wasm・モデルが同梱されている）
  for (const f of ['models/blaze_face_short_range.tflite', 'wasm/vision_wasm_internal.js', 'wasm/vision_wasm_internal.wasm']) {
    assert.ok(fs.existsSync(path.join(root, dir, f)), f);
  }
});

test('画面に「写真はこの端末の中だけで使い、送信も保存もしません」がある', () => {
  assert.match(html, /写真はこの端末の中だけで使い、送信も保存もしません/);
  assert.match(html, /id="bs-privacy"/);
});

test('写真をえらぶ・カメラで撮る（iOS と Android の WebView で効く input type=file）', () => {
  assert.match(html, /<input id="bs-file" type="file" accept="image\/\*" hidden>/);
  assert.match(html, /<input id="bs-camera" type="file" accept="image\/\*" capture="user" hidden>/);
});

test('メニューは提携クリニックの料金一覧の項目だけ（SPEC の表と同じ id）', () => {
  const ids = [...js.matchAll(/^\s{12}id: '([a-z-]+)',$/gm)].map((m) => m[1]);
  assert.deepEqual(ids, ['mesogun', 'botox-face', 'botox-jaw', 'botox-armpit', 'botox-shoulder', 'aga-oral', 'mesogun-scalp']);
  const spec = read('_docs/SPEC-sejutsu-image-2026-12-08.md');
  for (const id of ids) assert.ok(spec.includes('`' + id + '`'), `SPEC に ${id} がない`);
  // 試作にあった、料金一覧にない施術は入れない
  for (const word of ['二重', 'ハイフ', '糸リフト', 'ヒアルロン酸', 'しみ取り', '脂肪溶解', 'ダーマペン', '植毛']) {
    assert.ok(!code.includes(word) && !html.includes(word), `料金一覧にない「${word}」がある`);
  }
});

test('画面に料金・クリニック名・医師名・個人名・薬の商品名を出さない', () => {
  // 画面に出る文字だけを見る（コメントは配信されても画面には出ない）
  const shown = [['js', code], ['html', html.replace(/<!--[\s\S]*?-->/g, '')], ['css', css.replace(/\/\*[\s\S]*?\*\//g, '')]];
  for (const [name, src] of shown) {
    for (const word of ['スマクリ', 'スマートクリニック', '銀座', '大谷', '先生', 'ボツラックス', 'フィナステリド', '提携クリニック', '料金', '価格', '税込', '課金', 'プレミアム', '購入', '完全無料']) {
      assert.ok(!src.includes(word), `${name} に「${word}」がある`);
    }
    assert.ok(!/(?<!楕)円|¥|￥/.test(src), `${name} に金額・円がある`); // 「楕円」は図形の言葉
  }
  assert.ok(!code.includes('ボク') && !/のだ[。！、」]/.test(code), '「ボク」「〜のだ」は使わない');
});

test('アプリでは LINE の言葉を出さない: HTML に LINE がなく、JS はブラウザのときだけ入口を作る', () => {
  assert.ok(!/LINE|lin\.ee|line\//i.test(html.replace(/<link[^>]*>/g, '')), 'HTML に LINE の言葉がある');
  assert.match(js, /webConsult = !isAppShell\(\);\s*if \(!webConsult\) return;/);
  assert.match(js, /function renderConsult\(\) \{\s*if \(!webConsult\) return;/);
  // 迷ったら「アプリ」側に倒す（lp-clinic.js と同じ判定）
  const lp = read('src/js/lp-clinic.js');
  for (const frag of ["isNativePlatform", "getItem('ye_shell')", "(display-mode: standalone)", "android-app://"]) {
    assert.ok(js.includes(frag) && lp.includes(frag), frag);
  }
});

test('医療広告: 「イメージ」「効果の予測ではありません」を絵と説明に出す', () => {
  assert.match(js, /\['加工イメージ', '効果の予測ではありません'\]/);
  assert.match(js, /実際の仕上がりや変化を示すものではありません/);
  assert.match(html, /施術の効果や仕上がりを予測・保証するものではありません/);
  assert.match(html, /診断や治療のための画面ではありません/);
  assert.match(js, /var STRENGTH_CAP = 0\.7;/);
});

test('トップの入口カードに施術イメージがあり、2×2 の並びになっている', () => {
  const today = read('src/js/today.js');
  assert.match(today, /href: 'beauty-sim\/', icon: '[^']+', title: '施術イメージ'/);
  for (const href of ['check/', 'shelf/', 'price/', 'beauty-sim/']) assert.match(today, new RegExp(`href: '${href}'`), href);
  const tcss = read('src/css/today.css');
  assert.match(tcss, /\.t-start \{ display: grid; grid-template-columns: repeat\(2, 1fr\);/);
});

test('顔検出の wasm はアプリの同梱（www）に入れない', () => {
  assert.match(read('scripts/copy-web-to-www.mjs'), /vendor\/mediapipe-tasks-vision/);
});
