// ★kimito.link アプリ（kimitolink-linktree の scripts/app/native/SignInWithApplePlugin.swift）と同じもの。
//   こちらで書き換えない。直すときは本家を直してからコピーし直す。
//   Voice が使うのは webAuth（アプリ内のログイン用シート）。使い方は js/modules/native-kimito-sign-in.js。
//   以下の「lib/native/…」は本家リポのファイル。
// @capacitor-community/apple-sign-in 7.1.0 の Plugin.swift を置き換える版。
// scripts/app/patch-apple-sign-in-spm.mjs が `npx cap sync ios` の前にコピーする。
//
// なぜ置き換えるか（2026-11-02、TestFlight 0.1.7(53) の実機で「Appleで続ける」を押してもシートが出ない）:
//   元の実装は次の3点で、シートが出ないまま結果も返らない／即キャンセル扱いになりうる。
//   1. Capacitor はプラグインのメソッドを裏のスレッドで呼ぶ。ASAuthorizationController を
//      メインスレッド以外で performRequests していた。
//   2. ASAuthorizationController をローカル変数のまま手放していた（delegate は weak）。
//   3. presentationContextProvider が無く、シートを出す窓を Apple に教えていなかった。
//   ここではメインスレッドで作り、終わるまで保持し、WebView の窓を渡す。
//   失敗は「domain code: 説明」で返す（Web 側がサーバーのログに送り、原因を追える）。
// JS から見た名前・引数・戻り値の形は元と同じ（lib/native/native-apple-sign-in.ts はそのまま使える）。
//
// ★webAuth（2026-11-03 追加）: X など Web の OAuth を ASWebAuthenticationSession（アプリ内の
//   ログイン用シート）で開き、カスタムスキームへのリダイレクトで閉じて URL を返す。
//   0.1.7(55) は「X で続ける」で WebView から Safari に出て Guideline 4 で再却下された。
//   使い方は lib/native/native-oauth-sign-in.ts。
import Foundation
import Capacitor
import AuthenticationServices
import UIKit

@objc(SignInWithApple)
public class SignInWithApple: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "SignInWithApple"
    public let jsName = "SignInWithApple"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "authorize", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "webAuth", returnType: CAPPluginReturnPromise),
    ]

    private var pendingCall: CAPPluginCall?
    private var controller: ASAuthorizationController?
    private var webSession: ASWebAuthenticationSession?

    @objc func webAuth(_ call: CAPPluginCall) {
        guard let urlString = call.getString("url"), let url = URL(string: urlString),
              let scheme = call.getString("callbackScheme"), !scheme.isEmpty else {
            call.reject("url and callbackScheme are required", "BAD_ARGS")
            return
        }
        DispatchQueue.main.async { [weak self] in
            guard let self = self else {
                call.reject("plugin released", "PLUGIN_RELEASED")
                return
            }
            self.webSession?.cancel()
            let session = ASWebAuthenticationSession(url: url, callbackURLScheme: scheme) { [weak self] callbackURL, error in
                DispatchQueue.main.async {
                    self?.webSession = nil
                    if let callbackURL = callbackURL {
                        call.resolve(["url": callbackURL.absoluteString])
                        return
                    }
                    let ns = (error as NSError?) ?? NSError(domain: "webAuth", code: -1)
                    // 例: "com.apple.AuthenticationServices.WebAuthenticationSession 1: ..."（1 = 利用者がキャンセル）
                    call.reject("\(ns.domain) \(ns.code): \(ns.localizedDescription)", String(ns.code), error)
                }
            }
            session.presentationContextProvider = self
            // Safari のログイン状態（X に入っていれば入力不要）を使う。
            session.prefersEphemeralWebBrowserSession = false
            self.webSession = session
            if !session.start() {
                self.webSession = nil
                call.reject("could not start web authentication session", "START_FAILED")
            }
        }
    }

    @objc func authorize(_ call: CAPPluginCall) {
        DispatchQueue.main.async { [weak self] in
            guard let self = self else {
                call.reject("plugin released", "PLUGIN_RELEASED")
                return
            }
            if let previous = self.pendingCall {
                previous.reject("superseded by a new request", "SUPERSEDED")
            }
            let request = ASAuthorizationAppleIDProvider().createRequest()
            request.requestedScopes = Self.requestedScopes(from: call)
            request.state = call.getString("state")
            request.nonce = call.getString("nonce")

            let controller = ASAuthorizationController(authorizationRequests: [request])
            controller.delegate = self
            controller.presentationContextProvider = self
            self.pendingCall = call
            self.controller = controller
            controller.performRequests()
        }
    }

    private static func requestedScopes(from call: CAPPluginCall) -> [ASAuthorization.Scope]? {
        var scopes: [ASAuthorization.Scope] = []
        if let value = call.getString("scopes") {
            if value.contains("name") { scopes.append(.fullName) }
            if value.contains("email") { scopes.append(.email) }
        }
        return scopes.isEmpty ? nil : scopes
    }

    private func finish() {
        pendingCall = nil
        controller = nil
    }
}

extension SignInWithApple: ASAuthorizationControllerDelegate {
    public func authorizationController(controller: ASAuthorizationController, didCompleteWithAuthorization authorization: ASAuthorization) {
        guard let call = pendingCall else { return }
        defer { finish() }
        guard let credential = authorization.credential as? ASAuthorizationAppleIDCredential else {
            call.reject("unexpected credential type", "UNEXPECTED_CREDENTIAL")
            return
        }
        let identityToken = credential.identityToken.flatMap { String(data: $0, encoding: .utf8) }
        let authorizationCode = credential.authorizationCode.flatMap { String(data: $0, encoding: .utf8) }
        call.resolve([
            "response": [
                "user": credential.user,
                "email": credential.email as Any,
                "givenName": credential.fullName?.givenName as Any,
                "familyName": credential.fullName?.familyName as Any,
                "identityToken": identityToken as Any,
                "authorizationCode": authorizationCode as Any,
            ],
        ])
    }

    public func authorizationController(controller: ASAuthorizationController, didCompleteWithError error: Error) {
        guard let call = pendingCall else { return }
        defer { finish() }
        let ns = error as NSError
        // 例: "com.apple.AuthenticationServices.AuthorizationError 1001: ..."（1001 = 利用者がキャンセル）
        call.reject("\(ns.domain) \(ns.code): \(ns.localizedDescription)", String(ns.code), error)
    }
}

extension SignInWithApple: ASWebAuthenticationPresentationContextProviding {
    public func presentationAnchor(for session: ASWebAuthenticationSession) -> ASPresentationAnchor {
        return anchorWindow()
    }
}

extension SignInWithApple: ASAuthorizationControllerPresentationContextProviding {
    public func presentationAnchor(for controller: ASAuthorizationController) -> ASPresentationAnchor {
        return anchorWindow()
    }

    fileprivate func anchorWindow() -> ASPresentationAnchor {
        if let window = bridge?.webView?.window {
            return window
        }
        let scenes = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
        if let key = scenes.flatMap({ $0.windows }).first(where: { $0.isKeyWindow }) {
            return key
        }
        return scenes.first?.windows.first ?? ASPresentationAnchor()
    }
}
