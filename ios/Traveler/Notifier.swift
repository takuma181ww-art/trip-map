import Foundation
import EventKit
import UserNotifications
import BackgroundTasks
import WidgetKit

/// 端末の中で鳴らす知らせ(サーバーなし)
/// - 朝: 今日の予定のまとめ(「見なかった日だけ」なら、朝の時刻より前に今日の画面を見た日は出さない)
/// - 夜: 明日の予定
/// 7日先まで予約し、アプリを開いた時・カレンダーが変わった時・裏の読み直しで作り直す。
/// (アプリを長く開かずに足した予定は、iOS が裏の読み直しをしてくれるまで知らせに入らないことがある)
enum Notifier {
    static let refreshID = "com.takuvlog.Traveler.ios.refresh"
    private static let prefix = "trav-"

    static func requestPermission() async {
        _ = try? await UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound, .badge])
    }

    static func authorized() async -> Bool {
        let s = await UNUserNotificationCenter.current().notificationSettings()
        return s.authorizationStatus == .authorized || s.authorizationStatus == .provisional
    }

    static func reschedule() async {
        let center = UNUserNotificationCenter.current()
        let pending = await center.pendingNotificationRequests()
        center.removePendingNotificationRequests(withIdentifiers: pending.map(\.identifier).filter { $0.hasPrefix(prefix) })
        scheduleBackgroundRefresh()

        guard await authorized(), EKEventStore.authorizationStatus(for: .event) == .fullAccess else { return }

        let d = Prefs.d
        let cal = JP.cal
        let now = Date()
        let ek = EKEventStore()

        for i in 0..<7 {
            guard let day = cal.date(byAdding: .day, value: i, to: cal.startOfDay(for: now)),
                  let next = cal.date(byAdding: .day, value: 1, to: day) else { continue }

            if d.bool(forKey: Prefs.morningOn) {
                let fire = day.addingTimeInterval(TimeInterval(d.integer(forKey: Prefs.morningMinutes) * 60))
                let skip = i == 0 && d.bool(forKey: Prefs.onlyIfUnseen) && Prefs.seenToday()
                if fire > now && !skip {
                    let evs = CalendarStore.events(ek, from: day, to: next)
                    await add(center, id: prefix + "m-" + Prefs.dayKey(day), at: fire,
                              title: "今日の予定", empty: "今日は予定がありません", evs: evs, day: "today")
                }
            }
            if d.bool(forKey: Prefs.eveningOn) {
                let fire = day.addingTimeInterval(TimeInterval(d.integer(forKey: Prefs.eveningMinutes) * 60))
                if fire > now, let after = cal.date(byAdding: .day, value: 1, to: next) {
                    let evs = CalendarStore.events(ek, from: next, to: after)
                    // 明日の予定がない夜は鳴らさない
                    if !evs.isEmpty {
                        await add(center, id: prefix + "e-" + Prefs.dayKey(day), at: fire,
                                  title: "明日の予定", empty: "", evs: evs, day: "tomorrow")
                    }
                }
            }
        }
    }

    private static func add(_ center: UNUserNotificationCenter, id: String, at: Date,
                            title: String, empty: String, evs: [Ev], day: String) async {
        let c = UNMutableNotificationContent()
        c.title = evs.isEmpty ? title : "\(title) \(evs.count)件"
        var lines = evs.prefix(5).map(\.line)
        if evs.count > 5 { lines.append("ほか\(evs.count - 5)件") }
        c.body = evs.isEmpty ? empty : lines.joined(separator: "\n")
        if day == "today" {
            Shared.registerDefaults()
            if Shared.d.bool(forKey: Shared.bandAuto) { c.body += "\n☀︎ 押すと天気の帯を出します" }
        }
        c.sound = .default
        c.userInfo = ["day": day]
        let comps = JP.cal.dateComponents([.year, .month, .day, .hour, .minute], from: at)
        let req = UNNotificationRequest(identifier: id, content: c,
                                        trigger: UNCalendarNotificationTrigger(dateMatching: comps, repeats: false))
        try? await center.add(req)
    }

    /// 今日の画面を見た(「見なかった日だけ」用)。朝のまとめの前なら今日の分を取り消す
    static func markSeenToday() {
        let d = Prefs.d
        let today = Prefs.dayKey(Date())
        guard d.string(forKey: Prefs.seenDay) != today else { return }
        d.set(today, forKey: Prefs.seenDay)
        if d.bool(forKey: Prefs.onlyIfUnseen) {
            UNUserNotificationCenter.current().removePendingNotificationRequests(withIdentifiers: [prefix + "m-" + today])
        }
    }

    static func scheduleBackgroundRefresh() {
        let r = BGAppRefreshTaskRequest(identifier: refreshID)
        r.earliestBeginDate = Date().addingTimeInterval(15 * 60)   // 前は1時間。実際にいつ動くかは iPhone が決める
        try? BGTaskScheduler.shared.submit(r)
    }

    static func handle(_ task: BGAppRefreshTask) {
        scheduleBackgroundRefresh()   // 次の分も頼んでおく(前は開いて離れた時だけ頼んでいた)
        let work = Task {
            // アプリを開いていない時も、Google から取りに行かせてウィジェットを書きかえる(2026-12-05)
            await MainActor.run { CalendarStore.shared.syncFromGoogle() }
            try? await Task.sleep(for: .seconds(15))
            await reschedule()
            await BandController.refresh()   // 出ている帯の天気を取り直す
            WidgetCenter.shared.reloadAllTimelines()
            task.setTaskCompleted(success: true)
        }
        task.expirationHandler = { work.cancel() }
    }
}
