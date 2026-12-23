import Foundation
#if canImport(FoundationModels)
import FoundationModels
#endif

/// 入れる前の予定(確かめ画面で直せる)
struct Draft {
    var title: String = ""
    var start: Date = Date()
    var end: Date = Date().addingTimeInterval(3600)
    var allDay: Bool = false
    var location: String = ""
    var hadTime: Bool = false
    /// 時刻を AI が当てた(言った時刻ではない)。TimeGuess が「〇〇の後」を先にする
    var timeByAI: Bool = false
    /// 地図で見つけた所(正式な名前と住所は location に入れる)
    var pin: (lat: Double, lng: Double)? = nil
}

/// 「明日15時 歯医者 たまプラーザ」のような話し言葉を、時刻・名前・場所に分ける。
/// 日にちと時刻は決まりで読む(いつも同じ答えになるように)。
/// 名前と場所の分け方は、Apple Intelligence が使える時は端末の中の AI、使えない時は決まりで。
enum EventParser {

    /// 「個人」「自分」「僕だけ」などと言った時だけ個人のカレンダー。何も言わなければファミリー(2026-12-23 Taku)。
    /// 「個人面談」「自分で作る」は入れ先の言い方ではない。ページの MINE_RE(index.html)と同じ形
    static let minePattern = "(?:個人|プライベート)(?:的に|用に|だけ)?(?:の?カレンダー|の予定)?(?:で|に|の|は)|(?:自分|僕|ぼく|俺|おれ|私|わたし)(?:だけの?|の)(?:カレンダー|予定)(?:で|に|は)?|(?:自分|僕|ぼく|俺|おれ|私|わたし)だけ(?:で|に|の|は)?|(?:自分|僕|ぼく|俺|おれ|私|わたし)用(?:で|に)?|(?:^|[\\s　、。])(?:個人|自分|プライベート)(?:で|に|は)?(?=$|[\\s　、。\\d０-９])"
    static func wantsMine(_ t: String) -> Bool {
        if t.range(of: "(?:ファミリー|家族)の?(?:カレンダー)?に", options: .regularExpression) != nil { return false }
        return t.range(of: minePattern, options: .regularExpression) != nil
    }
    static func dropMine(_ t: String) -> String {
        t.replacingOccurrences(of: minePattern, with: " ", options: .regularExpression)
    }

    static var aiAvailable: Bool {
        #if canImport(FoundationModels)
        if case .available = SystemLanguageModel.default.availability { return true }
        #endif
        return false
    }

    static var aiStatusText: String {
        #if canImport(FoundationModels)
        switch SystemLanguageModel.default.availability {
        case .available: return "使えます(端末の中で読み取ります)"
        case .unavailable(.deviceNotEligible): return "この機種は対応していません(決まりで読み取ります)"
        case .unavailable(.appleIntelligenceNotEnabled): return "設定で Apple Intelligence がオフです(決まりで読み取ります)"
        case .unavailable(.modelNotReady): return "準備中です(決まりで読み取ります)"
        default: return "使えません(決まりで読み取ります)"
        }
        #else
        return "使えません(決まりで読み取ります)"
        #endif
    }

    /// AI が使えれば使う。usedAI は確かめ画面の小さな表示用
    static func parseSmart(_ text: String, now: Date = Date(), baseDay: Date? = nil) async -> (Draft, usedAI: Bool) {
        var d = parse(text, now: now, baseDay: baseDay)
        #if canImport(FoundationModels)
        if aiAvailable {
            do {
                let session = LanguageModelSession(instructions: """
                あなたは日本語で話された予定の文を、予定の名前と場所に分ける係です。
                日にちや時刻の言葉(明日・15時・午後など)は名前にも場所にも入れません。
                場所は地名・駅名・店の名前・施設の名前です。なければ空にします。
                名前は短く、話した言葉のままにします。
                """)
                let r = try await session.respond(to: dropMine(text), generating: AIParsed.self)
                let a = r.content
                let t = a.title.trimmingCharacters(in: .whitespacesAndNewlines)
                if !t.isEmpty { d.title = t }
                let loc = a.location.trimmingCharacters(in: .whitespacesAndNewlines)
                // 場所が名前と同じ・文にない言葉の時は入れない(AI の思いこみを防ぐ)
                d.location = (loc == d.title || !text.contains(loc)) ? "" : loc
                if !d.hadTime, (0..<24).contains(a.hour) {
                    d = withTime(d, hour: a.hour, minute: (0..<60).contains(a.minute) ? a.minute : 0, endHM: nil)
                    d.timeByAI = true
                }
                return (d, true)
            } catch {
                return (d, false)
            }
        }
        #endif
        return (d, false)
    }

