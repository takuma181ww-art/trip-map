import EventKit
import WebKit

/// アプリの中のページ(地図とカード・月)へ、iPhone のカレンダーの予定を渡す(2026-12-03 Taku「日常に予定が出ない」)
/// ページは Google カレンダーの API の形で読み書きするので、同じ形で答える(Google にはつながない)
/// 2026-12-05: Google にログインしてあれば、ページは Google と直接やりとりし、ここは通行証(gauth)を渡すだけ。ログインしていない時の控え
/// - 予定の説明欄は渡さない(画面に出さない決まり)。ただし 2020年はじめの「ストックの鍵」の予定(画面には出ない)と、【時刻表】の所だけは渡す
/// - Google だけにある「予定の印」(位置・行けた など)は、この端末に覚える
/// - 答えるのは自分のページ(takuma181ww-art.github.io/trip-map)だけ
@MainActor
final class CalendarBridge: NSObject, WKScriptMessageHandlerWithReply {
    static let name = "trav"
    private var store: CalendarStore { .shared }
    private var ek: EKEventStore { store.ek }
    private static let ppKey = "eventMarks"   // [eventId: [String: String]]

    func userContentController(_ uc: WKUserContentController, didReceive message: WKScriptMessage,
                               replyHandler: @escaping @MainActor @Sendable (Any?, String?) -> Void) {
        let origin = message.frameInfo.securityOrigin
        guard origin.host == "takuma181ww-art.github.io" || origin.host == "localhost" else { replyHandler(nil, "denied"); return }
        guard let m = message.body as? [String: Any], let path = m["path"] as? String else { replyHandler(nil, "bad"); return }
        let method = (m["method"] as? String) ?? "GET"
        let body = (m["body"] as? String).flatMap { $0.data(using: .utf8) }.flatMap { try? JSONSerialization.jsonObject(with: $0) } as? [String: Any] ?? [:]

        // Google と直接やりとりする時の通行証(2026-12-05)。iPhone のカレンダーの許可とは別なので、許可の確かめより前に答える
        if path == "gauth" {
            Task { replyHandler(await GoogleAuth.shared.state(), nil) }
            return
        }
        if path == "glogin" {
            Task { _ = await GoogleAuth.shared.login(); replyHandler(await GoogleAuth.shared.state(), nil) }
            return
        }
        if path == "glogout" {
            Task { await GoogleAuth.shared.logout(); replyHandler(true, nil) }
            return
        }
        // 言葉の読み(ローマ字)。予定名「渡辺歯科」と場所「ワタナベ歯科医院」が同じ所かを見るため(2026-12-07)。
        // 端末の中の辞書で読むだけ・カレンダーの許可はいらない
        if path == "reading" {
            let texts = (body["texts"] as? [String]) ?? []
            replyHandler(texts.prefix(60).map(Self.reading), nil)
            return
        }
        // 月の画面の赤い「予定を入れる」ボタン(2026-12-11)。アプリの入れる画面(話す・打つ)を開く。day は選んでいた日(yyyy-MM-dd)
        if path == "add" || path == "pickDay" {
            let f = DateFormatter()
            f.calendar = Calendar(identifier: .gregorian); f.locale = Locale(identifier: "en_US_POSIX"); f.timeZone = .current
            f.dateFormat = "yyyy-MM-dd"
            let day = (body["day"] as? String).flatMap { f.date(from: $0) }
            // 入れる画面の下に埋めこんだ月で日を押した時(2026-12-11)。入れる日をその日にする
            if path == "pickDay" { if let day { Router.shared.addPickedDay = day }; replyHandler(true, nil); return }
            Router.shared.openAdd((body["text"] as? String) ?? "", day: day)
            replyHandler(true, nil)
            return
        }
        // 日常の画面の「🎤 話して入れる」(2026-12-25)。聞き取った言葉を返すだけ。カレンダーの許可はいらない
        if path == "speech" {
            PageVoice.shared.listen(replyHandler)
            return
        }
        if path == "speechStop" {
            PageVoice.shared.stop()
            replyHandler(true, nil)
            return
        }
        if path == "connect" {
            Task { await store.requestAccess(); replyHandler(store.authorized, nil) }
            return
        }
        guard store.authorized else { replyHandler(nil, "auth"); return }
        if path == "timetable", method == "POST" {
            Task { replyHandler(await askRelay(body), nil) }
            return
        }
        do { replyHandler(try handle(path: path, method: method, body: body), nil) }
        catch { replyHandler(nil, "gcal \(error.localizedDescription)") }
    }

