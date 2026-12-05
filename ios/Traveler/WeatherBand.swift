import Foundation
import ActivityKit
import CoreLocation
import WidgetKit
import AppIntents

/// 天気の帯(ライブアクティビティ)を出す・消す・書きかえる。アプリの中だけで動く
@MainActor
enum BandController {
    static var current: Activity<BandAttributes>? { Activity<BandAttributes>.activities.first }
    static var showing: Bool { current != nil }
    static var enabled: Bool { ActivityAuthorizationInfo().areActivitiesEnabled }

    /// 帯を出す(出ていれば書きかえる)。出せなかった時は理由を返す
    @discardableResult
    static func start() async -> String? {
        await WxPlaces.prepare()
        guard let s = await WxFetch.load(force: true) else { return "天気が取れませんでした(場所か通信を確かめてください)" }
        guard enabled else { return "この端末では帯(ライブアクティビティ)が使えないか、設定で切られています" }
        let now = Date()
        let state = BandAttributes.ContentState(snap: s, at: now)
        // 8時間で終わる決まり。夕方に消える
        let until = now.addingTimeInterval(8 * 3600)
        let content = ActivityContent(state: state, staleDate: now.addingTimeInterval(3 * 3600))
        if let a = current {
            await a.update(content)
        } else {
            do {
                _ = try Activity.request(attributes: BandAttributes(place: s.place), content: content, pushType: nil)
            } catch {
                return "帯を出せませんでした: \(error.localizedDescription)"
            }
        }
        Shared.d.set(until.timeIntervalSince1970, forKey: Shared.bandUntil)
        WidgetCenter.shared.reloadAllTimelines()
        return nil
    }

    static func stop() async {
        for a in Activity<BandAttributes>.activities {
            await a.end(nil, dismissalPolicy: .immediate)
        }
        Shared.d.set(0, forKey: Shared.bandUntil)
        WidgetCenter.shared.reloadAllTimelines()
    }

    /// 出ている帯の天気を取り直す(アプリを開いた時・裏の読み直し)
    static func refresh() async {
        // 帯(ライブアクティビティ)を許可していない端末では、出ていない扱いにする(ウィジェットを入れかえない)
        guard let a = current, enabled else {
            if Shared.bandShowing { Shared.d.set(0, forKey: Shared.bandUntil); WidgetCenter.shared.reloadAllTimelines() }
            return
        }
        guard let s = await WxFetch.load() else { return }
        let now = Date()
        await a.update(ActivityContent(state: .init(snap: s, at: now), staleDate: now.addingTimeInterval(3 * 3600)))
    }

    /// 毎朝自動: 朝の時刻を過ぎて、まだ今日出していなければ出す(夕方 17 時まで)
    static func autoStartIfMorning() async {
        let d = Shared.d
        Shared.registerDefaults()
        guard d.bool(forKey: Shared.bandAuto) else { return }
        let now = Date()
        let today = WxFmt.dayKey(now)
        guard d.string(forKey: Shared.bandDay) != today else { return }
        let minutes = Prefs.d.integer(forKey: Prefs.morningMinutes)
        let from = WxFmt.cal.startOfDay(for: now).addingTimeInterval(TimeInterval(minutes * 60))
        let h = WxFmt.hour(now)
        guard now >= from, h < 17 else { return }
        if await start() == nil { d.set(today, forKey: Shared.bandDay) }
    }
}

/// 天気の場所をそろえる(アプリの中だけ)
@MainActor
enum WxPlaces {
    /// 旅行の行き先を公開ページから写し、自宅のあたりがまだなら1回だけ位置を取る
    static func prepare() async {
        await loadTrips()
        if Shared.d.object(forKey: Shared.homeLat) == nil { _ = await setHomeHere() }
    }

    /// 今いる所を「ふだんの場所」にする(1回だけ取って、約1km に丸める)
    @discardableResult
    static func setHomeHere() async -> String? {
        guard let loc = await OneShotLocation.get() else { return nil }
        let lat = (loc.coordinate.latitude * 100).rounded() / 100
        let lng = (loc.coordinate.longitude * 100).rounded() / 100
        var name = "自宅のあたり"
        if let r = try? await CLGeocoder().reverseGeocodeLocation(CLLocation(latitude: lat, longitude: lng),
                                                                   preferredLocale: Locale(identifier: "ja_JP")).first {
            name = r.locality ?? r.subAdministrativeArea ?? r.administrativeArea ?? name
        }
        let d = Shared.d
        d.set(lat, forKey: Shared.homeLat)
        d.set(lng, forKey: Shared.homeLng)
        d.set(name, forKey: Shared.homeName)
        d.removeObject(forKey: Shared.snap)
        WidgetCenter.shared.reloadAllTimelines()
        return name
    }

