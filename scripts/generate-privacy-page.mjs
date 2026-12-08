/**
 * プライバシーポリシーページ生成スクリプト
 *
 * app.config.json を読み込み、src/privacy/index.html を生成する。
 * 生成される HTML は src/about/index.html と同じスタイル・レイアウトに従う。
 *
 * CLI:
 *   node scripts/generate-privacy-page.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadAppConfig, getProjectRoot } from './lib/app-config.mjs';

const ROOT = getProjectRoot();

function buildHtml(cfg) {
  const displayName   = cfg.identity.displayName;
  const email         = cfg.contact.email;
  const marketingUrl  = cfg.contact.marketingUrl;
  const privacyUrl    = cfg.contact.privacyUrl;
  const targetAgeMin  = 18; // default
  const hasInAppPurchase = cfg.businessModel.hasInAppPurchase ?? false;
  const hasSubscription  = cfg.businessModel.hasSubscription  ?? false;

  // Determine current year/month for last-updated line
  const now = new Date();
  const lastUpdated = `${now.getFullYear()}年${now.getMonth() + 1}月`;

  const purchaseSection = (hasInAppPurchase || hasSubscription)
    ? `
                <section class="article__section">
                    <h2 class="article__h2">💳 アプリ内課金・サブスクリプション</h2>
                    <p>本アプリは${hasSubscription ? 'サブスクリプション' : ''}${hasInAppPurchase && hasSubscription ? 'および' : ''}${hasInAppPurchase ? 'アプリ内課金' : ''}を提供しています。決済はお使いのプラットフォーム（App Store / Google Play）を通じて行われ、${displayName}は決済情報を収集・保存しません。</p>
                </section>`
    : `
                <section class="article__section">
                    <h2 class="article__h2">💳 課金・サブスクリプション</h2>
                    <p>基本の記録は無料です。このアプリ内での課金やサブスクリプションはありません。長期の振り返りなど一部の機能は、kimito.link 側の追加の利用条件で解放されます。内訳は <a href="../price/">料金表</a> にまとめています。この表はアプリの利用料金で、施術の費用ではありません。</p>
                </section>`;

  return `<!DOCTYPE html>
<html lang="ja">
<head>
    <!-- ye:favicon:start -->
    <link rel="icon" type="image/x-icon" href="../icons/favicon.ico">
    <link rel="icon" type="image/png" sizes="16x16" href="../icons/favicon-16.png">
    <link rel="icon" type="image/png" sizes="32x32" href="../icons/favicon-32.png">
    <link rel="icon" type="image/png" sizes="48x48" href="../icons/favicon-48.png">
    <link rel="apple-touch-icon" href="../icons/apple-touch-icon.png">
    <link rel="manifest" href="../manifest.webmanifest">
    <meta name="theme-color" content="#FFFAF3">
    <meta name="apple-mobile-web-app-capable" content="yes">
    <meta name="apple-mobile-web-app-status-bar-style" content="default">
    <meta name="apple-mobile-web-app-title" content="ゆっくりエクソ">
    <meta property="og:image" content="https://exosome.kimito.link/icons/og-image.jpg">
    <meta property="og:image:width" content="1200">
    <meta property="og:image:height" content="630">
    <meta name="twitter:card" content="summary_large_image">
    <meta name="twitter:image" content="https://exosome.kimito.link/icons/og-image.jpg">
    <!-- ye:favicon:end -->
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>プライバシーポリシー | ${displayName}</title>
    <meta name="description" content="${displayName}のプライバシーポリシー。ご利用には kimito.link アカウントが必要です。セルフケアの記録は端末に保存し、引き継ぎ用に kimito.link のサーバーへ複製します。写真・メモ・端末ごとの設定は端末内にのみ保存されます。">
    <link rel="preconnect" href="https://fonts.googleapis.com">
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
    <link href="https://fonts.googleapis.com/css2?family=Noto+Sans+JP:wght@400;500;700&display=swap" rel="stylesheet">
    <link rel="stylesheet" href="../css/style.css">
</head>
<body data-depth="1">
    <div data-header></div>

    <nav class="breadcrumb">
        <a href="../">ホーム</a>
        <span class="breadcrumb__sep">/</span>
        <span>プライバシーポリシー</span>
    </nav>

    <main>
        <article class="article">
            <div class="container container--narrow">
                <header class="article__header">
                    <h1 class="article__title">プライバシーポリシー</h1>
                </header>

                <section class="article__section">
                    <h2 class="article__h2">🛡️ 基本方針</h2>
                    <p>${displayName}（以下「本アプリ」）は、ユーザーのプライバシーを最優先に設計されています。本アプリのご利用には kimito.link アカウント（X・Apple・Google のいずれかでサインイン）が必要です。</p>
                    <p>記録した内容はお使いの端末に保存され、あわせて機種変更などで引き継げるよう kimito.link のサーバーへ複製されます。写真・メモ・端末ごとの設定は複製されず、端末の中だけに残ります。</p>
                </section>

                <section class="article__section">
                    <h2 class="article__h2">📋 収集する情報</h2>
                    <p>本アプリが独自に収集する情報は、ユーザーが入力するセルフケアの記録だけです。以下の情報は<strong>収集しません</strong>。</p>
                    <ul>
                        <li>氏名・メールアドレス・電話番号などの個人情報（アプリ内で入力を求めることはありません）</li>
                        <li>位置情報（GPS・Wi-Fi・Bluetooth による位置）</li>
                        <li>広告 ID（IDFA / GAID）</li>
                        <li>端末の連絡先・カメラ・マイク・写真ライブラリへのアクセス（写真の記録はユーザーが選んだ画像を端末内に保存するだけです）</li>
                        <li>クラッシュレポートや分析データの外部送信</li>
                    </ul>
                    <p>ユーザーが入力するセルフケア記録（セルフケア・睡眠・疲労・肌の状態・サプリと点滴・食事の日次記録）は、端末内に保存されるとともに、引き継ぎのため kimito.link のサーバーへ複製されます。写真・メモ・端末ごとの設定は複製されません。</p>
                    <p>ログインに用いる kimito.link アカウントの情報（表示名など）の取り扱いは、<a href="https://kimito.link/privacy/" target="_blank" rel="noopener">kimito.link のプライバシーポリシー</a>に従います。X・Apple・Google のパスワードを本アプリおよび kimito.link が受け取ることはありません（認証処理には Clerk を利用します）。</p>
                </section>

                <section class="article__section">
                    <h2 class="article__h2">💾 データの保存場所</h2>
                    <p>本アプリのデータは、まず<strong>端末内のローカルストレージ</strong>に保存されます。そのうえで、種類によって扱いが異なります。</p>
                    <ul>
                        <li>セルフケアの日次記録：端末内に保存し、引き継ぎのため kimito.link のサーバーへ複製します（ログインしている場合のみ）</li>
                        <li>写真・メモ・端末ごとの設定：端末内にのみ保存し、サーバーへは送りません</li>
                        <li>ケア棚：端末内にのみ保存します。ご本人が「kimito.link のランキングで見せる」を選んだ場合に限り、決まった6つの習慣のうち「続けてる」に置いたものだけを kimito.link へ送り、ランキングのご本人の行に表示します（自分で書いたもの・「気になる」は送りません）。やめると kimito.link から消去します</li>
                        <li>アプリをアンインストールすると端末内のデータは削除されます。サーバーに複製された記録は残るため、削除をご希望の場合は下記「データの削除方法」をご覧ください</li>
                    </ul>
                </section>

                <section class="article__section">
                    <h2 class="article__h2">🤝 第三者への提供</h2>
                    <p>本アプリは、ユーザーのデータを第三者へ提供・販売・共有することは<strong>一切ありません</strong>。</p>
                    <p>記録の複製先である kimito.link のサーバーは、本アプリと同じ運営者（${displayName}の開発元）が管理する共通基盤であり、第三者ではありません。</p>
                </section>

                <section class="article__section">
                    <h2 class="article__h2">📢 広告</h2>
                    <p>本アプリは広告を表示しません。広告ネットワーク・アナリティクス SDK の組み込みもありません。</p>
                </section>

                <section class="article__section">
                    <h2 class="article__h2">👤 アカウント</h2>
                    <p>本アプリのご利用には kimito.link アカウント（X・Apple・Google のいずれかでサインイン）が<strong>必要</strong>です。ひとつのアカウントで kimito.link の他のサービスも利用できます。アカウントの削除は kimito.link 上で行えます。</p>
                </section>

                <section class="article__section" id="6-データの削除方法">
                    <h2 class="article__h2">🗑️ データの削除方法</h2>
                    <ul>
                        <li>端末内の記録（写真・メモ・設定を含む）：アプリをアンインストールすると削除されます。ブラウザでご利用の場合は、ブラウザのサイトデータを削除してください</li>
                        <li>kimito.link のサーバーに複製された記録：下記のお問い合わせ窓口までご連絡ください。ご本人確認のうえ削除します</li>
                        <li>kimito.link アカウントそのもの：kimito.link 上で削除できます</li>
                    </ul>
                </section>
${purchaseSection}
                <section class="article__section">
                    <h2 class="article__h2">👶 子どものプライバシー</h2>
                    <p>本アプリは<strong>${targetAgeMin}歳以上</strong>の方を対象としています。${targetAgeMin}歳未満の方のご利用は想定しておりません。</p>
                    <p>本アプリは氏名やメールアドレスなどの個人情報の入力を求めません。外部へ送るのは、ログインしたアカウントに紐づくセルフケアの記録だけです。</p>
                </section>

                <section class="article__section">
                    <h2 class="article__h2">🔄 本ポリシーの変更</h2>
                    <p>本プライバシーポリシーは、法令の改正・アプリのアップデート等に伴い予告なく変更される場合があります。変更後のポリシーは本ページに掲載した時点で効力を生じます。</p>
                    <p>重要な変更がある場合は、アプリのリリースノートまたは本ページにて告知します。</p>
                    <p>最新のポリシーは常に <a href="${privacyUrl}" target="_blank" rel="noopener">${privacyUrl}</a> でご確認ください。</p>
                </section>

                <section class="article__section">
                    <h2 class="article__h2">📧 お問い合わせ</h2>
                    <p>本プライバシーポリシーに関するご質問・ご意見は、下記の窓口よりお問い合わせください。</p>
                    <ul>
                        <li>メール：<a href="mailto:${email}">${email}</a></li>
                        <li>ウェブサイト：<a href="${marketingUrl}" target="_blank" rel="noopener">${marketingUrl}</a></li>
                    </ul>
                </section>

                <div class="article__source">
                    最終更新：${lastUpdated}<br>
                    本ページの内容は予告なく変更されることがあります。
                </div>
            </div>
        </article>
    </main>

    <div data-footer></div>

    <script src="../js/common.js"></script>
</body>
</html>
`;
}

// Main
const cfg = loadAppConfig();
const html = buildHtml(cfg);

const outDir  = path.join(ROOT, 'src', 'privacy');
const outFile = path.join(outDir, 'index.html');

fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(outFile, html, 'utf8');

console.log('Generated: src/privacy/index.html');