    // MARK: - 決まりで読む

    static func parse(_ raw: String, now: Date = Date(), baseDay: Date? = nil) -> Draft {
        let cal = JP.cal
        // 全角の数字だけ半角に(カタカナは半角にしない)
        var s = String(raw.map { c -> Character in
            if let v = c.unicodeScalars.first?.value, (0xFF10...0xFF19).contains(v),
               let u = Unicode.Scalar(v - 0xFF10 + 0x30) { return Character(u) }
            return c
        })
        // 入れ先の言い方は名前に残さない(入れ先は AddEventView が元の文で決める)
        for p in ["トラベラーに予定を入れて", "トラベラーで予定を入れて", "トラベラーに予定を追加", "予定を入れて", "予定を追加",
                  "ファミリーカレンダーに", "ファミリー カレンダーに", "家族のカレンダーに", "ファミリーに", "ファミリーで"] {
            s = s.replacingOccurrences(of: p, with: " ")
        }
        s = dropMine(s)
        s = s
            .replacingOccurrences(of: "：", with: ":")
            .replacingOccurrences(of: "　", with: " ")
            .replacingOccurrences(of: "、", with: " ")
            .replacingOccurrences(of: "。", with: " ")
        var d = Draft()
        let today = cal.startOfDay(for: now)
        var day = today

        // ---- 日にち ----
        func take(_ pattern: String) -> [String]? {
            guard let re = try? NSRegularExpression(pattern: pattern),
                  let m = re.firstMatch(in: s, range: NSRange(s.startIndex..., in: s)) else { return nil }
            let groups = (0..<m.numberOfRanges).map { i -> String in
                guard let r = Range(m.range(at: i), in: s) else { return "" }
                return String(s[r])
            }
            if let r = Range(m.range, in: s) { s.replaceSubrange(r, with: " ") }
            return groups
        }
        let weekdays = ["日", "月", "火", "水", "木", "金", "土"]

        if take("(明後日|あさって)") != nil {
            day = cal.date(byAdding: .day, value: 2, to: today)!
        } else if take("(明日|あした|あす)") != nil {
            day = cal.date(byAdding: .day, value: 1, to: today)!
        } else if take("(今日|きょう|本日)") != nil {
            day = today
        } else if let g = take("(\\d{1,2})\\s*(?:月|/)\\s*(\\d{1,2})\\s*日?") , let mo = Int(g[1]), let da = Int(g[2]) {
            var c = cal.dateComponents([.year], from: today); c.month = mo; c.day = da
            if let dt = cal.date(from: c) {
                day = dt < today ? cal.date(byAdding: .year, value: 1, to: dt)! : dt
            }
        } else if let g = take("(来週|今週)?\\s*の?\\s*([日月火水木金土])曜日?") , let wi = weekdays.firstIndex(of: g[2]) {
            let todayW = cal.component(.weekday, from: today) - 1   // 0=日
            var add = (wi - todayW + 7) % 7
            if g[1] == "来週" {
                // 来週 = 次の月曜から始まる週
                let toNextMon = ((1 - todayW + 7) % 7 == 0) ? 7 : (1 - todayW + 7) % 7
                add = toNextMon + (wi + 6) % 7
            }
            day = cal.date(byAdding: .day, value: add, to: today)!
        } else if let g = take("(\\d{1,2})日"), let da = Int(g[1]), (1...31).contains(da) {
            var c = cal.dateComponents([.year, .month], from: today); c.day = da
            if let dt = cal.date(from: c) {
                day = dt < today ? cal.date(byAdding: .month, value: 1, to: dt)! : dt
            }
        } else if let baseDay {
            // 言葉に日にちがない時は、月の画面で選んでいた日(2026-12-11)
            day = cal.startOfDay(for: baseDay)
        }

        // ---- 時刻(「15時から17時」「午後3時半」「15:30〜」) ----
        d.start = day
        d.allDay = true
        let timeRe = "(午前|午後|朝|昼|夕方|夜)?\\s*(\\d{1,2})\\s*(?:時(?!間)|:)\\s*(半|\\d{1,2})?\\s*分?"
        if let g = take(timeRe + "\\s*(?:から|〜|~|-|ー)\\s*" + timeRe) {
            let (h1, m1) = hm(g[1], g[2], g[3])
            let (h2, m2) = hm(g[4].isEmpty ? g[1] : g[4], g[5], g[6])
            d = withTime(Draft(title: "", start: day), hour: h1, minute: m1, endHM: (h2, m2))
        } else if let g = take(timeRe + "\\s*(?:から|〜|~)?") {
            let (h, m) = hm(g[1], g[2], g[3])
            d = withTime(Draft(title: "", start: day), hour: h, minute: m, endHM: nil)
        } else {
            d.start = day
            d.end = cal.date(byAdding: .day, value: 1, to: day)!
        }
        if let g = take("(\\d{1,2})\\s*時間"), let hrs = Int(g[1]), !d.allDay {
            d.end = d.start.addingTimeInterval(TimeInterval(hrs * 3600))
        }

        // ---- 名前と場所 ----
        let particles: Set<String> = ["の", "に", "で", "は", "を", "から", "まで", "へ"]
        var words = s.split(separator: " ").map { trimParticles(String($0)) }
            .filter { !$0.isEmpty && !particles.contains($0) }
        // 「たまプラーザで歯医者」(家族で・みんなで などは場所にしない)
        if let i = words.firstIndex(where: { w in
            guard let r = w.range(of: "で"), r.lowerBound != w.startIndex, r.upperBound != w.endIndex else { return false }
            let head = String(w[..<r.lowerBound])   // 「【試し】家族で」のように前に何か付いても場所にしない
            return !["個人", "自分", "家族", "みんな", "二人", "ふたり", "一人", "ひとり", "車", "電車"].contains { head.hasSuffix($0) }
        }) {
            let w = words[i], r = w.range(of: "で")!
            d.location = String(w[..<r.lowerBound])
            d.title = trimParticles(String(w[r.upperBound...]))
            words.remove(at: i)
            if d.title.isEmpty, let f = words.first { d.title = f; words.removeFirst() }
            if !words.isEmpty { d.title += " " + words.joined(separator: " ") }
        } else if words.count >= 2 {
            d.title = words.dropLast().joined(separator: " ")   // 場所は最後の言葉(「フィット 点検 あざみ野」。2026-12-11)
            d.location = words[words.count - 1]
        } else if let w = words.first {
            d.title = w
        }
        // 「歯医者 場所は たまプラーザ」
        d.location = d.location.replacingOccurrences(of: "場所は", with: "").trimmingCharacters(in: .whitespaces)
        if d.title.isEmpty { d.title = "予定" }
        return d
    }