    // MARK: - Google の API の形

    private func handle(path: String, method: String, body: [String: Any]) throws -> Any {
        let comps = URLComponents(string: "https://x/" + path)
        let parts = (comps?.percentEncodedPath ?? "").split(separator: "/").map { String($0).removingPercentEncoding ?? String($0) }
        let q = Dictionary((comps?.queryItems ?? []).map { ($0.name, $0.value ?? "") }, uniquingKeysWith: { a, _ in a })

        if parts == ["users", "me", "calendarList"], method == "GET" {
            return ["items": calendarList()]
        }
        guard parts.count >= 3, parts[0] == "calendars", parts[2] == "events" else { throw Err.notFound }
        let calId = parts[1]
        if parts.count == 3, method == "GET" { return ["items": events(calId: calId, q: q)] }
        if parts.count == 3, method == "POST" { return try create(calId: calId, body: body) }
        if parts.count == 5, parts[4] == "move", method == "POST" { return try move(id: parts[3], from: calId, to: q["destination"] ?? "") }
        if parts.count == 4, method == "GET" {   // 1件だけ(移したあと、元のカレンダーに残っていないかを見る時)
            guard let e = find(parts[3]), let c = e.calendar, webId(c) == calId else { throw Err.notFound }
            return ["id": parts[3], "status": "confirmed", "summary": e.title ?? ""]
        }
        if parts.count == 4, method == "PATCH" { return try patch(id: parts[3], body: body) }
        if parts.count == 4, method == "DELETE" { return try remove(id: parts[3]) }
        throw Err.notFound
    }

    /// 日本語の読みをローマ字に(渡辺 → watanabe・ワタナベ → watanabe)
    static func reading(_ s: String) -> String {
        let cf = s as CFString
        let tok = CFStringTokenizerCreate(nil, cf, CFRangeMake(0, CFStringGetLength(cf)), kCFStringTokenizerUnitWordBoundary, Locale(identifier: "ja") as CFLocale)
        var out = ""
        while CFStringTokenizerAdvanceToNextToken(tok) != [] {
            let r = CFStringTokenizerGetCurrentTokenRange(tok)
            if let t = CFStringTokenizerCopyCurrentTokenAttribute(tok, kCFStringTokenizerAttributeLatinTranscription) as? String { out += t }
            else { out += (s as NSString).substring(with: NSRange(location: r.location, length: r.length)) }
        }
        return out
    }

    private enum Err: Error { case notFound, readOnly, notRemoved, repeating }

    /// 祝日のカレンダーは、ページが見分けられるよう id に「#holiday@」を入れる
    private func webId(_ c: EKCalendar) -> String {
        c.type == .subscription && (c.title.contains("祝日") || c.title.lowercased().contains("holiday"))
            ? "jp#holiday@" + c.calendarIdentifier : c.calendarIdentifier
    }
    private func calendar(webId: String) -> EKCalendar? {
        ek.calendar(withIdentifier: webId.replacingOccurrences(of: "jp#holiday@", with: ""))
    }

    private func calendarList() -> [[String: Any]] {
        let own = store.ownCalendar?.calendarIdentifier
        return ek.calendars(for: .event).map { c in
            ["id": webId(c), "summary": c.title, "primary": c.calendarIdentifier == own,
             "backgroundColor": Self.hex(c.cgColor),   // 月の色分け(カレンダーごとの色)
             "accessRole": c.allowsContentModifications ? "writer" : "reader", "hidden": false]
        }
    }

