import SwiftUI
import WebKit

/// 旅行: 今の公開ページ(旅行の画面)をアプリの中に出す。あとで少しずつ本物の画面に作り直す
/// 地図のリンクなど、ページの外へ行くものは Safari / マップで開く
struct WebScreen: View {
    static let home = URL(string: "https://takuma181ww-art.github.io/trip-map/?mode=trip")!
    var body: some View {
        WebView(url: Self.home).ignoresSafeArea(edges: .bottom)
    }
}

private struct WebView: UIViewRepresentable {
    let url: URL

    func makeCoordinator() -> Coordinator { Coordinator() }

    func makeUIView(context: Context) -> WKWebView {
        let cfg = WKWebViewConfiguration()
        cfg.websiteDataStore = .default()
        let v = WKWebView(frame: .zero, configuration: cfg)
        v.navigationDelegate = context.coordinator
        v.uiDelegate = context.coordinator
        v.allowsBackForwardNavigationGestures = true
        let rc = UIRefreshControl()
        rc.addTarget(context.coordinator, action: #selector(Coordinator.reload(_:)), for: .valueChanged)
        v.scrollView.refreshControl = rc
        context.coordinator.web = v
        v.load(URLRequest(url: url))
        return v
    }

    func updateUIView(_ v: WKWebView, context: Context) {}

    final class Coordinator: NSObject, WKNavigationDelegate, WKUIDelegate {
        weak var web: WKWebView?

        @objc func reload(_ rc: UIRefreshControl) {
            web?.reload()
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.8) { rc.endRefreshing() }
        }

        private func isOurs(_ u: URL?) -> Bool {
            guard let u else { return true }
            if u.scheme == "about" || u.scheme == "data" || u.scheme == "blob" { return true }
            return u.host == "takuma181ww-art.github.io" && u.path.hasPrefix("/trip-map")
        }

        func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                     decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
            // ページの中の読み込み(地図のタイルなど)はそのまま。押して移るものだけ外へ
            if action.targetFrame?.isMainFrame != false, !isOurs(action.request.url), let u = action.request.url,
               action.navigationType == .linkActivated || action.targetFrame == nil {
                UIApplication.shared.open(u)
                decisionHandler(.cancel)
                return
            }
            decisionHandler(.allow)
        }

        // target=_blank
        func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration,
                     for action: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
            if let u = action.request.url {
                if isOurs(u) { webView.load(URLRequest(url: u)) } else { UIApplication.shared.open(u) }
            }
            return nil
        }
    }
}
