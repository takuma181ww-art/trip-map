import SwiftUI

/// 起動した時に開く画面
enum Screen: String, CaseIterable, Identifiable {
    case trip, daily, month, stock   // stock = トラベルリストの写し(日常の画面でストックを開く。2026-12-15)
    var id: String { rawValue }
    var label: String {
        switch self {
        case .trip: return "✈︎ 旅行"
        case .daily: return "🏠 日常"
        case .month: return "📅 月"
        case .stock: return "⭐ ストック"
        }
    }
}

/// 設定(UserDefaults)。時刻は 0時からの分で持つ
enum Prefs {
    static let startScreen = "startScreen"          // Screen.rawValue
    static let morningOn = "morningOn"
    static let morningMinutes = "morningMinutes"    // 既定 7:30
    static let onlyIfUnseen = "onlyIfUnseen"        // 朝より前に今日を見た日は朝のまとめを出さない
    static let eveningOn = "eveningOn"
    static let eveningMinutes = "eveningMinutes"    // 既定 21:00
    static let ownCalendarID = "ownCalendarID"
    static let familyCalendarID = "familyCalendarID"
    static let seenDay = "seenDay"                  // 今日の画面を見た日 yyyy-MM-dd

    static func registerDefaults() {
        UserDefaults.standard.register(defaults: [
            startScreen: Screen.daily.rawValue,
            morningOn: true,
            morningMinutes: 7 * 60 + 30,
            onlyIfUnseen: true,
            eveningOn: true,
            eveningMinutes: 21 * 60,
        ])
    }

    static var d: UserDefaults { registerDefaults(); return .standard }

    static func dayKey(_ date: Date) -> String {
        let f = DateFormatter()
        f.calendar = Calendar(identifier: .gregorian)
        f.locale = Locale(identifier: "en_US_POSIX")
        f.dateFormat = "yyyy-MM-dd"
        return f.string(from: date)
    }

    static func seenToday() -> Bool { d.string(forKey: seenDay) == dayKey(Date()) }
}

@MainActor
final class Router: ObservableObject {
    static let shared = Router()
    @Published var tab: Screen
    @Published var showAdd = false
    @Published var addText = ""
    @Published var addDay: Date?
    @Published var focusTomorrow = false
    /// 入れる画面の下の月(ページ)で押した日
    @Published var addPickedDay: Date?

    private init() {
        tab = Screen(rawValue: Prefs.d.string(forKey: Prefs.startScreen) ?? "") ?? .daily
    }

    /// Siri やボタン(下の「入れる」・月の画面の赤いボタン)から「予定を入れる」画面を開く。
    /// day は月の画面で選んでいた日(言葉に日にちがない時はこの日)
    func openAdd(_ text: String, day: Date? = nil) {
        addText = text
        addDay = day
        showAdd = true
    }
}

/// 日本語の日時の書き方
enum JP {
    static let cal: Calendar = {
        var c = Calendar(identifier: .gregorian)
        c.locale = Locale(identifier: "ja_JP")
        c.timeZone = .current
        return c
    }()

    private static func fmt(_ s: String) -> DateFormatter {
        let f = DateFormatter()
        f.calendar = cal
        f.locale = Locale(identifier: "ja_JP")
        f.dateFormat = s
        return f
    }
    static let time = fmt("H:mm")
    static let dayLong = fmt("M月d日(E)")
    static let month = fmt("yyyy年M月")

    static func dayTitle(_ date: Date) -> String {
        let today = cal.startOfDay(for: Date())
        let diff = cal.dateComponents([.day], from: today, to: cal.startOfDay(for: date)).day ?? 99
        let base = dayLong.string(from: date)
        switch diff {
        case 0: return "今日 " + base
        case 1: return "明日 " + base
        case 2: return "あさって " + base
        default: return base
        }
    }
}
