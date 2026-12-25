import EventKit
import SwiftUI
import WebKit

/// 公開ページ(地図とカード・月)をアプリの中に出す。旅行・日常・月はページの同じ画面を使う
/// (2026-12-03 Taku: 日常を押すと地図とカードが出ない・ページの日常に予定が出ない → 1つのページにまとめ、
///  予定は CalendarBridge で iPhone のカレンダーから渡す)
/// 地図のリンクなど、ページの外へ行くものは Safari / マップで開く
@MainActor
final class WebHost: NSObject, ObservableObject, WKNavigationDelegate, WKUIDelegate {
    static let shared = WebHost()
    /// 試す時だけ、起動の引数 `-debugBase http://localhost:8799/` で手元のページを開ける(シミュレータ用)
    static let base = UserDefaults.standard.string(forKey: "debugBase") ?? "https://takuma181ww-art.github.io/trip-map/"
    let web: WKWebView
    let bridge = CalendarBridge()
    /// ストックの鍵(ビルドの時にアプリの中へ写したもの。base64 の文字だけ通す)。無ければ渡さない
    static let stockKey: String? = {
        guard let u = Bundle.main.url(forResource: "stock", withExtension: "key"),
              let s = try? String(contentsOf: u, encoding: .utf8) else { return nil }
        let k = s.trimmingCharacters(in: .whitespacesAndNewlines)
        return k.count >= 40 && k.allSatisfy({ $0.isLetter && $0.isASCII || $0.isNumber || "+/=".contains($0) }) ? k : nil
    }()

