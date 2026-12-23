import Foundation

// 「予定を入れる」の時刻の当て方(TimeGuess)の試し。Mac の上で決まりの読み取り(EventParser.parse)と合わせて動かす。
// 動かし方: zsh _しくみ/時刻の当て方の試し/試す.sh   (全部 OK なら最後に「全部 OK」)

enum JP {
    static let cal: Calendar = {
        var c = Calendar(identifier: .gregorian)
        c.locale = Locale(identifier: "ja_JP")
        c.timeZone = TimeZone(identifier: "Asia/Tokyo")!
        return c
    }()
    static let time: DateFormatter = {
        let f = DateFormatter()
        f.calendar = cal; f.timeZone = cal.timeZone
        f.locale = Locale(identifier: "ja_JP"); f.dateFormat = "H:mm"
        return f
    }()
}

let cal = JP.cal
let now = cal.date(from: DateComponents(year: 2026, month: 12, day: 18, hour: 20))!
let d19 = cal.date(from: DateComponents(year: 2026, month: 12, day: 19))!
func t(_ h: Int, _ m: Int = 0) -> Date { cal.date(bySettingHour: h, minute: m, second: 0, of: d19)! }

// 12/19 松本の日(ファミリーカレンダー)をまねた予定
let fam = "FAMILY"
let day19: [DayItem] = [
    DayItem(title: "アルピコ", location: "長野県松本市深志1-3", start: t(8), end: t(10, 30), calendarID: fam),
    DayItem(title: "おきな堂(ランチ)", location: "長野県松本市中央2-4-10", start: t(11), end: t(12), calendarID: fam),
    DayItem(title: "ツルヤ", location: "ツルヤ 松本店", start: t(14), end: t(15), calendarID: fam),
    DayItem(title: "美術館", location: "松本市美術館", start: t(15, 30), end: t(17), calendarID: fam),
    DayItem(title: "ホテル", location: "", start: d19, end: cal.date(byAdding: .day, value: 1, to: d19)!, allDay: true, calendarID: fam),
]

struct Case {
    var text: String
    var items: [DayItem] = day19
    var start: (Int, Int)?          // nil = 終日のまま
    var cal: String? = nil
    var titleHasNot: String? = nil
    var titleIs: String? = nil
    var whyNil: Bool? = nil
}

let cases: [Case] = [
    // タクが言った形: ランチの予定の後 → おきな堂(ランチ)の終わり 12:00 から1時間・ファミリー
    Case(text: "明日のランチの予定の後にカフェハングアウトカフェ", start: (12, 0), cal: fam, titleIs: "カフェハングアウトカフェ"),
    Case(text: "明日 ランチ後 カフェハングアウト", start: (12, 0), cal: fam, titleHasNot: "ランチ"),
    Case(text: "明日のランチの後にお土産", start: (12, 0), cal: fam, titleIs: "お土産"),
    // 名前で当てる「〇〇の前」
    Case(text: "明日 美術館の前に 駐車場", start: (14, 30), cal: fam, titleIs: "駐車場"),
    Case(text: "明日 おきな堂の後に 散歩", start: (12, 0), cal: fam, titleIs: "散歩"),
    // 朝ごはんの予定がない → 朝食の後のころ(9:00)から空いている所
    Case(text: "明日の朝ごはんの後 散歩", start: (12, 0)),   // 9:00 はアルピコ、11:00 はおきな堂と重なる → 12:00
    Case(text: "明日の朝ごはんの後 散歩", items: [], start: (9, 0), titleIs: "散歩"),
    // 言葉の時間帯
    Case(text: "明日 夕方 買い物", start: (17, 0), titleIs: "買い物"),
    Case(text: "明日 カフェ", start: (17, 0)),                 // 14:00 はツルヤ・15:30 は美術館と重なる → 17:00
    Case(text: "明日 カフェ", items: [], start: (14, 0)),
    Case(text: "明日 夕食後 散歩", start: (20, 0)),
    Case(text: "明日 ディナー 馬肉", start: (18, 0)),
    Case(text: "明日 居酒屋", start: (19, 0)),
    Case(text: "明日 モーニング", items: [], start: (8, 0)),
    Case(text: "明日 夕方 カフェ", items: [], start: (17, 0)),
    Case(text: "あした 午後 洗車", items: [], start: (13, 0), titleIs: "洗車"),
    // 手がかりなし(店名だけ)→ 空いている枠
    Case(text: "明日 開運堂", start: (12, 0)),
    Case(text: "明日 開運堂", items: [], start: (10, 0)),
    // 「駅前」「午後」は「〇〇の前/後」にしない
    Case(text: "明日 駅前で待ち合わせ", items: [], start: (10, 0)),
    // 言った時刻はそのまま
    Case(text: "明日15時 歯医者", start: (15, 0), whyNil: true),
    Case(text: "明日 午後3時 歯医者", start: (15, 0), whyNil: true),
    // 「終日」と言った時だけ終日
    Case(text: "明日 終日 旅行", start: nil, titleIs: "旅行"),
]