    /// カレンダーの色を「#rrggbb」に
    private static func hex(_ c: CGColor?) -> String {
        guard let c, let s = CGColorSpace(name: CGColorSpace.sRGB),
              let k = c.converted(to: s, intent: .defaultIntent, options: nil)?.components, k.count >= 3 else { return "#546e7a" }
        return "#" + k.prefix(3).map { String(format: "%02x", Int((max(0, min(1, $0)) * 255).rounded())) }.joined()
    }

    private static let iso: ISO8601DateFormatter = { let f = ISO8601DateFormatter(); f.formatOptions = [.withInternetDateTime]; f.timeZone = .current; return f }()
    private static let day: DateFormatter = {
        let f = DateFormatter(); f.calendar = Calendar(identifier: .gregorian); f.locale = Locale(identifier: "en_US_POSIX")
        f.timeZone = .current; f.dateFormat = "yyyy-MM-dd"; return f
    }()
    private static let stockUntil = DateComponents(calendar: Calendar(identifier: .gregorian), year: 2020, month: 1, day: 3).date!

    /// 繰り返しの予定は同じ id になるので、始まりの時刻をつけて1回ずつ分ける
    private func eventId(_ e: EKEvent) -> String {
        e.hasRecurrenceRules ? "\(e.calendarItemIdentifier)~\(Int(e.startDate.timeIntervalSince1970))" : e.calendarItemIdentifier
    }

    private func events(calId: String, q: [String: String]) -> [[String: Any]] {
        guard let c = calendar(webId: calId),
              let from = q["timeMin"].flatMap(Self.parse), let to = q["timeMax"].flatMap(Self.parse), from < to else { return [] }
        let marks = Self.marks()
        let watch = Self.delWatch()
        let pred = ek.predicateForEvents(withStart: from, end: to, calendars: [c])
        return ek.events(matching: pred).filter { $0.status != .canceled }.sorted { $0.startDate < $1.startDate }.map { e in
            let id = eventId(e)
            var o: [String: Any] = ["id": id, "status": "confirmed", "summary": e.title ?? ""]
            if let l = e.location, !l.isEmpty { o["location"] = l }
            if e.isAllDay {
                o["start"] = ["date": Self.day.string(from: e.startDate)]
                let endDay = JP.cal.date(byAdding: .day, value: 1, to: JP.cal.startOfDay(for: e.endDate))!
                o["end"] = ["date": Self.day.string(from: endDay)]
            } else {
                o["start"] = ["dateTime": Self.iso.string(from: e.startDate)]
                o["end"] = ["dateTime": Self.iso.string(from: e.endDate)]
            }
            // 説明欄は渡さない。ストックの鍵(2020年はじめの印の予定)だけ渡す
            if e.startDate < Self.stockUntil, let n = e.notes, n.contains("stock-key:") { o["description"] = n }
            if c.type == .subscription, let n = e.notes { o["description"] = String(n.prefix(40)) }   // 祝日の種類(祭日/行事)
            // 【時刻表】〜【/時刻表】の所だけは渡す(「次の便」を出すため。ほかの説明は渡さない。2026-12-04 Taku)
            if o["description"] == nil, let n = e.notes, let tt = Self.timetable(in: n) { o["description"] = tt }
            if let pp = marks[id] ?? marks[e.calendarItemIdentifier] { o["extendedProperties"] = ["private": pp] }
            // 「行けた」の印だけ渡す(説明欄そのものは渡さない)。前に行った所を候補に出すため(2026-12-05)
            if let n = e.notes, n.contains("【トラベラー】行けた") { o["travWent"] = true }
            // 消したのに戻ってきた予定(Google が消すのを受けつけなかった)。ページが知らせる(2026-12-05)
            if !e.hasRecurrenceRules, let x = e.calendarItemExternalIdentifier, let w = watch[x],
               Date().timeIntervalSince1970 - w > 90 { o["travUndeleted"] = true }
            // ゲストのいる予定は、消す前に確かめるため「自分が主催か・ほかに何人いるか」だけ渡す(名前やメールは渡さない。2026-12-05)
            if let ps = e.attendees, !ps.isEmpty {
                o["attendees"] = ps.map { ["self": $0.isCurrentUser, "organizer": $0.participantRole == .chair] }
                o["organizer"] = ["self": e.organizer?.isCurrentUser ?? false]
            }
            return o
        }
    }

