import SwiftUI
import EventKit
import WidgetKit

/// 画面と知らせに出す予定。説明欄(notes)は持たない
struct Ev: Identifiable, Hashable {
    let id: String
    let title: String
    let start: Date
    let end: Date
    let allDay: Bool
    let location: String?
    let calendarTitle: String
    let calendarID: String
    let color: Color

    init(_ e: EKEvent) {
        id = (e.eventIdentifier ?? UUID().uuidString) + "@" + String(e.startDate.timeIntervalSince1970)
        title = (e.title?.isEmpty == false) ? e.title! : "(名前なし)"
        start = e.startDate
        end = e.endDate
        allDay = e.isAllDay
        // 場所は1行目だけ(住所の続きは出さない)
        let loc = e.location?.split(whereSeparator: \.isNewline).first.map(String.init)?
            .trimmingCharacters(in: .whitespaces)
        location = (loc?.isEmpty == false) ? loc : nil
        calendarTitle = e.calendar?.title ?? ""
        calendarID = e.calendar?.calendarIdentifier ?? ""
        if let cg = e.calendar?.cgColor { color = Color(cgColor: cg) } else { color = .accentColor }
    }

    var timeText: String { allDay ? "終日" : JP.time.string(from: start) }

    /// 知らせ用の1行: 「15:00 歯医者(たまプラーザ)」
    var line: String {
        var s = "\(timeText) \(title)"
        if let l = location { s += "(\(l))" }
        return s
    }
}

@MainActor
final class CalendarStore: ObservableObject {
    static let shared = CalendarStore()
    let ek = EKEventStore()
    @Published private(set) var status: EKAuthorizationStatus = EKEventStore.authorizationStatus(for: .event)
    @Published private(set) var version = 0   // カレンダーが変わったら増える(画面の読み直し用)

    var authorized: Bool { status == .fullAccess }

    /// ページ自身が書いた(消した・動かした)直後は、ページを読み直さない(2026-12-05)。
    /// 読み直すと開いている「1日の予定」が閉じ、「元に戻す」を待っている予定が取りやめになるため
    private var quietUntil = Date.distantPast
    func quietReload() { quietUntil = Date().addingTimeInterval(3) }

    private init() {
        NotificationCenter.default.addObserver(forName: .EKEventStoreChanged, object: ek, queue: .main) { [weak self] _ in
            Task { @MainActor in
                guard let self else { return }
                if Date() >= self.quietUntil { self.version += 1 }
                await Notifier.reschedule()
                WidgetCenter.shared.reloadAllTimelines()   // ウィジェット・ロック画面の「次の予定」も一緒に書きかえる
            }
        }
    }

    /// iPhone のカレンダーに、Google から新しい予定を取りに行かせる(2026-12-05)。
    /// Google のアカウントは iPhone が「時々取りに行く」形で、届くまで30分以上かかることがあった(Claude が入れた予定が手で更新するまで出なかった)。
    /// 開いた時・戻った時・開いている間は数分おき・下に引いた時に呼ぶ。新しいものが届くと EKEventStoreChanged → 画面とウィジェットを読み直す
    func syncFromGoogle() {
        if authorized { ek.refreshSourcesIfNecessary() }
    }

    func refresh() async {
        syncFromGoogle()
        status = EKEventStore.authorizationStatus(for: .event)
        if status == .notDetermined { await requestAccess() }
        version += 1
    }

    func requestAccess() async {
        _ = try? await ek.requestFullAccessToEvents()
        status = EKEventStore.authorizationStatus(for: .event)
        if authorized {
            ek.reset()
            await Notifier.requestPermission()
            await Notifier.reschedule()
        }
        version += 1
    }

    func events(from: Date, to: Date) -> [Ev] {
        guard authorized else { return [] }
        return Self.events(ek, from: from, to: to)
    }

    func events(on day: Date) -> [Ev] {
        let s = JP.cal.startOfDay(for: day)
        return events(from: s, to: JP.cal.date(byAdding: .day, value: 1, to: s)!)
    }

    nonisolated static func events(_ ek: EKEventStore, from: Date, to: Date) -> [Ev] {
        let p = ek.predicateForEvents(withStart: from, end: to, calendars: nil)
        return ek.events(matching: p)
            .filter { $0.status != .canceled }
            .sorted { ($0.isAllDay ? 0 : 1, $0.startDate) < ($1.isAllDay ? 0 : 1, $1.startDate) }
            .map(Ev.init)
    }

    // ---- 書き込み ----

    var writableCalendars: [EKCalendar] {
        guard authorized else { return [] }
        return ek.calendars(for: .event)
            .filter { $0.allowsContentModifications }
            .sorted { $0.title < $1.title }
    }

    func calendar(id: String?) -> EKCalendar? {
        guard let id, !id.isEmpty else { return nil }
        return ek.calendar(withIdentifier: id)
    }

    /// 「個人」と言った時の入れ先(設定 → なければ iPhone の既定)。
    /// ふだんの入れ先はファミリー(2026-12-23)。設定や既定がファミリーと同じ時は、個人と言っても分かれないので、ほかの書けるカレンダーにする
    var ownCalendar: EKCalendar? {
        let fam = familyCalendar?.calendarIdentifier
        let c = [calendar(id: Prefs.d.string(forKey: Prefs.ownCalendarID)), ek.defaultCalendarForNewEvents].compactMap { $0 }
        return c.first { $0.calendarIdentifier != fam }
            ?? writableCalendars.first { $0.calendarIdentifier != fam && $0.source?.sourceIdentifier == familyCalendar?.source?.sourceIdentifier }
            ?? writableCalendars.first { $0.calendarIdentifier != fam } ?? c.first
    }

    /// ふだんの入れ先 = ファミリー(設定 → なければ名前に「ファミリー」「家族」「Family」が入ったもの)
    var familyCalendar: EKCalendar? {
        if let c = calendar(id: Prefs.d.string(forKey: Prefs.familyCalendarID)) { return c }
        return writableCalendars.first { c in
            ["ファミリー", "家族", "Family", "family"].contains { c.title.contains($0) }
        }
    }

    /// アプリから入れる予定には、2時間前の知らせを付ける(2026-12-04 Taku。終日の予定には付けない)
    static let alarmBefore: TimeInterval = 2 * 3600
    static func addDefaultAlarm(_ e: EKEvent) {
        guard !e.isAllDay else { return }
        e.alarms = [EKAlarm(relativeOffset: -alarmBefore)]
    }

    @discardableResult
    func add(_ draft: Draft, calendar: EKCalendar) throws -> EKEvent {
        let e = EKEvent(eventStore: ek)
        e.title = draft.title
        e.startDate = draft.start
        e.endDate = draft.end
        e.isAllDay = draft.allDay
        e.location = draft.location.isEmpty ? nil : draft.location
        e.calendar = calendar
        Self.addDefaultAlarm(e)
        try ek.save(e, span: .thisEvent, commit: true)
        if let p = draft.pin { WebHost.shared.bridge.savePin(e, lat: p.lat, lng: p.lng) }
        version += 1
        return e
    }
}
