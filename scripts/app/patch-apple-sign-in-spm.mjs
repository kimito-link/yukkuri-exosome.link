#!/usr/bin/env node
// ★kimito.link アプリ（kimitolink-linktree の scripts/app/patch-apple-sign-in-spm.mjs）と同じもの。こちらで書き換えない。
//   エクソソームは「Xで続ける」をアプリ内のシート（このプラグインの webAuth）で通すために入れる（2026-12-25）。
// @capacitor-community/apple-sign-in の Package.swift を Capacitor 8 に合わせる。`npx cap sync ios` の前に実行する。
//
// なぜ要る（2026-10-29 / Guideline 4 却下の対策）:
//   iOS アプリの「Appleでサインイン」を Apple 純正シートで出すためにこのプラグインを使う。
//   最新版 7.1.0 の Package.swift は capacitor-swift-pm を `from: "7.0.0"`（= 7.x だけ）で要求する。
//   このアプリは Capacitor 8 の SPM 構成なので、そのままだと依存の解決で衝突してビルドが止まる。
//   Swift のコード自体は Capacitor 8 の API（CAPBridgedPlugin / saveCall / releaseCall）で動くので、
//   要求する版だけを 8 に上げる。CocoaPods の podspec は版を縛らないので触らない。
//
// プラグインが 8 対応版を出しても、Plugin.swift の差し替えが要らなくなるまではこのスクリプトを残す。
// あわせて Plugin.swift を自前版に差し替える（下の★）。
// 終了コード: 0 = 書き換えた / 1 = 想定外の中身（黙って進めず止める）
import fs from 'node:fs';

const FILE = 'node_modules/@capacitor-community/apple-sign-in/Package.swift';
const PATTERN = /(capacitor-swift-pm\.git",\s*from:\s*")(\d+)(\.\d+\.\d+")/;

if (!fs.existsSync(FILE)) {
  console.error(`${FILE} が無い（npm ci の後に実行する）`);
  process.exit(1);
}
const src = fs.readFileSync(FILE, 'utf8');
const m = src.match(PATTERN);
if (!m) {
  console.error(`${FILE} に capacitor-swift-pm の from: 指定が見つからない。プラグインの更新で形が変わった可能性があるので中身を確認する。`);
  process.exit(1);
}
if (Number(m[2]) >= 8) {
  console.log(`already capacitor-swift-pm from ${m[2]}.x`);
} else {
  fs.writeFileSync(FILE, src.replace(PATTERN, (_, head) => `${head}8.0.0"`));
  console.log(`patched capacitor-swift-pm from ${m[2]}.x -> 8.0.0`);
}

// ★Plugin.swift を自前版に差し替える（2026-11-02、TestFlight 実機で「Appleで続ける」を押してもシートが出なかった）。
//   元の実装は裏スレッドで ASAuthorizationController を動かし、保持もせず、シートを出す窓も渡していなかった。
//   理由の詳細は scripts/app/native/SignInWithApplePlugin.swift の冒頭。JS から見た形は同じ。
const PLUGIN_SWIFT = 'node_modules/@capacitor-community/apple-sign-in/ios/Sources/SignInWithApple/Plugin.swift';
const OURS = new URL('./native/SignInWithApplePlugin.swift', import.meta.url);
if (!fs.existsSync(PLUGIN_SWIFT)) {
  console.error(`${PLUGIN_SWIFT} が無い。プラグインの構成が変わった可能性があるので中身を確認する。`);
  process.exit(1);
}
const original = fs.readFileSync(PLUGIN_SWIFT, 'utf8');
if (!original.includes('@objc(SignInWithApple)')) {
  console.error(`${PLUGIN_SWIFT} が想定の形ではない（@objc(SignInWithApple) が無い）。差し替えずに止める。`);
  process.exit(1);
}
fs.copyFileSync(OURS, PLUGIN_SWIFT);
console.log(`replaced ${PLUGIN_SWIFT} with scripts/app/native/SignInWithApplePlugin.swift`);
