# MediaPipe Tasks Vision 1.3.0（施術イメージの顔の位置あわせ用）

- 出典: npm `@mediapipe/tasks-vision@1.3.0`（Apache-2.0。LICENSE / NOTICE を同梱）
- モデル: `models/blaze_face_short_range.tflite`（MediaPipe Face Detector, float16/1）
  https://storage.googleapis.com/mediapipe-models/face_detector/blaze_face_short_range/float16/1/blaze_face_short_range.tflite
- 使う場所: `src/js/beauty-sim.js` の `autoAlign()` だけ。写真は端末の中で処理し、どこにも送らない。
- 外部 CDN に頼らないよう、版を固定してここに置いている（CDN の終了や版の変更で動かなくなるのを防ぐ）。
  更新するときは版番号つきの別フォルダを作って差し替え、古いフォルダを消す。
- 読み込めない・顔が見つからないときは、手で枠を合わせる今までの流れのまま使える。

## 手を入れたところ（ye-patch）

- `vision_bundle.mjs` の利用状況ログ（`https://odml.pa.googleapis.com/v1/log` へ1分ごとに POST する仕組み）を止めた。
  `flush()` の先頭で中身を捨てて return し、1分ごとのタイマーも作らない。写真は元から送られないが、
  「この画面からどこにも送らない」を守るため。版を上げるときも同じ修正を入れ、
  `grep -n "ye-patch" vision_bundle.mjs` で入っているか確かめる。
- 末尾の sourceMappingURL の行を消した（.map は同梱しないので 404 になるため）。