    /// 説明欄から【時刻表】〜【/時刻表】だけを抜き出す(閉じる印がなければ最後まで)
    private static func timetable(in notes: String) -> String? {
        guard let a = notes.range(of: "【時刻表】") else { return nil }
        if let b = notes.range(of: "【/時刻表】", range: a.upperBound..<notes.endIndex) {
            return String(notes[a.lowerBound..<b.upperBound])
        }
        return String(notes[a.lowerBound...]) + "\n【/時刻表】"
    }

    // MARK: - 中継(時刻表のない電車・バスを Gemini に聞く)

    /// 中継の合い言葉(アプリの中にだけある。ページには渡さない)。`中継/置く.sh` が `relay.key` をつくる。無ければ聞かない
    private static let relayKey: String = {
        guard let u = Bundle.main.url(forResource: "relay", withExtension: "key"),
              let s = try? String(contentsOf: u, encoding: .utf8) else { return "" }
        return s.trimmingCharacters(in: .whitespacesAndNewlines)
    }()
    private static let relayURL = URL(string: "https://trip-relay.taku-flower.workers.dev/timetable")!

    /// ページの代わりに中継へ聞く(Google の通行証がないので、アプリの合い言葉で通る)
    private func askRelay(_ body: [String: Any]) async -> [String: Any] {
        guard !Self.relayKey.isEmpty else { return ["status": "error", "reason": "nokey"] }
        var req = URLRequest(url: Self.relayURL, timeoutInterval: 60)
        req.httpMethod = "POST"
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        req.setValue(Self.relayKey, forHTTPHeaderField: "X-Trav-App")
        // 渡すのは日付・時刻・予定の名前・場所・駅だけ(ページが渡したものから、この5つだけ選ぶ)
        var send: [String: String] = [:]
        for k in ["date", "time", "name", "place", "stations"] { if let v = body[k] as? String { send[k] = v } }
        req.httpBody = try? JSONSerialization.data(withJSONObject: send)
        guard let (d, _) = try? await URLSession.shared.data(for: req),
              let o = try? JSONSerialization.jsonObject(with: d) as? [String: Any] else { return ["status": "error"] }
        return o
    }

    private static func parse(_ s: String) -> Date? {
        if let d = iso.date(from: s) { return d }
        let f = ISO8601DateFormatter(); f.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        return f.date(from: s)
    }

    private func find(_ id: String) -> EKEvent? {
        let base = id.components(separatedBy: "~").first ?? id
        let at = id.components(separatedBy: "~").dropFirst().first.flatMap(Double.init).map { Date(timeIntervalSince1970: $0) }
        guard let first = ek.calendarItem(withIdentifier: base) as? EKEvent else { return nil }
        guard let at, first.hasRecurrenceRules else { return first }
        let p = ek.predicateForEvents(withStart: at.addingTimeInterval(-1), end: at.addingTimeInterval(86400), calendars: [first.calendar])
        return ek.events(matching: p).first { $0.calendarItemIdentifier == base && abs($0.startDate.timeIntervalSince(at)) < 1 } ?? first
    }

