# release-notes/

「このバージョンの新機能」テキストを Play Store / App Store の両方に流し込むための単一ソース。

## ファイル

- **`CURRENT-ja.txt`** — 次回リリースで使う日本語のリリースノート。常に最新版のみ保持。
  - Google Play `releaseNotes[ja-JP].text`
  - App Store `whatsNew[ja]`
  - 履歴は git log を参照する（このファイルは「最新版だけ」を保つ）

- **`PLAY-ja.txt`** — Google Play だけに出すリリースノート（任意）。
  - あれば `scripts/play-publish.mjs` は `CURRENT-ja.txt` よりこちらを優先する。
  - `CURRENT-ja.txt` を変えると main への push で iOS の自動リリースも走るため、Android だけのリリースではこちらを使う。
  - 500 文字以内。

## 編集ルール

- リリースのたびに丸ごと書き換える。
- 改行は LF。空行で段落を分けてよい。
- 文字数の上限:
  - Google Play `releaseNotes`：500 文字
  - App Store `whatsNew`：4000 文字（実用は 500 以内）
  - **共通の運用上限は 500 文字**
- 他社プラットフォーム名は **書かない**:
  - Apple Guideline 2.3.10 により、App Store メタデータに `Android` / `Google Play` などを含めると審査で弾かれる。
  - 両ストア共通ソースなのでプラットフォーム中立な書き方にする。
- ユーザーに見える価値だけ書く（内部リファクタは書かない）。

## 自動化との接続

- `scripts/play-publish.mjs` がこのファイルを読み取って Google Play API に流す。
- `scripts/appstore-submit.mjs` が同じファイルを読み取って App Store Connect API に流す。
- ファイル更新 → main に push → CI が自動でリリース（CIワークフローは次フェーズ）。
- 当座は手動実行: `npm run release:appstore:submit` / `npm run release:play`

## アプリ内の更新案内（`src/app-release.json`）

アプリ共通ルール「新しい版が出たら更新を促す」（2026-12-22）。古い版を使っている人に、アプリの中で
「App Store（Google Play）に新しい版が出ました」＋一言＋［更新する］［あとで］を出す。Web だけの変更は「画面が新しくなりました」＋［読み込み直す］。
仕組みは `src/js/app-update.js`、テストは `test/app-update-notice.test.mjs`。

| キー | 書くもの | いつ書く |
|---|---|---|
| `shell.ios` / `shell.android` | 最新の版（`package.json` の version） | iOS は審査に出した時点でよい（App Store の公開版を `/api/store-version` で確かめ、届くまで案内は出ない）。**Android は Google Play で製品版が公開されてから**（Play の「公開済み」を見てから） |
| `note.ios` / `note.android` | 何が良くなったかの一言（30字くらい。他社ストア名は書かない） | `shell` と同時 |
| `required.ios` / `required.android` | これより古い版は閉じられない「更新が必要です」にする版。ふだんは空 | 古い版では動かない・安全でないときだけ |
| `unreported` | 版を送ってこない古いアプリ（iOS 0.2.1 まで・Android 0.2.0 まで）をどの版とみなすか | 変えない |

- 案内は Web の変更なので、`app-release.json` を main に入れて本番へ出せばすぐ届く（ストア提出は要らない）。
- Android は TWA が起動時に Google Play のアプリ内更新 API で確かめ、「この端末にはまだ届いていない」ときは
  案内を出さない（版を送る 0.3.0 以降の TWA から）。［更新する］は Play のアプリ内更新、使えなければ Play のページ。
- iOS の［更新する］は App Store のアプリのページを開く。
- 「あとで」を押した版は、その版のあいだ二度と出さない。次の版ではまた出る。
- 版の確認に失敗したときは何も出さない。

リリース前の確認（ルール 8）: `npm test` の `test/app-update-notice.test.mjs` が「古い版で出る・最新版で出ない・
審査中は出ない・確認失敗で出ない」を見る。実機では、ストアの古い版を入れたまま `shell` を上げた本番を開いて案内が出ること、
最新版に更新して出ないことを見る。
