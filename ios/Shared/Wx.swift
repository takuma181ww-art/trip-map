import Foundation
import CoreLocation
import WeatherKit

// 天気を大きな字で見る(2026-12-05 Taku)。アプリとウィジェットの両方で使う。
// 天気は WeatherKit。場所は「ふだん=自宅のあたり(1回だけ取って丸めた位置)」
// 「旅行の期間中=その日の行き先(公開ページの trips の位置)」。位置を取り続けることはしない。

enum Shared {
    static let group = "group.com.takuvlog.Traveler"
    static var d: UserDefaults { UserDefaults(suiteName: group) ?? .standard }

    // 鍵
    static let homeLat = "wx.homeLat"
    static let homeLng = "wx.homeLng"
    static let homeName = "wx.homeName"
    static let tripPlaces = "wx.tripPlaces"       // [日付: TripPlace] の JSON(アプリが公開ページから写す)
    static let snap = "wx.snap"                   // 最後に取った天気(WxSnap の JSON)
    static let bandUntil = "wx.bandUntil"         // 帯が出ている間の終わり(秒)。0 なら出ていない
    static let swapWhileBand = "wx.swapWhileBand" // 帯が出ている間、長方形の天気を「次の予定」に替える
    static let bandAuto = "wx.bandAuto"           // 帯を毎朝自動で出す
    static let bandDay = "wx.bandDay"             // 自動で出した日(1日1回)

    static func registerDefaults() {
        // 入れかえは、自分で設定でオンにした端末だけ(2026-12-05)。前は最初からオンで、奥さんの iPhone で
        // 選んでいた「天気(気温)」の枠2つが、帯が出た間ずっと同じ「次の予定」2つに変わっていた
        // 帯(ライブアクティビティ)を自動で出すのも、設定でオンにした端末だけ(2026-12-05)。前は最初からオンで、
        // アプリを開いただけで奥さんのロック画面に天気のカードと「許可しますか?」が出ていた
        d.register(defaults: [swapWhileBand: false, bandAuto: false])
        migrate()
    }

    /// 移す時の決まり(1回だけ): 前の版で残った「入れかえ」「毎朝自動」のオンを、どの端末でもいったんオフに戻す。
    /// 前の版では既定がオンだったので、本人がオンにしたのか区別できない。使う人は設定でもう一度オンにする(2026-12-05)
    static let migratedKey = "wx.migrated"
    static let migrateVersion = 1
    static func migrate() {
        guard d.integer(forKey: migratedKey) < migrateVersion else { return }
        d.set(false, forKey: swapWhileBand)
        d.set(false, forKey: bandAuto)
        d.set(migrateVersion, forKey: migratedKey)
    }

    static var bandShowing: Bool {
        d.double(forKey: bandUntil) > Date().timeIntervalSince1970
    }
    static var swapNow: Bool {
        registerDefaults()
        return bandShowing && d.bool(forKey: swapWhileBand)
    }
}

/// 旅行の日の行き先
struct TripPlace: Codable, Hashable {
    let name: String
    let lat: Double
    let lng: Double
}

/// どこの天気を出すか
struct WxPlace: Hashable {
    let name: String
    let loc: CLLocation
    let trip: Bool

    static func today(_ date: Date = Date()) -> WxPlace? {
        let d = Shared.d
        if let data = d.data(forKey: Shared.tripPlaces),
           let map = try? JSONDecoder().decode([String: TripPlace].self, from: data),
           let p = map[WxFmt.dayKey(date)] {
            return WxPlace(name: p.name, loc: CLLocation(latitude: p.lat, longitude: p.lng), trip: true)
        }
        guard d.object(forKey: Shared.homeLat) != nil else { return nil }
        return WxPlace(name: d.string(forKey: Shared.homeName) ?? "自宅のあたり",
                      loc: CLLocation(latitude: d.double(forKey: Shared.homeLat), longitude: d.double(forKey: Shared.homeLng)),
                      trip: false)
    }
}

