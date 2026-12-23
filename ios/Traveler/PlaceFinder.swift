import SwiftUI
import WebKit

/// 言った場所を、Google マップで探すのと同じ所まで探す(2026-12-23 Taku「エア東京と言ったら、住所が出るところまで」)。
/// Google の場所検索の鍵はページの住所からしか使えないので、ページの travFindPlace を呼ぶ(言いかえ・控え・1日の回数の歯止めもページと同じもの)
struct FoundPlace: Equatable {
    var name: String, addr: String, kind: String, lat: Double, lng: Double, km: Double?
    /// 予定の「場所」に入れる文(ページが名前と住所に分けて読む形)
    var location: String { addr.isEmpty ? name : "\(name) \(addr)" }
}

struct PlaceAnswer {
    enum State { case one, many, none }
    var state: State
    var list: [FoundPlace]
    /// 場所の名前ではない(会議・ランチなど)ので探さなかった
    var skipped = false
}

@MainActor
enum PlaceFinder {
    static func mapURL(_ q: String) -> URL {
        var c = URLComponents(string: "https://www.google.com/maps/search/")!
        c.queryItems = [URLQueryItem(name: "api", value: "1"), URLQueryItem(name: "query", value: q)]
        return c.url!
    }

    /// nil = 探せなかった(圏外・ページがまだ古い)。fromTitle = 場所と言っていないので予定の名前で探す
    static func find(_ q: String, day: Date, fromTitle: Bool) async -> PlaceAnswer? {
        let f = DateFormatter()
        f.calendar = Calendar(identifier: .gregorian); f.locale = Locale(identifier: "en_US_POSIX"); f.timeZone = JP.cal.timeZone
        f.dateFormat = "yyyy-MM-dd"; let d = f.string(from: day)
        f.dateFormat = "HH:mm"; let t = f.string(from: day)
        let web = WebHost.shared.web
        for _ in 0..<16 {   // Siri から開いた時は、ページがまだ読みこみ中のことがある(8秒まで待つ)
            if Task.isCancelled { return nil }
            if (try? await web.evaluateJavaScript("typeof window.travFindPlace")) as? String == "function" { break }
            try? await Task.sleep(for: .milliseconds(500))
        }
        let js = "if (!window.travFindPlace) return null; return JSON.stringify(await window.travFindPlace(q, { date: d, time: t, title: fromTitle }));"
        guard let s = (try? await web.callAsyncJavaScript(js, arguments: ["q": q, "d": d, "t": t, "fromTitle": fromTitle], in: nil, contentWorld: .page)) as? String,
              let o = (try? JSONSerialization.jsonObject(with: Data(s.utf8))) as? [String: Any], o["error"] == nil else { return nil }
        let list = ((o["list"] as? [[String: Any]]) ?? []).compactMap { x -> FoundPlace? in
            guard let n = x["name"] as? String, let la = x["lat"] as? Double, let ln = x["lng"] as? Double else { return nil }
            return FoundPlace(name: n, addr: (x["addr"] as? String) ?? "", kind: (x["kind"] as? String) ?? "", lat: la, lng: ln, km: x["km"] as? Double)
        }
        let st: PlaceAnswer.State = list.isEmpty ? .none : (o["state"] as? String) == "one" ? .one : .many
        return PlaceAnswer(state: st, list: list, skipped: (o["skip"] as? Bool) ?? false)
    }
}