var ng = 0
for c in cases {
    let d = EventParser.parse(c.text, now: now)
    let g = TimeGuess.place(d, text: c.text, dayItems: c.items)
    let o = g.draft
    var bad: [String] = []
    if let (h, m) = c.start {
        if o.allDay { bad.append("終日になった") }
        let hh = cal.component(.hour, from: o.start), mm = cal.component(.minute, from: o.start)
        if (hh, mm) != (h, m) { bad.append("始まり \(hh):\(mm) (見込み \(h):\(m))") }
        if o.end.timeIntervalSince(o.start) != 3600 && g.why != nil { bad.append("長さが1時間でない") }
        if !cal.isDate(o.start, inSameDayAs: d19) { bad.append("日にちが12/19でない") }
    } else if !o.allDay { bad.append("終日のはずが時刻あり") }
    if let k = c.cal, g.calendarID != k { bad.append("カレンダー \(g.calendarID ?? "なし")") }
    if let w = c.titleHasNot, o.title.contains(w) { bad.append("名前に「\(w)」が残った: \(o.title)") }
    if let w = c.titleIs, o.title != w { bad.append("名前が「\(o.title)」") }
    if c.whyNil == true, g.why != nil { bad.append("言った時刻なのに当てた扱い") }
    let line = "\(o.allDay ? "終日" : JP.time.string(from: o.start) + "〜" + JP.time.string(from: o.end)) 「\(o.title)」 場所「\(o.location)」 \(g.calendarID ?? "-") \(g.why ?? "")"
    if bad.isEmpty { print("OK  \(c.text) → \(line)") } else { ng += 1; print("NG  \(c.text) → \(line)  ← \(bad.joined(separator: "・"))") }
}
// 入れ先: 何も言わなければファミリー、「個人」などと言った時だけ個人(2026-12-23 Taku)。言い方は名前に残さない
let mine: [(String, Bool, String, String)] = [
    ("12月26日 日本橋三越 11時", false, "日本橋三越", ""),
    ("エア東京 13時", false, "エア東京", ""),
    ("個人で 12月26日 歯医者 15時", true, "歯医者", ""),
    ("個人で歯医者 明日15時", true, "歯医者", ""),
    ("個人 明日 歯医者 15時", true, "歯医者", ""),
    ("明日15時 歯医者 たまプラーザ 個人のカレンダーに入れて", true, "歯医者", "たまプラーザ"),
    ("自分のカレンダーに 明日 散髪 10時", true, "散髪", ""),
    ("僕だけ 明日 散髪 10時", true, "散髪", ""),
    ("明日 個人面談 10時", false, "個人面談", ""),
    ("ファミリーに 明日 自分の荷物 10時", false, "自分の荷物", ""),
    ("明日 旅行 10時", false, "旅行", ""),
]
for (t, want, title, place) in mine {
    let d = EventParser.parse(t, now: now), m = EventParser.wantsMine(t)
    let ok = m == want && d.title == title && d.location == place
    if !ok { ng += 1 }
    print("\(ok ? "OK " : "NG ") 入れ先 \(t) → \(m ? "個人" : "ファミリー") 「\(d.title)」 場所「\(d.location)」")
}
print(ng == 0 ? "全部 OK(\(cases.count + mine.count) 件)" : "NG \(ng) 件")
exit(ng == 0 ? 0 : 1)
