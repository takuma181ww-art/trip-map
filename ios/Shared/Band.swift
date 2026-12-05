import Foundation
import ActivityKit
import EventKit

/// 天気の帯(ライブアクティビティ)。中身は天気ひとまとまり
struct BandAttributes: ActivityAttributes {
    struct ContentState: Codable, Hashable {
        var snap: WxSnap
        var at: Date          // この中身をつくった時刻(3時間ごとの起点)
    }
    var place: String
}

/// 次の予定(ロック画面の1行・横置き)。説明欄は読まない
struct NextEv: Hashable {
    let title: String
    let start: Date
    let allDay: Bool
    /// 場所の名前(住所の前まで。2026-12-05 Takuさん「どこが入ったか分からない」)。なければ nil
    var place: String? = nil

    /// 場所の文字から、お店などの名前だけ(「とうふ屋うかい 鷺沼店 神奈川県川崎市…」→「とうふ屋うかい 鷺沼店」)
    static func placeName(_ loc: String?) -> String? {
        guard var s = loc?.split(whereSeparator: \.isNewline).first.map(String.init)?
            .trimmingCharacters(in: .whitespaces), !s.isEmpty else { return nil }
        for cut in ["〒", ",", "、"] { if let r = s.range(of: cut) { s = String(s[..<r.lowerBound]) } }
        if let r = s.range(of: "(北海道|東京都|京都府|大阪府|[^ 　]{2,3}県)", options: .regularExpression), r.lowerBound > s.startIndex {
            s = String(s[..<r.lowerBound])
        }
        s = s.trimmingCharacters(in: .whitespaces)
        return s.isEmpty ? nil : s
    }

    /// 小さい丸に入る短い名前: 最後の言葉の「の」の前まで・6文字まで
    /// (「フィット 車検の引き取り」→「車検」・「ワタナベ歯科」→「ワタナベ歯科」)
    var short: String {
        let words = title.split(whereSeparator: { " 　".contains($0) }).map(String.init)
        let last = words.last ?? title
        let head = last.components(separatedBy: "の").first ?? last
        return String((head.isEmpty ? last : head).prefix(6))
    }

    /// 時計の上の1行「17:00 フィット 車検の引き取り」(明日なら頭に「明日」)
    var inline: String {
        let c = WxFmt.cal
        let day: String
        if c.isDateInToday(start) { day = "" }
        else if c.isDateInTomorrow(start) { day = "明日 " }
        else { day = "\(c.component(.month, from: start))/\(c.component(.day, from: start)) " }
        return "\(day)\(allDay ? "終日" : WxFmt.hm(start)) \(title)"
    }

    var dayLabel: String {
        let c = WxFmt.cal
        if c.isDateInToday(start) { return "次の予定・きょう" }
        if c.isDateInTomorrow(start) { return "次の予定・明日" }
        return "次の予定・\(c.component(.month, from: start))/\(c.component(.day, from: start))"
    }

    /// 「あと 6時間」「あと 25分」
    func remain(from now: Date) -> String {
        let m = Int(start.timeIntervalSince(now) / 60)
        if m <= 0 { return "いま" }
        if m < 60 { return "あと \(m)分" }
        let h = m / 60
        if h < 48 { return "あと \(h)時間" }
        return "あと \(h / 24)日"
    }

    /// これから2日の予定(終日の予定は時刻のある予定がない時だけ)
    static func upcoming(limit: Int = 8, now: Date = Date()) -> [NextEv] {
        guard EKEventStore.authorizationStatus(for: .event) == .fullAccess else { return [] }
        let ek = EKEventStore()
        let end = WxFmt.cal.date(byAdding: .day, value: 2, to: WxFmt.cal.startOfDay(for: now))!
        let evs = ek.events(matching: ek.predicateForEvents(withStart: now.addingTimeInterval(-60), end: end, calendars: nil))
            .filter { $0.status != .canceled }
        let timed = evs.filter { !$0.isAllDay && $0.startDate >= now.addingTimeInterval(-60) }
            .sorted { $0.startDate < $1.startDate }
            .map { NextEv(title: name($0), start: $0.startDate, allDay: false, place: placeName($0.location)) }
        if !timed.isEmpty { return Array(timed.prefix(limit)) }
        return evs.filter(\.isAllDay).sorted { $0.startDate < $1.startDate }
            .filter { $0.startDate >= WxFmt.cal.startOfDay(for: now) }
            .prefix(limit).map { NextEv(title: name($0), start: $0.startDate, allDay: true, place: placeName($0.location)) }
    }

    private static func name(_ e: EKEvent) -> String {
        let t = (e.title ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        return t.isEmpty ? "(名前なし)" : t
    }
}
