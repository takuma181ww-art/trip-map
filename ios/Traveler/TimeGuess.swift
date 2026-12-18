import Foundation

/// その日の予定(時刻を当てる材料。EKEvent から作る。試しでは手で作る)
struct DayItem {
    var title: String
    var location: String = ""
    var start: Date
    var end: Date
    var allDay: Bool = false
    var calendarID: String = ""
}

/// 「予定を入れる」で、時刻の数字がない時に終日にしない(2026-12-18 Taku)。
/// - 「ランチの後」「おきな堂の前」→ その日の予定から当てはまるものを探し、その終わり(前なら始まりの1時間前)から1時間。
///   カレンダーも、基準にした予定と同じものを選ぶ。
/// - 手がかりの言葉(朝食・ランチ・カフェ・午後・夕方・夕食…)→ 下の表の時刻から1時間(重なれば空いている所へずらす)。
/// - 何もなければ、その日の空いている枠に1時間。
/// - 言葉に「終日」「一日中」がある時だけ終日のまま。
/// 表は README.md の「予定を入れる: 時刻の数字がない時」と同じ。変える時は両方を直す。
enum TimeGuess {

    struct Result {
        var draft: Draft
        /// 基準にした予定のカレンダー(あれば初めからそれを選ぶ)
        var calendarID: String?
        /// 確かめ画面に出すわけ(nil = 言った時刻のまま)
        var why: String?
    }

    /// 言葉の時間帯の表: 言葉 → 始まる時刻(時, 分)。上から順に見る(「夕食後」を「夕食」より先に)
    static let table: [([String], Int, Int, String)] = [
        (["夕食後", "夕飯後", "晩ごはん後", "晩御飯後", "ディナー後", "夜ごはん後"], 20, 0, "夕食の後"),
        (["朝食", "朝ごはん", "朝ご飯", "朝飯", "モーニング", "ブレックファスト"], 8, 0, "朝食"),
        (["ランチ", "昼食", "昼ごはん", "昼ご飯", "お昼", "昼飯"], 12, 0, "ランチ"),
        (["夕食", "夕飯", "晩ごはん", "晩御飯", "晩ご飯", "ディナー", "夜ごはん", "夜ご飯"], 18, 0, "夕食"),
        (["居酒屋", "飲み会", "飲みに", "宴会", "焼き鳥", "焼鳥"], 19, 0, "夜の飲み"),
        (["夕方"], 17, 0, "夕方"),
        (["午後", "昼過ぎ", "昼すぎ"], 13, 0, "午後"),
        (["午前"], 10, 0, "午前"),
        (["朝"], 8, 0, "朝"),
        (["昼"], 12, 0, "昼"),
        (["夜"], 19, 0, "夜"),
        // 時間帯の言葉(「夕方 カフェ」の夕方)を先に見る。カフェは最後
        (["カフェ", "お茶", "喫茶", "珈琲", "コーヒー", "スイーツ", "おやつ"], 14, 0, "カフェ"),
    ]

    /// 「〇〇の後/前」の〇〇が食事の言葉の時に、その日の予定から探す手がかり
    /// (言葉, 予定の名前・場所に入っていれば当たりの言葉, 時間帯(時), なかった時の後・前の時刻)
    static let meals: [(words: [String], hits: [String], from: Int, to: Int, after: Int, before: Int, name: String)] = [
        (["朝食", "朝ごはん", "朝ご飯", "朝飯", "モーニング", "朝"],
         ["朝食", "朝ごはん", "朝ご飯", "モーニング", "ブレックファスト", "breakfast"], 6, 10, 9, 7, "朝食"),
        (["ランチ", "昼食", "昼ごはん", "昼ご飯", "お昼", "昼飯", "昼"],
         ["ランチ", "昼", "レストラン", "食堂", "洋食", "和食", "定食", "そば", "蕎麦", "うどん", "ラーメン", "カレー",
          "寿司", "鮨", "食事", "ごはん", "ご飯", "lunch", "Lunch"], 11, 14, 13, 11, "ランチ"),
        (["夕食", "夕飯", "晩ごはん", "晩御飯", "晩ご飯", "ディナー", "夜ごはん", "夜ご飯", "夕ごはん"],
         ["夕食", "夕飯", "晩ごはん", "ディナー", "居酒屋", "レストラン", "dinner", "Dinner"], 17, 21, 20, 17, "夕食"),
        (["カフェ", "お茶", "喫茶"],
         ["カフェ", "喫茶", "珈琲", "コーヒー", "Cafe", "cafe", "CAFE"], 13, 17, 15, 13, "カフェ"),
    ]