    private func apply(_ body: [String: Any], to e: EKEvent) {
        if let s = body["summary"] as? String { e.title = s }
        if let l = body["location"] as? String { e.location = l.isEmpty ? nil : l }
        let s = body["start"] as? [String: Any], en = body["end"] as? [String: Any]
        if let sd = (s?["dateTime"] as? String).flatMap(Self.parse) {
            e.isAllDay = false; e.startDate = sd
            e.endDate = (en?["dateTime"] as? String).flatMap(Self.parse) ?? sd.addingTimeInterval(3600)
        } else if let sd = (s?["date"] as? String).flatMap(Self.day.date(from:)) {
            e.isAllDay = true; e.startDate = sd
            let ed = (en?["date"] as? String).flatMap(Self.day.date(from:)) ?? sd.addingTimeInterval(86400)
            e.endDate = ed.addingTimeInterval(-1)
        }
        // 説明欄には書かない(画面に出さない決まりなので、読み書きもしない)
    }

    private func create(calId: String, body: [String: Any]) throws -> Any {
        // ストックの印(2020年の予定)は作らない
        if let d = (body["start"] as? [String: Any])?["date"] as? String, d < "2021" { return [:] }
        guard let c = calendar(webId: calId), c.allowsContentModifications else { throw Err.readOnly }
        let e = EKEvent(eventStore: ek)
        e.calendar = c
        apply(body, to: e)
        CalendarStore.addDefaultAlarm(e)
        try ek.save(e, span: .thisEvent, commit: true)
        let id = eventId(e)
        if let pp = (body["extendedProperties"] as? [String: Any])?["private"] as? [String: Any] { Self.saveMarks(id, pp) }
        return ["id": id]
    }

    private func patch(id: String, body: [String: Any]) throws -> Any {
        if let pp = (body["extendedProperties"] as? [String: Any])?["private"] as? [String: Any] { Self.saveMarks(id, pp) }
        var rest = body; rest["extendedProperties"] = nil; rest["description"] = nil
        guard !rest.isEmpty else { return ["id": id] }
        guard let e = find(id) else { throw Err.notFound }
        guard e.calendar.allowsContentModifications else { throw Err.readOnly }
        apply(rest, to: e)
        try ek.save(e, span: .thisEvent, commit: true)
        return ["id": id]
    }

    /// 予定を消す(日常のカードを左にスワイプ → 削除。2026-12-05 Taku)。繰り返しの予定は「この回だけ」
    /// iPhone のカレンダーから消えると、Google カレンダー本体にも同期で消える
    private func remove(id: String) throws -> Any {
        guard let e = find(id) else { return ["id": id] }   // もうない(ほかの所で消えた)= 消せたのと同じ
        guard e.calendar.allowsContentModifications else { throw Err.readOnly }
        store.quietReload()   // ページはもう隠している。読み直すと「元に戻す」を待つほかの予定が取りやめになる
        let ext = e.hasRecurrenceRules ? nil : e.calendarItemExternalIdentifier
        try ek.remove(e, span: .thisEvent, commit: true)
        // 本当に消えたか確かめる(消えていなければ、ページが「消せませんでした」と知らせて元に戻す)
        if let ext, !ek.calendarItems(withExternalIdentifier: ext).isEmpty { throw Err.notRemoved }
        var all = Self.marks(); all[id] = nil
        UserDefaults.standard.set(all, forKey: Self.ppKey)
        // Google へは iPhone のカレンダーが送る(ふつう数十秒)。あとで戻ってきたら知らせるよう、2日だけ覚える
        if let ext {
            var w = Self.delWatch(); w[ext] = Date().timeIntervalSince1970
            UserDefaults.standard.set(w, forKey: Self.delKey)
        }
        ek.refreshSourcesIfNecessary()   // 早く Google とやりとりするよう促す
        return ["id": id]
    }

