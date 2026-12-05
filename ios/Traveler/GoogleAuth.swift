import AuthenticationServices
import CryptoKit
import Foundation
import os
import UIKit

/// Google カレンダーと直接やりとりするためのログイン(2026-12-05 Taku「Safari 版のように Google と直接」)
/// - iPhone のカレンダーを挟むと、消したのが残る・場所が入らない・奥さんの iPhone にファミリーが出ない、があったため
/// - Google はアプリの中の WebView でのログインを止めているが、ASWebAuthenticationSession(Safari の窓)+PKCE は使える
/// - 更新の通行証(refresh token)はキーチェーンに置く。ページには1時間だけ使える通行証(access token)だけ渡す
/// - `clientID` が空のうちは何もしない(今まで通り iPhone のカレンダーから渡す)
@MainActor
final class GoogleAuth: NSObject, ASWebAuthenticationPresentationContextProviding {
    static let shared = GoogleAuth()

    /// Google Cloud の「OAuth クライアント ID(iOS・バンドル ID com.takuvlog.Traveler.ios)」。公開してよい値(秘密の鍵ではない)
    /// Takuさんの登録が済んだらここに入れる(空なら Google 直結は使わない)
    static let clientID = "80654326956-80nff5qrg0uas02qrnngtn0hkqhp8ibm.apps.googleusercontent.com"   // 2026-12-05 作成(TakuVLOG Traveler・iOS クライアント 1)
    static let scope = "openid email https://www.googleapis.com/auth/calendar.calendarlist.readonly https://www.googleapis.com/auth/calendar.events"

    var configured: Bool { !Self.clientID.isEmpty }
    private var redirectScheme: String { "com.googleusercontent.apps." + Self.clientID.replacingOccurrences(of: ".apps.googleusercontent.com", with: "") }
    private var redirectURI: String { redirectScheme + ":/oauth2redirect" }

    private var access: (v: String, exp: Date)?
    private var session: ASWebAuthenticationSession?
    private var refreshing: Task<String?, Never>?
    /// 最後のログインが通らなかった理由(ページの知らせに出す。押しても何も起きない、を無くすため)
    private(set) var lastError: String?
    let log = Logger(subsystem: "com.takuvlog.Traveler", category: "google")

    private static func why(_ e: Error) -> String {
        guard let c = (e as? ASWebAuthenticationSessionError)?.code else { return e.localizedDescription }
        switch c {
        case .canceledLogin: return "やめました"
        case .presentationContextNotProvided, .presentationContextInvalid: return "Google の画面を出す場所が見つかりませんでした"
        default: return e.localizedDescription
        }
    }

    // MARK: - キーチェーン(更新の通行証とメール)

    private struct Saved: Codable { var refresh: String; var email: String? }
    private static let kcService = "com.takuvlog.Traveler.google"