/// 1時間ごとの見込み
struct WxHour: Codable, Hashable {
    let time: Date
    let symbol: String
    let temp: Int
    let rain: Int      // 降水確率 %
}

/// 画面に出す天気ひとまとまり(アプリとウィジェットと帯で同じもの)
struct WxSnap: Codable, Hashable {
    var place: String
    var fetched: Date
    var temp: Int
    var symbol: String
    var condition: String     // 「晴れ」など
    var high: Int
    var low: Int
    var hours: [WxHour]       // 今から36時間ほど
    var daylight: Bool

    static let rainLine = 50   // これ以上の降水確率を「雨」とみなす

    /// t の時点の見込み(その時間の1時間ごとの値。なければ今の値)
    func at(_ t: Date) -> (temp: Int, symbol: String) {
        if let h = hours.last(where: { $0.time <= t }), t.timeIntervalSince(h.time) < 3600 {
            return (h.temp, h.symbol)
        }
        return (temp, symbol)
    }

    /// 今日のうちで、t より後に初めて雨になる時刻
    func rainFrom(after t: Date = Date()) -> WxHour? {
        let end = WxFmt.cal.date(byAdding: .day, value: 1, to: WxFmt.cal.startOfDay(for: t))!
        let start = t.addingTimeInterval(-3600)
        return hours.first { $0.time > start && $0.time < end && $0.rain >= Self.rainLine }
    }

    /// 今日の残りでいちばん高い降水確率
    func rainMax(after t: Date = Date()) -> Int {
        let end = WxFmt.cal.date(byAdding: .day, value: 1, to: WxFmt.cal.startOfDay(for: t))!
        let start = t.addingTimeInterval(-3600)
        return hours.filter { $0.time > start && $0.time < end }.map(\.rain).max() ?? 0
    }

    /// 「15時から雨」/「雨は降らない見込み」/「いま雨」
    func rainText(after t: Date = Date()) -> String {
        guard let h = rainFrom(after: t) else { return "雨は降らない見込み" }
        if h.time <= t { return "いま雨" }
        return "\(WxFmt.hour(h.time))時から雨"
    }

    /// 帯の「かさ」の行
    func umbrellaText(after t: Date = Date()) -> String {
        guard let h = rainFrom(after: t) else { return "かさ: 要らない" }
        if h.time <= t { return "かさ: いま要る" }
        return "かさ: \(WxFmt.hour(h.time))時から要る"
    }

    /// 3時間ごと3つ(見本: 8:12 → 12時・15時・18時)
    func slots(after t: Date = Date()) -> [WxHour] {
        let c = WxFmt.cal
        let base = t.addingTimeInterval(3 * 3600)
        var h = c.component(.hour, from: base)
        var day = c.startOfDay(for: base)
        h = ((h + (c.component(.minute, from: base) > 0 ? 1 : 0) + 2) / 3) * 3
        if h >= 24 { h -= 24; day = c.date(byAdding: .day, value: 1, to: day)! }
        let first = c.date(byAdding: .hour, value: h, to: day)!
        return (0..<3).compactMap { i in
            let at = first.addingTimeInterval(Double(i) * 3 * 3600)
            return hours.first { abs($0.time.timeIntervalSince(at)) < 1800 }
        }
    }

    var stale: Bool { Date().timeIntervalSince(fetched) > 3 * 3600 }

    /// 天気によって変える帯の色の種類
    var mood: WxMood {
        if !daylight { return .night }
        let s = symbol
        if s.contains("snow") || s.contains("sleet") { return .snow }
        if s.contains("rain") || s.contains("drizzle") || s.contains("bolt") || s.contains("umbrella") { return .rain }
        if s.contains("cloud") || s.contains("fog") || s.contains("smoke") || s.contains("haze") { return .cloud }
        return .clear
    }