    /// 予定をほかのカレンダーへ移す(カードの「個人/ファミリー」の札をタップ。2026-12-23 Taku)。
    /// 二重に残さない: 移したあと元のカレンダーを読み直し、残っていたら失敗にする
    private func move(id: String, from: String, to: String) throws -> Any {
        guard let e = find(id), let src = e.calendar else { throw Err.notFound }
        guard let dst = calendar(webId: to) else { throw Err.notFound }
        guard src.allowsContentModifications, dst.allowsContentModifications else { throw Err.readOnly }
        guard !e.hasRecurrenceRules else { throw Err.repeating }   // 1回分だけは移せない
        if src.calendarIdentifier == dst.calendarIdentifier { return ["id": id] }
        guard webId(src) == from else { throw Err.notFound }
        store.quietReload()   // 札だけ描きかえるので、ページは読み直さない
        let title = e.title ?? "", start = e.startDate!, end = e.endDate!
        func same(in c: EKCalendar) -> [EKEvent] {
            let p = ek.predicateForEvents(withStart: start.addingTimeInterval(-1), end: max(end, start.addingTimeInterval(60)), calendars: [c])
            return ek.events(matching: p).filter { ($0.title ?? "") == title && $0.startDate == start }
        }
        let before = same(in: src).count
        var moved = e
        do {
            e.calendar = dst
            try ek.save(e, span: .thisEvent, commit: true)
        } catch {
            // アカウントがちがうなどでそのまま移せない時: 写しをつくってから元を消す。元が消えなければ写しを消して、元のままに戻す
            e.reset()
            guard e.attendees?.isEmpty ?? true else { throw error }
            let n = EKEvent(eventStore: ek)
            n.calendar = dst; n.title = e.title; n.location = e.location; n.notes = e.notes; n.url = e.url
            n.isAllDay = e.isAllDay; n.startDate = e.startDate; n.endDate = e.endDate
            n.timeZone = e.timeZone; n.availability = e.availability
            n.alarms = e.alarms?.map { $0.absoluteDate.map(EKAlarm.init(absoluteDate:)) ?? EKAlarm(relativeOffset: $0.relativeOffset) }
            try ek.save(n, span: .thisEvent, commit: true)
            do { try ek.remove(e, span: .thisEvent, commit: true) }
            catch { try? ek.remove(n, span: .thisEvent, commit: true); throw Err.notRemoved }
            moved = n
        }
        guard same(in: src).count < before else { throw Err.notRemoved }
        let new = eventId(moved)
        if new != id {   // id が変わったら、印(位置・行けた など)も一緒に移す
            var all = Self.marks()
            if let m = all[id] { all[new] = m; all[id] = nil }
            for (k, m) in all where m["after"] == "g:" + id { all[k]?["after"] = "g:" + new }
            UserDefaults.standard.set(all, forKey: Self.ppKey)
        }
        ek.refreshSourcesIfNecessary()
        return ["id": new]
    }

    /// アプリの「予定を入れる」で入れた予定の、地図の位置の印(ページが読む形)
    func savePin(_ e: EKEvent, lat: Double, lng: Double) {
        Self.saveMarks(eventId(e), ["lat": "\(lat)", "lng": "\(lng)", "exact": ""])
    }

    // MARK: - 消した予定の見張り(この端末だけ・2日)

    private static let delKey = "trav.deleted"
    private static func delWatch() -> [String: Double] {
        let now = Date().timeIntervalSince1970
        return ((UserDefaults.standard.dictionary(forKey: delKey) as? [String: Double]) ?? [:]).filter { now - $0.value < 2 * 86400 }
    }

    // MARK: - 予定の印(この端末だけ)

    private static func marks() -> [String: [String: String]] {
        (UserDefaults.standard.dictionary(forKey: ppKey) as? [String: [String: String]]) ?? [:]
    }
    private static func saveMarks(_ id: String, _ pp: [String: Any]) {
        var all = marks()
        all[id] = pp.reduce(into: [String: String]()) { r, kv in r[kv.key] = "\(kv.value)" }
        UserDefaults.standard.set(all, forKey: ppKey)
    }
}