    static func place(_ d0: Draft, text: String, dayItems: [DayItem]) -> Result {
        var d = d0
        let cal = JP.cal
        let day = cal.startOfDay(for: d.start)
        let timed = dayItems.filter { !$0.allDay }.sorted { $0.start < $1.start }

        // 言った時刻(「15時」など)はそのまま
        if d.hadTime && !d.timeByAI && !d.allDay { return Result(draft: d, calendarID: nil, why: nil) }
        // 「終日」「一日中」と言った時だけ終日
        if ["終日", "一日中", "1日中", "まる一日"].contains(where: { text.contains($0) }) {
            if ["終日", "一日中", "1日中", "まる一日"].contains(d.title), !d.location.isEmpty {
                d.title = d.location
                d.location = ""
            }
            return Result(draft: d, calendarID: nil, why: nil)
        }

        func at(_ h: Int, _ m: Int) -> Date { cal.date(bySettingHour: h, minute: m, second: 0, of: day) ?? day }
        func set(_ s: Date) {
            d.start = s
            d.end = s.addingTimeInterval(3600)
            d.allDay = false
        }

        // ---- 「〇〇の後」「〇〇の前」 ----
        if let a = anchor(in: text) {
            let title0 = d.title
            d.title = strip(anchorPhrase: a.phrase, from: d.title)
            if d.title.isEmpty || d.title == "予定" {
                d.title = d.location.isEmpty ? (title0.isEmpty ? "予定" : title0) : d.location
            }
            if let ev = find(a.word, in: timed) {
                set(a.after ? ev.end : ev.start.addingTimeInterval(-3600))
                let hm = JP.time.string(from: a.after ? ev.end : ev.start)
                return Result(draft: d, calendarID: ev.calendarID.isEmpty ? nil : ev.calendarID,
                              why: "「\(ev.title)」の\(a.after ? "終わり" : "始まり") \(hm) に合わせて")
            }
            if let m = meals.first(where: { $0.words.contains(a.word) }) {
                set(free(from: at(a.after ? m.after : m.before, 0), timed: timed, day: day))
                return Result(draft: d, calendarID: nil,
                              why: "\(m.name)の予定がないので、\(m.name)の\(a.after ? "後" : "前")のころに")
            }
        }

        // AI が時刻を読んだ時はそれ
        if d.hadTime && !d.allDay { return Result(draft: d, calendarID: nil, why: nil) }

        // ---- 言葉の時間帯 ----
        let words = text + " " + d.title + " " + d.location
        if let row = table.first(where: { r in r.0.contains { words.contains($0) } }) {
            set(free(from: at(row.1, row.2), timed: timed, day: day))
            d.title = cleanTimeWords(d.title)
            // 名前が時間帯の言葉だけ(「夕方 買い物」の「夕方」)なら、残りの言葉を名前に
            if timeOnly.contains(d.title), !d.location.isEmpty {
                d.title = d.location
                d.location = ""
            }
            return Result(draft: d, calendarID: nil, why: "「\(row.3)」の言葉から")
        }

        // ---- 手がかりなし: 空いている枠 ----
        set(free(from: at(10, 0), timed: timed, day: day))
        return Result(draft: d, calendarID: nil, why: "手がかりがないので、空いている時間に")
    }

    // MARK: - 部品

    struct Anchor { var word: String; var after: Bool; var phrase: String }

    /// 「明日のランチの予定の後に」→ word「ランチ」after true。「ランチ後」も。「午後」「駅前」「名前」は拾わない
    static func anchor(in text: String) -> Anchor? {
        let pattern = "([^\\s、。,]{1,24}?)(の予定)?(の)?(後|あと|前|まえ)(に|で|から|は)?"
        guard let re = try? NSRegularExpression(pattern: pattern) else { return nil }
        let ns = text as NSString
        for m in re.matches(in: text, range: NSRange(location: 0, length: ns.length)) {
            var head = ns.substring(with: m.range(at: 1))
            let hasNo = m.range(at: 3).location != NSNotFound || m.range(at: 2).location != NSNotFound
            let after = ["後", "あと"].contains(ns.substring(with: m.range(at: 4)))
            // 前の言葉の区切り(「明日のランチ」→「ランチ」)
            for p in ["明後日", "あさって", "明日", "あした", "今日", "きょう"] where head.hasPrefix(p) {
                head = String(head.dropFirst(p.count))
            }
            if let r = head.range(of: "の", options: .backwards) { head = String(head[r.upperBound...]) }
            head = head.trimmingCharacters(in: .whitespaces)
            if head.hasSuffix("予定") && head.count > 2 { head = String(head.dropLast(2)) }
            if head.isEmpty { continue }
            let meal = meals.contains { $0.words.contains(head) }
            // 「の後」か、食事の言葉のすぐ後(「ランチ後」)だけ。「午後」「駅前」は拾わない
            if !(hasNo || meal) { continue }
            if head.hasSuffix("午") || ["名", "事", "駅", "直", "以", "手"].contains(where: { head.hasSuffix($0) && !hasNo }) { continue }
            return Anchor(word: head, after: after, phrase: ns.substring(with: m.range))
        }
        return nil
    }