    private static func hm(_ part: String, _ h: String, _ m: String) -> (Int, Int) {
        var hour = Int(h) ?? 0
        let minute = m == "半" ? 30 : (Int(m) ?? 0)
        if ["午後", "夕方", "夜"].contains(part), hour < 12 { hour += 12 }
        if part == "昼", hour < 6 { hour += 12 }
        return (min(hour, 23), min(minute, 59))
    }

    static func withTime(_ base: Draft, hour: Int, minute: Int, endHM: (Int, Int)?) -> Draft {
        var d = base
        let day = JP.cal.startOfDay(for: base.start)
        d.start = JP.cal.date(bySettingHour: hour, minute: minute, second: 0, of: day) ?? day
        if let (h2, m2) = endHM, let e = JP.cal.date(bySettingHour: h2, minute: m2, second: 0, of: day), e > d.start {
            d.end = e
        } else {
            d.end = d.start.addingTimeInterval(3600)
        }
        d.allDay = false
        d.hadTime = true
        return d
    }

    private static func trimParticles(_ w: String) -> String {
        var w = w.trimmingCharacters(in: .whitespacesAndNewlines)
        for p in ["予定を入れて", "予定入れて", "を入れて", "入れて", "の予定", "予定"] where w.hasSuffix(p) && w.count > p.count {
            w = String(w.dropLast(p.count))
        }
        for p in ["に", "で", "は", "の", "を", "から"] where w.hasSuffix(p) && w.count > p.count + 1 {
            w = String(w.dropLast(p.count))
        }
        return w == "予定を入れて" || w == "入れて" ? "" : w
    }
}

#if canImport(FoundationModels)
@Generable
struct AIParsed {
    @Guide(description: "予定の名前。例: 歯医者")
    var title: String
    @Guide(description: "場所。地名・駅名・店の名前。なければ空文字")
    var location: String
    @Guide(description: "始まる時刻の時(0〜23)。文に時刻がなければ -1")
    var hour: Int
    @Guide(description: "始まる時刻の分(0〜59)。なければ 0")
    var minute: Int
}
#endif
