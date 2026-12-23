#!/usr/bin/env node
// 共有された本番 URL を押したら iOS アプリの同じ画面が開くよう、Associated Domains（applinks:）を足す。
// ios/ は CI で cap add ios して作るので、ここで App.entitlements を作り project.pbxproj に結ぶ。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const domain = 'exosome.kimito.link';
const appDir = path.join(repo, 'ios', 'App', 'App');
const pbxPath = path.join(repo, 'ios', 'App', 'App.xcodeproj', 'project.pbxproj');
const entPath = path.join(appDir, 'App.entitlements');

if (!fs.existsSync(pbxPath)) {
  console.log(`[patch-ios-entitlements] skipped; ${pbxPath} does not exist`);
  process.exit(0);
}

const plist = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
\t<key>com.apple.developer.associated-domains</key>
\t<array>
\t\t<string>applinks:${domain}</string>
\t</array>
</dict>
</plist>
`;
fs.writeFileSync(entPath, plist, 'utf8');

let pbx = fs.readFileSync(pbxPath, 'utf8');
if (!pbx.includes('CODE_SIGN_ENTITLEMENTS')) {
  pbx = pbx.replace(/(\n\t*)PRODUCT_BUNDLE_IDENTIFIER = /g, '$1CODE_SIGN_ENTITLEMENTS = App/App.entitlements;$1PRODUCT_BUNDLE_IDENTIFIER = ');
  fs.writeFileSync(pbxPath, pbx, 'utf8');
}
console.log(`[patch-ios-entitlements] applinks:${domain} -> ${entPath}`);