    /// 公開ページの旅行(trips.json と各日の予定の位置)から、日付ごとの行き先をつくる
    static func loadTrips() async {
        let base = URL(string: WebHost.base)!
        guard let (data, _) = try? await URLSession.shared.data(from: base.appendingPathComponent("data/trips.json")),
              let j = try? JSONDecoder().decode(TripsFile.self, from: data) else { return }
        var map: [String: TripPlace] = [:]
        let today = WxFmt.dayKey(Date())
        for t in j.trips where t.end >= today {
            for n in 1...30 {
                let u = base.appendingPathComponent("data/trips/\(t.id)/day\(n).json")
                guard let (dd, resp) = try? await URLSession.shared.data(from: u),
                      (resp as? HTTPURLResponse)?.statusCode == 200,
                      let day = try? JSONDecoder().decode(TripDay.self, from: dd) else { break }
                let pts = day.items.filter { $0.lat != nil && $0.lng != nil }
                // その日の昼すぎにいる所(なければ最後の場所)
                let p = pts.first { ($0.time ?? "") >= "12:00" } ?? pts.last
                if let p, let lat = p.lat, let lng = p.lng {
                    let name = p.name
                    map[day.date] = TripPlace(name: name, lat: lat, lng: lng)
                }
            }
        }
        if let data = try? JSONEncoder().encode(map) { Shared.d.set(data, forKey: Shared.tripPlaces) }
    }

    private struct TripsFile: Decodable {
        struct T: Decodable { let id: String; let start: String; let end: String }
        let trips: [T]
    }
    private struct TripDay: Decodable {
        struct Item: Decodable { let name: String; let time: String?; let lat: Double?; let lng: Double? }
        let title: String?
        let date: String
        let items: [Item]
    }
}

/// 位置を1回だけ取る(取り続けない)
@MainActor
final class OneShotLocation: NSObject, CLLocationManagerDelegate {
    private let m = CLLocationManager()
    private var cont: CheckedContinuation<CLLocation?, Never>?
    private static var keep: OneShotLocation?

    static func get() async -> CLLocation? {
        let o = OneShotLocation()
        keep = o
        defer { keep = nil }
        return await o.run()
    }

    private func run() async -> CLLocation? {
        m.delegate = self
        m.desiredAccuracy = kCLLocationAccuracyKilometer
        return await withCheckedContinuation { c in
            cont = c
            switch m.authorizationStatus {
            case .notDetermined: m.requestWhenInUseAuthorization()
            case .authorizedWhenInUse, .authorizedAlways: m.requestLocation()
            default: finish(nil)
            }
        }
    }

    private func finish(_ l: CLLocation?) {
        cont?.resume(returning: l)
        cont = nil
    }

    nonisolated func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) {
        Task { @MainActor in
            switch manager.authorizationStatus {
            case .authorizedWhenInUse, .authorizedAlways: manager.requestLocation()
            case .notDetermined: break
            default: self.finish(nil)
            }
        }
    }
    nonisolated func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
        let l = locations.last
        Task { @MainActor in self.finish(l) }
    }
    nonisolated func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {
        Task { @MainActor in self.finish(nil) }
    }
}

// ---- Siri・ショートカット ----

/// 「トラベラーで天気の帯を出して」(アプリを開かずに出す)
struct StartBandIntent: LiveActivityIntent {
    static var title: LocalizedStringResource = "天気の帯を出す"
    static var description = IntentDescription("ロック画面の下に、今日の天気を大きな字で出します")

    @MainActor
    func perform() async throws -> some IntentResult & ProvidesDialog {
        if let err = await BandController.start() { return .result(dialog: IntentDialog(stringLiteral: err)) }
        return .result(dialog: "天気の帯を出しました")
    }
}

/// 「トラベラーで天気の帯を消して」
struct StopBandIntent: LiveActivityIntent {
    static var title: LocalizedStringResource = "天気の帯を消す"
    static var description = IntentDescription("ロック画面の天気の帯を消します")

    @MainActor
    func perform() async throws -> some IntentResult & ProvidesDialog {
        await BandController.stop()
        return .result(dialog: "天気の帯を消しました")
    }
}
