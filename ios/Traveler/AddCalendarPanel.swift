import SwiftUI
import WebKit

/// 「予定を入れる」の下半分のカレンダー(2026-12-11 Taku)。予定を見ながら入れられるように。
/// 中身は月の画面と同じカレンダー(ページの ?mode=month&embed=add)。マスに予定の名前が出る
/// (Taku「カレンダーページにあるカレンダーを出して。あれじゃないと予定が見えない」)
/// - 上のつまみを上下にスワイプすると、小・半分・大の3段で大きさが変わる(指を離すと近い段にそろう)
/// - カレンダーの中は上下にスクロールできる(マスの下に、選んだ日の予定が大きな字で出る)
/// - 日をタップすると、入れる日もその日になる
/// - 読み取った予定は、その日のマスと一覧に赤い札「＋…」で出る(重なりが見える)
struct AddCalendarPanel: View {
    @EnvironmentObject var store: CalendarStore
    @Binding var day: Date
    /// これから入れる予定(読み取った後だけ)
    var draft: Draft?
    /// 全体の高さ(この中で 小・半分・大 を決める)
    let total: CGFloat
    @Binding var size: PanelSize

    @State private var dragH: CGFloat?

    enum PanelSize: CaseIterable { case small, half, large
        var ratio: CGFloat { switch self { case .small: 0.2; case .half: 0.5; case .large: 0.85 } }
    }

    private var height: CGFloat { dragH ?? total * size.ratio }

    var body: some View {
        VStack(spacing: 0) {
            handle
            EmbedMonthView(day: day, draft: draft, version: store.version)
        }
        .frame(height: max(height, 90), alignment: .top)
        .frame(maxWidth: .infinity)
        .background(Color(.systemBackground))
        .clipShape(UnevenRoundedRectangle(topLeadingRadius: 20, topTrailingRadius: 20))
        .shadow(color: .black.opacity(0.18), radius: 8, y: -2)
        .accessibilityIdentifier("calPanel")
    }

    // つまみ(ここを上下にスワイプ)
    private var handle: some View {
        VStack(spacing: 4) {
            Capsule().fill(Color.secondary.opacity(0.5)).frame(width: 54, height: 6)
            Text(size == .small ? "上にスワイプでカレンダー" : "上下にスワイプで大きさを変える")
                .font(.caption).foregroundStyle(.secondary)
        }
        .frame(maxWidth: .infinity, minHeight: 40)
        .contentShape(Rectangle())
        .gesture(
            DragGesture(minimumDistance: 4, coordinateSpace: .global)
                .onChanged { g in
                    let base = total * size.ratio
                    dragH = min(max(base - g.translation.height, total * 0.12), total * 0.92)
                }
                .onEnded { g in
                    let h = (dragH ?? total * size.ratio) - g.predictedEndTranslation.height * 0.25 + g.translation.height * 0.25
                    let next = PanelSize.allCases.min { abs($0.ratio * total - h) < abs($1.ratio * total - h) } ?? .half
                    withAnimation(.spring(response: 0.3, dampingFraction: 0.85)) { size = next; dragH = nil }
                }
        )
        .onTapGesture {
            // タップでも 小 → 半分 → 大 → 小 と回る(スワイプが苦手な時に)
            withAnimation(.spring(response: 0.3, dampingFraction: 0.85)) {
                size = size == .small ? .half : size == .half ? .large : .small
            }
        }
        .accessibilityIdentifier("calHandle")
    }
}

/// 月の画面のページを、入れる画面の下に埋めこむ。選んだ日とこれから入れる予定を、ページの travEmbed に渡す
struct EmbedMonthView: UIViewRepresentable {
    let day: Date
    let draft: Draft?
    /// iPhone のカレンダーが変わった印(変わったらページに読み直させる)
    let version: Int

    func makeCoordinator() -> Coordinator { Coordinator() }