    /// 見本(シミュレーターの写真・プレビュー用)
    static func sample(now: Date = Date(), rain: Bool = true) -> WxSnap {
        let c = WxFmt.cal
        let top = c.date(bySetting: .minute, value: 0, of: now) ?? now
        let hours: [WxHour] = (0..<36).map { i in
            let t = top.addingTimeInterval(Double(i) * 3600)
            let hh = c.component(.hour, from: t)
            let wet = rain && hh >= 15 && hh <= 22
            return WxHour(time: t, symbol: wet ? "cloud.rain.fill" : (hh >= 6 && hh < 17 ? "sun.max.fill" : "moon.stars.fill"),
                          temp: max(5, 14 - abs(13 - hh)), rain: wet ? (hh == 15 ? 60 : 80) : 10)
        }
        return WxSnap(place: "見本", fetched: now, temp: 12, symbol: "sun.max.fill", condition: "晴れ",
                      high: 14, low: 5, hours: hours, daylight: true)
    }
}

enum WxMood: String, Codable { case clear, cloud, rain, snow, night }

enum WxFmt {
    static let cal: Calendar = {
        var c = Calendar(identifier: .gregorian)
        c.locale = Locale(identifier: "ja_JP")
        c.timeZone = .current
        return c
    }()
    static func dayKey(_ d: Date) -> String {
        let f = DateFormatter()
        f.calendar = Calendar(identifier: .gregorian)
        f.locale = Locale(identifier: "en_US_POSIX")
        f.timeZone = .current
        f.dateFormat = "yyyy-MM-dd"
        return f.string(from: d)
    }
    static func hour(_ d: Date) -> Int { cal.component(.hour, from: d) }
    static func hm(_ d: Date) -> String {
        let c = cal.dateComponents([.hour, .minute], from: d)
        return String(format: "%d:%02d", c.hour ?? 0, c.minute ?? 0)
    }
}

/// WeatherKit から取って、共有の置き場に残す
enum WxFetch {
    /// 取れなかった時は前の値(古すぎなければ)を返す
    static func load(force: Bool = false) async -> WxSnap? {
        let cached = cachedSnap()
        guard let place = WxPlace.today() else { return cached }
        if !force, let c = cached, !c.stale, c.place == place.name,
           Date().timeIntervalSince(c.fetched) < 45 * 60 { return c }
        do {
            let s = try await fetch(place)
            save(s)
            return s
        } catch {
            Shared.d.set("\(error)", forKey: "wx.lastError")
            if let c = cached, Date().timeIntervalSince(c.fetched) < 12 * 3600 { return c }
            return nil
        }
    }

    static func fetch(_ place: WxPlace) async throws -> WxSnap {
        let (cur, hourly, daily) = try await WeatherService.shared.weather(
            for: place.loc, including: .current, .hourly, .daily)
        let now = Date()
        let today = daily.forecast.first { WxFmt.cal.isDate($0.date, inSameDayAs: now) } ?? daily.forecast.first
        let hours = hourly.forecast
            .filter { $0.date > now.addingTimeInterval(-3600) && $0.date < now.addingTimeInterval(36 * 3600) }
            .map { WxHour(time: $0.date, symbol: $0.symbolName,
                          temp: Int(($0.temperature.converted(to: .celsius).value).rounded()),
                          rain: Int(($0.precipitationChance * 100).rounded())) }
        return WxSnap(
            place: place.name, fetched: now,
            temp: Int(cur.temperature.converted(to: .celsius).value.rounded()),
            symbol: cur.symbolName,
            condition: cur.condition.description,
            high: Int((today?.highTemperature.converted(to: .celsius).value ?? 0).rounded()),
            low: Int((today?.lowTemperature.converted(to: .celsius).value ?? 0).rounded()),
            hours: hours, daylight: cur.isDaylight)
    }

    static func cachedSnap() -> WxSnap? {
        guard let data = Shared.d.data(forKey: Shared.snap) else { return nil }
        return try? JSONDecoder().decode(WxSnap.self, from: data)
    }

    static func save(_ s: WxSnap) {
        if let data = try? JSONEncoder().encode(s) { Shared.d.set(data, forKey: Shared.snap) }
    }
}