    /// 名前から「〇〇の後に」を取る(「ランチ後カフェハングアウト」→「カフェハングアウト」)
    static func strip(anchorPhrase p: String, from title: String) -> String {
        var t = title
        let tail = anchorTail(p)
        let cands = [p, tail, dropParticle(p), dropParticle(tail)]
        for cand in cands where !cand.isEmpty {
            if let r = t.range(of: cand) { t.removeSubrange(r); break }
        }
        // 前後に残った「の」「に」などを取る(「のカフェ」→「カフェ」)
        t = t.trimmingCharacters(in: .whitespaces)
        while let f = t.first, "のにでをは".contains(f) { t.removeFirst() }
        while let l = t.last, "のにでをは".contains(l) { t.removeLast() }
        return t.trimmingCharacters(in: .whitespaces)
    }

    private static func dropParticle(_ s: String) -> String {
        for p in ["に", "で", "から", "は"] where s.hasSuffix(p) && s.count > p.count { return String(s.dropLast(p.count)) }
        return s
    }

    /// 「明日のランチの予定の後に」→「ランチの予定の後に」(名前の側には日にちの言葉が残っていないため)
    private static func anchorTail(_ p: String) -> String {
        var s = p
        for w in ["明後日", "あさって", "明日", "あした", "今日", "きょう"] where s.hasPrefix(w) { s = String(s.dropFirst(w.count)) }
        if s.hasPrefix("の") { s = String(s.dropFirst()) }
        // 「ランチの後に」→ 名前では「ランチ後」と縮むこともある
        return s
    }

    /// 「〇〇」に当たるその日の予定
    static func find(_ word: String, in items: [DayItem]) -> DayItem? {
        if let m = meals.first(where: { $0.words.contains(word) }) {
            let hit = items.filter { e in m.hits.contains { e.title.contains($0) || e.location.contains($0) } }
            if let e = hit.first(where: { hour($0.start) >= m.from - 1 && hour($0.start) < m.to + 1 }) ?? hit.first { return e }
            // 名前に手がかりがなくても、ランチの時間帯の店の予定(場所のある予定)。朝・夜はバスやホテルを拾うのでしない
            guard m.name == "ランチ" else { return nil }
            let mid = Double(m.from + m.to) / 2
            return items.filter { hour($0.start) >= m.from && hour($0.start) < m.to && !$0.location.isEmpty }
                .min { abs(Double(hour($0.start)) - mid) < abs(Double(hour($1.start)) - mid) }
        }
        let w = norm(word)
        guard w.count >= 2 else { return nil }
        return items.first { e in
            let t = norm(e.title), l = norm(e.location)
            return t.contains(w) || l.contains(w) || (!t.isEmpty && t.count >= 2 && w.contains(t))
        }
    }

    /// 始まりから1時間が、その日のほかの予定と重ならない所(30分ずつ後ろへ。22時まで。なければ最初の時刻)
    static func free(from s: Date, timed: [DayItem], day: Date) -> Date {
        let limit = JP.cal.date(bySettingHour: 22, minute: 0, second: 0, of: day) ?? s
        var t = s
        while t <= limit {
            let e = t.addingTimeInterval(3600)
            if !timed.contains(where: { $0.start < e && $0.end > t }) { return t }
            t = t.addingTimeInterval(1800)
        }
        return s
    }

    /// 名前に残った時間帯だけの言葉を取る(「夕方 買い物」→「買い物」)
    static let timeOnly: Set<String> = ["朝", "昼", "夜", "夕方", "午後", "午前", "昼過ぎ", "昼すぎ"]

    static func cleanTimeWords(_ title: String) -> String {
        let parts = title.split(separator: " ").map(String.init).filter { !timeOnly.contains($0) }
        let t = parts.joined(separator: " ")
        return t.isEmpty ? title : t
    }

    private static func hour(_ d: Date) -> Int { JP.cal.component(.hour, from: d) }

    private static func norm(_ s: String) -> String {
        String(s.unicodeScalars.filter { u in
            !(u.properties.isEmojiPresentation || u.properties.isEmoji && u.value > 0x2000)
                && !"()()「」[]【】 　・".unicodeScalars.contains(u)
        }.map(Character.init))
    }
}
