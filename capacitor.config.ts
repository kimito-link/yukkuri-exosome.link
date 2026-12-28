import type { CapacitorConfig } from '@capacitor/cli';

/**
 * iOS / Android Capacitor シェル（fujisan-cleanと同じ構成）。
 *
 * 方式: server.url で本番Webを読み込む「リモート読込型」。
 * - Web は Vercel に常時デプロイ済み (https://exosome.kimito.link)
 * - iOS / Android のネイティブシェルは WKWebView / WebView で
 *   本番URLをそのまま表示するだけのラッパー
 *
 * 配色は「上品ベージュ × くすみローズ」のブランドに合わせる:
 *   - backgroundColor #FFFAF3FF（クリーム背景＝白フラッシュ防止）
 *   - theme_color（PWA manifest / meta theme-color）も同じ #FFFAF3 に揃える。
 *     くすみローズ #C9899A はブランド色としてボタン等に使うが、ステータスバー色には使わない
 *     （起動画面→本体で色が往復して見えるため。2026-10-05 Android 実機で観察）
 *
 * iOS の App-Bound Domains 制限まわりの許可設定（allowNavigation /
 * limitsNavigationsToAppBoundDomains / iosScheme）も fujisan-cleanに合わせて
 * 明示し、リモート読込が拒否されないようにする。
 */
const config: CapacitorConfig = {
  appId: 'com.kimito.link.yukkuriexosome',
  appName: 'ゆっくりエクソソーム',
  webDir: 'www',
  backgroundColor: '#FFFAF3FF',
  ios: {
    contentInset: 'always',
    scheme: 'yukkuriexosome',
    limitsNavigationsToAppBoundDomains: false,
    backgroundColor: '#FFFAF3FF',
  },
  android: {
    backgroundColor: '#FFFAF3FF',
  },
  plugins: {
    SplashScreen: {
      launchAutoHide: true,
      launchShowDuration: 1500,
      launchFadeOutDuration: 300,
      backgroundColor: '#FFFAF3FF',
      showSpinner: false,
      splashFullScreen: true,
      splashImmersive: true,
    },
  },
  server: {
    url: 'https://exosome.kimito.link',
    cleartext: false,
    hostname: 'exosome.kimito.link',
    androidScheme: 'https',
    iosScheme: 'https',
    // ★ログインをアプリ内で完結させるための許可リスト（2026-10-16 の実損で追加）。
    //   allowNavigation に【無い】ドメインへ遷移すると iOS は外部 Safari を開く。
    //   ログインは認証プロバイダのドメインへ遷移するので、ここが欠けていると
    //   「ログインを押した瞬間にアプリの外へ出る」。外に出ると Origin が付かず、
    //   Clerk は {"errors":[{"message":"Unauthorized request"}]} を返す。
    //   ⟹ 利用者には「ログインしているのに弾かれる」「ウェブとアプリがごっちゃ」に見える。
    //
    //   ★これは App Store Guideline 4（#4 ログインで外部ブラウザに飛ぶ）の却下理由。
    //     kimito.link は 2026-06-30 に実際に却下され、許可リストを増やして直した。
    //   ★Google(accounts.google.com) は足さない。Google 側が埋め込み WebView からの
    //     OAuth を disallowed_useragent でブロックするため、足しても成立しない。
    //   検査: node scripts/check-auth-domains-allowed.mjs
    // ★2026-12-24 別 AI レビュー（grok）の指摘で kimito.link と www.kimito.link も外した。
    //   ログインはこの画面のモーダル＋clerk.kimito.link で終わり、本家のページへは移らない
    //   （src/js/auth.js の openSignIn）。本家への fetch（/api/hub/summary 等）は移動ではないので
    //   この一覧に関係しない。残しておくと、ログイン済みの人が「kimito.link のマイページ」等を押したとき
    //   本家がこのアプリの中に開き、エクソソームへ戻れなかった（src/js/auth.js の 303-304 行の注記と同じ症状）。
    // ★2026-12-23 全アプリ点検: '*.kimito.link' をやめ、ログインに要る行き先だけにした。
    //   Capacitor はホスト名が合えば WebView 内で開くので、ワイルドカードだと姉妹サービス
    //   （surechigai./doin./voice.kimito.link）の Web 版がこのアプリの中に出て、
    //   エクソソームのタブも戻る手段も無い画面に閉じ込められていた。一覧に無い行き先は
    //   iOS は Safari、Android はそのアプリかブラウザで開く。
    // ★2026-12-28 kimito.link と www.kimito.link を戻した。iOS 0.2.2 で、ランキング参加・本家マイページが
    //   ログインの別な Safari に出て、未ログインの kimito.link が開いていた（Capacitor は一覧に無いと
    //   UIApplication.open で外へ出す: WebViewDelegationHandler.swift decidePolicyFor）。
    //   りんく 2026-12-23「Web 版を開くときはログインを引き継ぐ」に合わせ、アプリの中で開いて
    //   Clerk のログイン（.kimito.link のクッキー）をそのまま使う。上の 12-24 の「戻れない」は、
    //   同じ版から入った横スワイプで戻る（scripts/patch-ios-webview.mjs・ye_shell_back）で解消している。
    //   未ログインで本家のログイン画面へ行くリンクは auth.js の guardKimitoLoginLinksInIosShell が先に
    //   このアプリのログインを開く（Google の真っ白を避ける）。姉妹サービス（surechigai. など）は
    //   その守りが無いので戻さず、今までどおり外で開く。
    allowNavigation: [
      'exosome.kimito.link',
      '*.exosome.kimito.link',
      'kimito.link',
      'www.kimito.link',
      'clerk.kimito.link',    // Clerk Frontend API
      'accounts.kimito.link', // Clerk のアカウント画面
      'x.com',
      '*.x.com',
      'twitter.com',
      '*.twitter.com',
      'api.twitter.com',
      '*.clerk.accounts.dev',
      'appleid.apple.com',
      '*.apple.com',
    ],
  },
};

export default config;