    private var saved: Saved? {
        get {
            let q: [String: Any] = [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: Self.kcService,
                                    kSecAttrAccount as String: "google", kSecReturnData as String: true]
            var out: AnyObject?
            guard SecItemCopyMatching(q as CFDictionary, &out) == errSecSuccess, let d = out as? Data else { return nil }
            return try? JSONDecoder().decode(Saved.self, from: d)
        }
        set {
            let q: [String: Any] = [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: Self.kcService,
                                    kSecAttrAccount as String: "google"]
            SecItemDelete(q as CFDictionary)
            guard let newValue, let d = try? JSONEncoder().encode(newValue) else { return }
            var add = q
            add[kSecValueData as String] = d
            add[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlock
            SecItemAdd(add as CFDictionary, nil)
        }
    }

    var signedIn: Bool { configured && saved != nil }
    var email: String? { saved?.email }

    // MARK: - ページへ渡す形

    /// { ready: 登録済みか, token, exp(ミリ秒), email }。ログインしていなければ token なし
    func state() async -> [String: Any] {
        var o: [String: Any] = ["ready": configured]
        if let e = lastError { o["err"] = e }
        if let t = await token() {
            o["token"] = t
            o["exp"] = (access?.exp.timeIntervalSince1970 ?? 0) * 1000
            if let e = email { o["email"] = e }
        }
        return o
    }

    /// 使える通行証(期限の1分前に新しくする)。ログインしていない・取り消された時は nil
    func token() async -> String? {
        guard configured, let s = saved else { return nil }
        if let a = access, a.exp.timeIntervalSinceNow > 60 { return a.v }
        if let r = refreshing { return await r.value }
        let t = Task<String?, Never> { [weak self] in
            guard let self else { return nil }
            let r = await self.post(["client_id": Self.clientID, "grant_type": "refresh_token", "refresh_token": s.refresh])
            if let v = r?["access_token"] as? String {
                self.access = (v, Date().addingTimeInterval((r?["expires_in"] as? Double) ?? 3600))
                return v
            }
            // 取り消された・パスワードを変えた など → ログインし直してもらう(今まで通り iPhone のカレンダーに戻る)
            if (r?["error"] as? String) == "invalid_grant" { self.saved = nil; self.access = nil }
            return nil
        }
        refreshing = t
        let v = await t.value
        refreshing = nil
        return v
    }

    // MARK: - ログイン・ログアウト

    func login() async -> Bool {
        guard configured else { return false }
        let verifier = Self.randomURLSafe(48)
        let challenge = Data(SHA256.hash(data: Data(verifier.utf8))).base64URL
        let state = Self.randomURLSafe(16)
        var c = URLComponents(string: "https://accounts.google.com/o/oauth2/v2/auth")!
        c.queryItems = [
            .init(name: "client_id", value: Self.clientID), .init(name: "redirect_uri", value: redirectURI),
            .init(name: "response_type", value: "code"), .init(name: "scope", value: Self.scope),
            .init(name: "code_challenge", value: challenge), .init(name: "code_challenge_method", value: "S256"),
            .init(name: "state", value: state), .init(name: "prompt", value: "select_account consent"),
        ]
        lastError = nil
        log.notice("Google: ログインを始める")
        let back: URL? = await withCheckedContinuation { cont in
            let s = ASWebAuthenticationSession(url: c.url!, callbackURLScheme: redirectScheme) { [weak self] url, err in
                if let err { self?.lastError = Self.why(err); self?.log.error("Google: 窓から戻った \(String(describing: err), privacy: .public)") }
                cont.resume(returning: url)
            }
            s.presentationContextProvider = self
            s.prefersEphemeralWebBrowserSession = false   // Safari でログイン済みなら、そのアカウントを選ぶだけで済む
            session = s
            let ok = s.start()
            log.notice("Google: 窓を出す start=\(ok, privacy: .public)")
            if !ok { lastError = "Google の画面を出せませんでした"; cont.resume(returning: nil) }
        }
        session = nil
        guard let back, let q = URLComponents(url: back, resolvingAgainstBaseURL: false)?.queryItems,
              q.first(where: { $0.name == "state" })?.value == state,
              let code = q.first(where: { $0.name == "code" })?.value else {
            if back != nil {
                let e = (back.flatMap { URLComponents(url: $0, resolvingAgainstBaseURL: false)?.queryItems?.first { $0.name == "error" }?.value }) ?? "戻り先がちがう"
                lastError = "Google から: \(e)"
                log.error("Google: 戻りに code がない \(e, privacy: .public)")
            }
            return false
        }
        let r = await post(["client_id": Self.clientID, "grant_type": "authorization_code", "code": code,
                            "code_verifier": verifier, "redirect_uri": redirectURI])
        guard let v = r?["access_token"] as? String, let refresh = r?["refresh_token"] as? String else {
            let e = (r?["error"] as? String) ?? "通信できませんでした"
            lastError = "Google から: \(e)"   // invalid_client なら ID の読み違い
            log.error("Google: 通行証をもらえない \(e, privacy: .public)")
            return false
        }
        access = (v, Date().addingTimeInterval((r?["expires_in"] as? Double) ?? 3600))
        saved = Saved(refresh: refresh, email: (r?["id_token"] as? String).flatMap(Self.emailIn))
        return true
    }

    func logout() async {
        if let s = saved {
            var r = URLRequest(url: URL(string: "https://oauth2.googleapis.com/revoke")!)
            r.httpMethod = "POST"
            r.setValue("application/x-www-form-urlencoded", forHTTPHeaderField: "Content-Type")
            r.httpBody = "token=\(Self.form(s.refresh))".data(using: .utf8)
            _ = try? await URLSession.shared.data(for: r)
        }
        saved = nil
        access = nil
    }

    /// 前に出ている窓(2026-12-05 iPad で Google の画面が出なかった)
    /// 前は connectedScenes.first を使っていた。iPad では前に出ていない画面(裏の窓・ウィジェットの設定など)が先に来ることがあり、
    /// その窓は見えないので、Google の画面がどこにも出なかった
    static func activeWindow() -> UIWindow? {
        let scenes = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
        let s = scenes.first { $0.activationState == .foregroundActive }
            ?? scenes.first { $0.activationState == .foregroundInactive } ?? scenes.first
        return s?.keyWindow ?? s?.windows.first { $0.isKeyWindow } ?? s?.windows.first
    }

    func presentationAnchor(for session: ASWebAuthenticationSession) -> ASPresentationAnchor {
        if let w = Self.activeWindow() { return w }
        log.error("Google: 出す窓が見つからない")
        let scene = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }.first!
        return ASPresentationAnchor(windowScene: scene)
    }

    // MARK: - 下まわり

    private func post(_ f: [String: String]) async -> [String: Any]? {
        var r = URLRequest(url: URL(string: "https://oauth2.googleapis.com/token")!)
        r.httpMethod = "POST"
        r.setValue("application/x-www-form-urlencoded", forHTTPHeaderField: "Content-Type")
        r.httpBody = f.map { "\($0.key)=\(Self.form($0.value))" }.joined(separator: "&").data(using: .utf8)
        guard let (d, _) = try? await URLSession.shared.data(for: r) else { return nil }
        return try? JSONSerialization.jsonObject(with: d) as? [String: Any]
    }

    private static func form(_ s: String) -> String {
        var ok = CharacterSet.alphanumerics
        ok.insert(charactersIn: "-._~")
        return s.addingPercentEncoding(withAllowedCharacters: ok) ?? s
    }

    private static func randomURLSafe(_ n: Int) -> String {
        var b = [UInt8](repeating: 0, count: n)
        _ = SecRandomCopyBytes(kSecRandomDefault, n, &b)
        return Data(b).base64URL
    }

    /// id_token(JWT)の中のメール。Google から直接受け取ったものなので、署名の確かめはしない(表示に使うだけ)
    private static func emailIn(_ jwt: String) -> String? {
        let p = jwt.split(separator: ".")
        guard p.count >= 2 else { return nil }
        var s = String(p[1]).replacingOccurrences(of: "-", with: "+").replacingOccurrences(of: "_", with: "/")
        while s.count % 4 != 0 { s += "=" }
        guard let d = Data(base64Encoded: s), let o = try? JSONSerialization.jsonObject(with: d) as? [String: Any] else { return nil }
        return o["email"] as? String
    }
}

private extension Data {
    var base64URL: String {
        base64EncodedString().replacingOccurrences(of: "+", with: "-").replacingOccurrences(of: "/", with: "_").replacingOccurrences(of: "=", with: "")
    }
}