    func makeUIView(context: Context) -> WKWebView {
        let c = context.coordinator
        let cfg = WKWebViewConfiguration()
        cfg.websiteDataStore = .default()
        let uc = WKUserContentController()
        uc.addUserScript(WKUserScript(source: """
            document.documentElement.classList.add('in-app');
            (function(){ var s=document.createElement('style'); s.textContent='.mode-tabs{display:none!important}';
              (document.head||document.documentElement).appendChild(s); })();
            """, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        #if targetEnvironment(simulator)
        if UserDefaults.standard.bool(forKey: "debugNoGeo") {
            uc.addUserScript(WKUserScript(source: "Geolocation.prototype.watchPosition=function(){return 0};Geolocation.prototype.getCurrentPosition=function(a,b){b&&b({code:1})};",
                                          injectionTime: .atDocumentStart, forMainFrameOnly: true))
        }
        #endif
        cfg.userContentController = uc
        uc.addScriptMessageHandler(c.bridge, contentWorld: .page, name: CalendarBridge.name)
        let web = WKWebView(frame: .zero, configuration: cfg)
        web.navigationDelegate = c
        web.isOpaque = false
        web.backgroundColor = .systemBackground
        c.web = web
        c.version = version
        var comp = URLComponents(string: WebHost.base)!
        comp.queryItems = [URLQueryItem(name: "mode", value: "month"), URLQueryItem(name: "embed", value: "add"),
                           URLQueryItem(name: "ym", value: Self.ym.string(from: day))]
        web.load(URLRequest(url: comp.url!))
        c.wanted = js()
        #if DEBUG && targetEnvironment(simulator)
        // 試し用: アプリの tmp/embed.js を置くと、この埋めこみのページで1回動かして tmp/embed.out に結果を書く
        Timer.scheduledTimer(withTimeInterval: 1, repeats: true) { [weak web] t in
            guard let web else { t.invalidate(); return }
            let u = FileManager.default.temporaryDirectory.appendingPathComponent("embed.js")
            guard let s = try? String(contentsOf: u, encoding: .utf8) else { return }
            try? FileManager.default.removeItem(at: u)
            Task { @MainActor in
                web.evaluateJavaScript(s) { r, e in
                    try? "\(r ?? "")\(e.map { " ERR \($0)" } ?? "")".write(to: u.deletingLastPathComponent().appendingPathComponent("embed.out"), atomically: true, encoding: .utf8)
                }
            }
        }
        #endif
        return web
    }

    func updateUIView(_ web: WKWebView, context: Context) {
        let c = context.coordinator
        if c.version != version {
            c.version = version
            web.evaluateJavaScript("window.travCalChanged && window.travCalChanged()")
        }
        c.wanted = js()
        c.push()
    }

    static func dismantleUIView(_ web: WKWebView, coordinator: Coordinator) {
        web.configuration.userContentController.removeScriptMessageHandler(forName: CalendarBridge.name, contentWorld: .page)
    }

    private static let ym: DateFormatter = fmt("yyyy-MM")
    private static let ymd: DateFormatter = fmt("yyyy-MM-dd")
    private static let hm: DateFormatter = fmt("HH:mm")
    private static func fmt(_ f: String) -> DateFormatter {
        let d = DateFormatter()
        d.calendar = Calendar(identifier: .gregorian); d.locale = Locale(identifier: "en_US_POSIX"); d.timeZone = .current
        d.dateFormat = f
        return d
    }

    /// ページへ渡す1行(日と、これから入れる予定)
    private func js() -> String {
        var dr = "null"
        if let x = draft {
            let o: [String: String] = ["d": Self.ymd.string(from: x.start), "t": x.title,
                                       "tm": x.allDay ? "" : Self.hm.string(from: x.start),
                                       "te": x.allDay ? "" : Self.hm.string(from: x.end), "p": x.location]
            if let data = try? JSONSerialization.data(withJSONObject: o), let s = String(data: data, encoding: .utf8) { dr = s }
        }
        return "window.travEmbed && travEmbed('\(Self.ymd.string(from: day))', \(dr))"
    }

    @MainActor
    final class Coordinator: NSObject, WKNavigationDelegate {
        let bridge = CalendarBridge()
        weak var web: WKWebView?
        var version = 0
        var wanted = ""
        private var sent = ""
        private var loaded = false

        func push() {
            guard loaded, wanted != sent, let web else { return }
            sent = wanted
            web.evaluateJavaScript(wanted)
        }

        func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
            loaded = true
            sent = ""   // 読み直した時は、もう一度渡す
            push()
        }

        // 月のページの読み込み(読み直しも)だけ。中のリンクは開かない(入れる画面から離れないように)
        func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                     decisionHandler: @escaping @MainActor (WKNavigationActionPolicy) -> Void) {
            let u = action.request.url
            if action.targetFrame?.isMainFrame == false || u?.query?.contains("embed=add") == true || u?.scheme == "about" {
                decisionHandler(.allow)
            } else {
                decisionHandler(.cancel)
            }
        }
    }
}