    override private init() {
        let cfg = WKWebViewConfiguration()
        cfg.websiteDataStore = .default()
        let uc = WKUserContentController()
        // ページの上の「旅行・日常・月」はアプリの下のボタンで切りかえるので隠す
        let css = ".mode-tabs{display:none!important}"
        uc.addUserScript(WKUserScript(source: """
            document.documentElement.classList.add('in-app');
            (function(){ var s=document.createElement('style'); s.textContent='\(css)';
              (document.head||document.documentElement).appendChild(s); })();
            """, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        // ストックの鍵をページに渡す(2026-12-16 Taku「ストックタブを押しても今日の予定のまま」)。
        // ページは鍵を家族のカレンダーの 2020-01-01 の予定から読むが、iPhone のカレンダーには昔の予定が同期されず、
        // アプリの中ではいつまでも鍵が入らなかった(ストックが空 → タブが日常の画面のまま)。鍵はビルドの時に Mac から写す(Stock Key の段)
        if let k = Self.stockKey {
            uc.addUserScript(WKUserScript(source: """
                if (location.hostname === 'takuma181ww-art.github.io' || location.hostname === 'localhost') {
                  try { if (localStorage.getItem('stock-key') !== '\(k)') localStorage.setItem('stock-key', '\(k)'); } catch (e) {}
                }
                """, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        }
        cfg.userContentController = uc
        web = WKWebView(frame: .zero, configuration: cfg)
        super.init()
        uc.addScriptMessageHandler(bridge, contentWorld: .page, name: CalendarBridge.name)
        web.navigationDelegate = self
        web.uiDelegate = self
        web.allowsBackForwardNavigationGestures = true
        let rc = UIRefreshControl()
        rc.addTarget(self, action: #selector(reload(_:)), for: .valueChanged)
        web.scrollView.refreshControl = rc
        // 実機の確かめ用(2026-12-18 Takuさん「iPhone ではまだ経路ボタンが出ない。iPhone 側から版を確かめて」)。
        // 10秒おきに、いま出しているページの版(BUILD)・住所・カードとボタンの数を、アプリの Documents/shindan.json に書く。
        // Mac から `xcrun devicectl device copy from … --domain-type appDataContainer` で取り出して見る(外には送らない)
        Timer.scheduledTimer(withTimeInterval: 10, repeats: true) { [weak self] _ in self?.writeDiag() }
        #if targetEnvironment(simulator)
        // 試し用(シミュレータだけ): 起動の引数 `-debugSeed 1` で、今日の予定を1つ入れる
        if UserDefaults.standard.bool(forKey: "debugSeed") {
            let ek = CalendarStore.shared.ek
            let e = EKEvent(eventStore: ek)
            e.calendar = ek.defaultCalendarForNewEvents
            e.title = "試しの予定"; e.location = "東京駅"; e.notes = "説明欄(出てはいけない)"
            e.startDate = Date().addingTimeInterval(-3600); e.endDate = Date().addingTimeInterval(600)
            try? ek.save(e, span: .thisEvent, commit: true)
            // スワイプで消す確かめ用(2026-12-05): 「ファミリー」のカレンダーの予定も1つ
            let fam = ek.calendars(for: .event).first { $0.title == "ファミリー" } ?? {
                let c = EKCalendar(for: .event, eventStore: ek)
                c.title = "ファミリー"; c.source = ek.defaultCalendarForNewEvents?.source
                try? ek.saveCalendar(c, commit: true)
                return c
            }()
            let f = EKEvent(eventStore: ek)
            f.calendar = fam; f.title = "試しのファミリー予定"
            f.startDate = Date().addingTimeInterval(1800); f.endDate = Date().addingTimeInterval(3600)
            try? ek.save(f, span: .thisEvent, commit: true)
        }
        // 試し用(シミュレータだけ): `-debugNoGeo 1` で位置を聞かない(押す道具がなく、位置の窓が消せないため)
        if UserDefaults.standard.bool(forKey: "debugNoGeo") {
            uc.addUserScript(WKUserScript(source: "Geolocation.prototype.watchPosition=function(){return 0};Geolocation.prototype.getCurrentPosition=function(a,b){b&&b({code:1})};",
                                          injectionTime: .atDocumentStart, forMainFrameOnly: true))
        }
        // 試し用(シミュレータだけ): アプリの tmp/debug.js を置くと、ページで1回動かして消す(画面を押す道具の代わり)
        Timer.scheduledTimer(withTimeInterval: 1, repeats: true) { [weak self] _ in
            let u = FileManager.default.temporaryDirectory.appendingPathComponent("debug.js")
            guard let js = try? String(contentsOf: u, encoding: .utf8) else { return }
            try? FileManager.default.removeItem(at: u)
            self?.web.evaluateJavaScript(js) { r, e in
                try? "\(r ?? "")\(e.map { " ERR \($0)" } ?? "")".write(to: u.deletingLastPathComponent().appendingPathComponent("debug.out"), atomically: true, encoding: .utf8)
            }
        }
        #endif
    }

    /// 実機の確かめ用: いまのページの様子を Documents/shindan.json に書く
    func writeDiag() {
        let js = """
        JSON.stringify({ at: new Date().toString(), href: location.href,
          build: typeof BUILD !== 'undefined' ? BUILD : null, daily: typeof DAILY !== 'undefined' ? DAILY : null,
          hasDirUrl: typeof dirUrl === 'function', hasBuildCheck: typeof window.travBuildCheck === 'function',
          cards: [...document.querySelectorAll('#cards .card')].map(c => ({ name: ((c.querySelector('.name') || {}).innerText || '').slice(0, 40),
            btns: [...c.querySelectorAll('.btns a')].map(a => a.textContent.trim().slice(0, 12)), dir: c.querySelectorAll('a[data-dir]').length })),
          items: typeof items !== 'undefined' && Array.isArray(items) ? items.map(it => ({ name: String(it.name || '').slice(0, 40), type: it.type || '', gcal: !!it.gcal,
            lat: it.lat != null, q: !!it.googleQuery, country: it.country || '', noPlace: !!it.noPlace })) : null,
          next: (function () {   // 明日の予定も(画面を動かさずに)同じ読み方で読み、ボタンが出る形かを見る。1回だけ読む
            if (!window.__shindanNext && typeof gcalDay === 'function' && typeof addDays === 'function') {
              window.__shindanNext = { state: 'reading' };
              var d = addDays(new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10), 1);
              gcalDay(d).then(function (l) { window.__shindanNext = { state: 'ok', date: d, items: (l || []).map(function (it) {
                var h = ''; try { h = cardHtml(it, 0); } catch (e) { h = 'ERR ' + e; }
                return { name: String(it.name || '').slice(0, 40), time: it.time || '', lat: it.lat != null, q: String(it.googleQuery || '').slice(0, 60),
                         noPlace: !!it.noPlace, type: it.type || '', dirBtns: (h.match(/data-dir=/g) || []).length, err: h.slice(0, 3) === 'ERR' ? h.slice(0, 200) : '' }; }) }; },
                function (e) { window.__shindanNext = { state: 'err', err: String(e).slice(0, 200) }; });
            }
            return window.__shindanNext || null; })() })
        """
        web.evaluateJavaScript(js) { r, e in
            guard let dir = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask).first else { return }
            let s = (r as? String) ?? "{\"err\":\"\(String(describing: e).prefix(200))\"}"
            try? s.write(to: dir.appendingPathComponent("shindan.json"), atomically: true, encoding: .utf8)
        }
    }

    /// 今のページのモード(?mode=)
    var shownMode: Screen? {
        guard let u = web.url, let c = URLComponents(url: u, resolvingAgainstBaseURL: false) else { return nil }
        if c.queryItems?.contains(where: { $0.name == "stock" && $0.value == "1" }) == true { return .stock }
        return c.queryItems?.first { $0.name == "mode" }.flatMap { Screen(rawValue: $0.value ?? "") }
    }

    func open(_ s: Screen, date: String? = nil) {
        var c = URLComponents(string: Self.base)!
        // ストックは日常の画面に「stock=1」を付けて開く(ページが一覧と地図を出す)。古いページは日常の画面をそのまま出すだけ
        c.queryItems = [URLQueryItem(name: "mode", value: s == .stock ? Screen.daily.rawValue : s.rawValue)]
            + (date.map { [URLQueryItem(name: "date", value: $0)] } ?? [])
            + (s == .stock ? [URLQueryItem(name: "stock", value: "1")] : [])
        web.load(URLRequest(url: c.url!))
    }

    func show(_ s: Screen) {
        if shownMode != s || web.url == nil { open(s) }
    }

    func reloadPage() { web.reload() }

    /// アプリを離れる時にページへ伝える(2026-12-05)。WKWebView の中では visibilitychange が届かず、
    /// 「元に戻す」を待っている予定が、離れている間に消えてしまうため。ページは待っている分を取りやめる(消さない)
    func pageHidden() { PageVoice.shared.stop(); web.evaluateJavaScript("window.travHidden && window.travHidden()") }
    func pageShown() {
        web.evaluateJavaScript("window.travShown && window.travShown()")
        buildCheck()
    }
    /// 公開ページに新しい版が出ていたら読み直させる(2026-12-18)。アプリを開きっぱなしだと、push した直し
    /// (経路ボタン)がいつまでも出なかったため。新しいページは travBuildCheck、古いページは checkNewBuild を使う
    func buildCheck() {
        web.evaluateJavaScript("window.travBuildCheck ? (window.travBuildCheck(), 1) : (typeof checkNewBuild === 'function' ? (sessionStorage.setItem('build-reload', ''), checkNewBuild(), 2) : 0)")
    }

    /// iPhone のカレンダーが変わった時(2026-12-05)。ページに任せ、行き先さがしの途中などは閉じるまで読み直さない。
    /// 古いページ(travCalChanged がない)は、前の通りすぐ読み直す
    func calendarChanged() {
        web.evaluateJavaScript("window.travCalChanged ? (window.travCalChanged(), 1) : 0") { [weak self] r, _ in
            if (r as? NSNumber)?.intValue != 1 { self?.web.reload() }
        }
    }

    /// 開いている間は3分おきに、Google から取りに行かせ、ページにも読み直しを確かめさせる(2026-12-05)。
    /// 変わっていた時だけページが出し直す(Google 直結の時は iPhone のカレンダーを通らないので、ページが自分で確かめる)
    private var autoTimer: Timer?
    func startAutoRefresh() {
        autoTimer?.invalidate()
        autoTimer = Timer.scheduledTimer(withTimeInterval: 180, repeats: true) { [weak self] _ in
            Task { @MainActor in
                CalendarStore.shared.syncFromGoogle()
                self?.recheck()
                self?.buildCheck()
            }
        }
    }
    func stopAutoRefresh() { autoTimer?.invalidate(); autoTimer = nil }
    func recheck() { web.evaluateJavaScript("window.travRecheck && window.travRecheck()") }

    @objc private func reload(_ rc: UIRefreshControl) {
        CalendarStore.shared.syncFromGoogle()
        web.reload()
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.8) { rc.endRefreshing() }
    }

    private func isOurs(_ u: URL?) -> Bool {
        guard let u else { return true }
        if u.scheme == "about" || u.scheme == "data" || u.scheme == "blob" { return true }
        return u.host == "takuma181ww-art.github.io" && u.path.hasPrefix("/trip-map")
    }

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping @MainActor (WKNavigationActionPolicy) -> Void) {
        // ページの中の読み込み(地図のタイルなど)はそのまま。押して移るものだけ外へ
        if action.targetFrame?.isMainFrame != false, !isOurs(action.request.url), let u = action.request.url,
           action.navigationType == .linkActivated || action.targetFrame == nil {
            UIApplication.shared.open(u)
            decisionHandler(.cancel)
            return
        }
        decisionHandler(.allow)
    }

    // 白いままにしない(2026-12-05 Taku「iPhone Air で開くと何も出ない」)
    // - ページの中身を iOS が止めた(裏にいる間にメモリが足りなくなった など)→ 読み直す
    // - 電波がなくて読めなかった → 知らせと「読み直す」を出す(前は何も出ず、白いままだった)
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        webView.reload()
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        showLoadError(error)
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        showLoadError(error)
    }

    private func showLoadError(_ error: Error) {
        if (error as NSError).code == NSURLErrorCancelled { return }   // 別のページへ移った時の取りやめは、まちがいではない
        let back = (web.url?.absoluteString).flatMap { isOurs(URL(string: $0)) && $0.hasPrefix("http") ? $0 : nil }
            ?? Self.base + "?mode=" + (Router.shared.tab == .stock ? "daily&stock=1" : Router.shared.tab.rawValue)
        let html = """
            <meta name=viewport content="width=device-width,initial-scale=1">
            <body style="font:17px -apple-system;padding:40px 24px;color:#333;background:#f4f3ef">
            <p style="font-size:22px;font-weight:700">ページを読めませんでした</p>
            <p>電波や Wi-Fi を確かめて、下のボタンを押してください。</p>
            <p style="color:#888;font-size:13px">\(error.localizedDescription)</p>
            <a href="\(back)" style="display:block;margin-top:24px;padding:16px;border-radius:14px;background:#e8590c;color:#fff;text-align:center;font-weight:700;text-decoration:none">読み直す</a>
            </body>
            """
        web.loadHTMLString(html, baseURL: nil)
    }

    // ページの中で旅行・日常・月を移ったら(月の日付から日常へ など)、下のボタンもそろえる
    func webView(_ webView: WKWebView, didCommit navigation: WKNavigation!) {
        if let m = shownMode, Router.shared.tab != m { Router.shared.tab = m }
    }

    // target=_blank
    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration,
                 for action: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        if let u = action.request.url {
            if isOurs(u) { webView.load(URLRequest(url: u)) } else { UIApplication.shared.open(u) }
        }
        return nil
    }

    // ページの confirm / alert(つながりを切る確認など)
    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping @MainActor (Bool) -> Void) {
        let a = UIAlertController(title: nil, message: message, preferredStyle: .alert)
        a.addAction(UIAlertAction(title: "やめる", style: .cancel) { _ in completionHandler(false) })
        a.addAction(UIAlertAction(title: "OK", style: .default) { _ in completionHandler(true) })
        top()?.present(a, animated: true) ?? completionHandler(false)
    }

    func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping @MainActor () -> Void) {
        let a = UIAlertController(title: nil, message: message, preferredStyle: .alert)
        a.addAction(UIAlertAction(title: "OK", style: .default) { _ in completionHandler() })
        top()?.present(a, animated: true) ?? completionHandler()
    }

    private func top() -> UIViewController? {
        var v = GoogleAuth.activeWindow()?.rootViewController
        while let p = v?.presentedViewController { v = p }
        return v
    }
}

struct WebScreen: UIViewRepresentable {
    func makeUIView(context: Context) -> WKWebView { WebHost.shared.web }
    func updateUIView(_ v: WKWebView, context: Context) {}
}
