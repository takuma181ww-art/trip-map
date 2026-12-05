import WidgetKit
import SwiftUI
import ActivityKit

// トラベラーのウィジェット(2026-12-05)
// 1. ロック画面の長方形「気温」「雨」と1行「次の予定」(枠を全部天気)
// 2. 天気の帯(ライブアクティビティ)
// 3. 横置き(スタンバイ)用の小「天気」「次の予定」

@main
struct TravelerWidgets: WidgetBundle {
    var body: some Widget {
        TempWidget()
        RainWidget()
        NextWidget()
        NextNextWidget()
        BandActivity()
    }
}

struct WxEntry: TimelineEntry {
    let date: Date
    let snap: WxSnap?
    let evs: [NextEv]
    let swap: Bool       // 帯が出ている → 長方形は次の予定

    func next(_ i: Int = 0) -> NextEv? {
        let up = evs.filter { $0.allDay || $0.start > date.addingTimeInterval(-60) }
        return i < up.count ? up[i] : nil
    }
}

struct WxProvider: TimelineProvider {
    func placeholder(in context: Context) -> WxEntry {
        WxEntry(date: Date(), snap: .sample(), evs: [NextEv(title: "車検", start: Date().addingTimeInterval(6 * 3600), allDay: false)], swap: false)
    }

    func getSnapshot(in context: Context, completion: @escaping (WxEntry) -> Void) {
        if context.isPreview { completion(placeholder(in: context)); return }
        Task {
            let s = await WxFetch.load()
            completion(WxEntry(date: Date(), snap: s, evs: NextEv.upcoming(), swap: Shared.swapNow))
        }
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<WxEntry>) -> Void) {
        Task {
            let now = Date()
            let s = await WxFetch.load()
            let evs = NextEv.upcoming(now: now)
            let swap = Shared.swapNow
            let bandEnd = Date(timeIntervalSince1970: Shared.d.double(forKey: Shared.bandUntil))
            // 1時間ごと(気温の見込みで書きかえ)と、予定が始まる時と、帯が終わる時に入れかえる
            var times = Set<Date>([now])
            let top = WxFmt.cal.date(bySetting: .minute, value: 0, of: now) ?? now
            for i in 1...6 { times.insert(top.addingTimeInterval(Double(i) * 3600)) }
            for e in evs where !e.allDay && e.start > now && e.start < now.addingTimeInterval(6 * 3600) {
                times.insert(e.start.addingTimeInterval(60))
            }
            if swap, bandEnd > now { times.insert(bandEnd) }
            let entries = times.sorted().map { t in
                WxEntry(date: t, snap: s, evs: evs, swap: swap && t < bandEnd)
            }
            // 15分ごとに予定を読み直す(前は30分。カレンダーが変わった時はアプリからも書きかえを頼む)
            completion(Timeline(entries: entries, policy: .after(now.addingTimeInterval(15 * 60))))
        }
    }
}

private let bandURL = URL(string: "traveler://band/start")!
private let dailyURL = URL(string: "traveler://daily")!

// ---- 1. 気温 ----

struct TempWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "wx.temp", provider: WxProvider()) { e in
            TempEntryView(e: e)
        }
        .configurationDisplayName("天気(気温を大きく)")
        .description("今の気温を大きく出します。小さい丸は「☀ 13° 晴れ」。横置き(スタンバイ)では最高・最低と雨の時刻も。押すとアプリの今日を開きます(設定で天気の帯をオンにした時は帯も出します)。")
        .supportedFamilies([.accessoryCircular, .accessoryRectangular, .systemSmall])
    }
}

struct TempEntryView: View {
    let e: WxEntry
    @Environment(\.widgetFamily) private var family
    var body: some View {
        switch family {
        case .systemSmall:
            WeatherSmallView(snap: e.snap, now: e.date)
                .containerBackground(for: .widget) { SmallBG(mood: e.snap?.mood) }
                .widgetURL(bandURL)
        case .accessoryCircular:
            TempCircleView(snap: e.snap, now: e.date)
                .containerBackground(for: .widget) { AccessoryWidgetBackground() }
                .widgetURL(bandURL)
        default:
            Group {
                if e.swap { NextRectView(ev: e.next(0), now: e.date) }
                else { TempRectView(snap: e.snap, now: e.date) }
            }
            .containerBackground(for: .widget) { AccessoryWidgetBackground() }
            .widgetURL(e.swap ? dailyURL : bandURL)
        }
    }
}

// ---- 1. 雨 ----

struct RainWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "wx.rain", provider: WxProvider()) { e in
            RainEntryView(e: e)
        }
        .configurationDisplayName("天気(雨)")
        .description("今日の雨の確率を大きく、何時から雨かも出します。小さい丸は「☂ 0% 雨なし」。押すとアプリの今日を開きます(設定で天気の帯をオンにした時は帯も出します)。")
        .supportedFamilies([.accessoryCircular, .accessoryRectangular])
    }
}

struct RainEntryView: View {
    let e: WxEntry
    @Environment(\.widgetFamily) private var family
    var body: some View {
        if family == .accessoryCircular {
            RainCircleView(snap: e.snap, now: e.date)
                .containerBackground(for: .widget) { AccessoryWidgetBackground() }
                .widgetURL(bandURL)
        } else {
            Group {
                if e.swap { NextRectView(ev: e.next(1), now: e.date) }
                else { RainRectView(snap: e.snap, now: e.date) }
            }
            .containerBackground(for: .widget) { AccessoryWidgetBackground() }
            .widgetURL(e.swap ? dailyURL : bandURL)
        }
    }
}

// ---- 次の予定 ----

struct NextWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "next", provider: WxProvider()) { e in
            NextEntryView(e: e)
        }
        .configurationDisplayName("次の予定")
        .description("次の予定の時刻と名前。時計の上の1行・小さい丸・横置き(スタンバイ)で大きく出します。")
        .supportedFamilies([.accessoryInline, .accessoryCircular, .accessoryRectangular, .systemSmall])
    }
}

/// その次の予定(小さい丸を4つ並べる時の4つ目)
struct NextNextWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "next2", provider: WxProvider()) { e in
            NextNextEntryView(e: e)
        }
        .configurationDisplayName("その次の予定")
        .description("次の予定のもう1つあと。小さい丸を4つ並べる時に。")
        .supportedFamilies([.accessoryCircular, .accessoryRectangular])
    }
}

struct NextNextEntryView: View {
    let e: WxEntry
    @Environment(\.widgetFamily) private var family
    var body: some View {
        Group {
            if family == .accessoryCircular { NextCircleView(ev: e.next(1), now: e.date) }
            else { NextRectView(ev: e.next(1), now: e.date) }
        }
        .containerBackground(for: .widget) { AccessoryWidgetBackground() }
        .widgetURL(dailyURL)
    }
}

struct NextEntryView: View {
    let e: WxEntry
    @Environment(\.widgetFamily) private var family
    var body: some View {
        switch family {
        case .accessoryInline:
            Text(e.next()?.inline ?? "このあと予定なし")
                .containerBackground(for: .widget) { Color.clear }
                .widgetURL(dailyURL)
        case .accessoryCircular:
            NextCircleView(ev: e.next(), now: e.date)
                .containerBackground(for: .widget) { AccessoryWidgetBackground() }
                .widgetURL(dailyURL)
        case .systemSmall:
            NextSmallView(ev: e.next(), now: e.date)
                .containerBackground(for: .widget) { SmallBG(mood: nil) }
                .widgetURL(dailyURL)
        default:
            NextRectView(ev: e.next(), now: e.date)
                .containerBackground(for: .widget) { AccessoryWidgetBackground() }
                .widgetURL(dailyURL)
        }
    }
}

/// ホーム画面の小の背景(スタンバイでは外れて黒地に大きな字だけになる)
struct SmallBG: View {
    let mood: WxMood?
    var body: some View {
        if let m = mood {
            LinearGradient(colors: m.colors, startPoint: .top, endPoint: .bottom)
        } else {
            LinearGradient(colors: [Color(red: 0.16, green: 0.20, blue: 0.27), Color(red: 0.09, green: 0.11, blue: 0.16)],
                           startPoint: .top, endPoint: .bottom)
        }
    }
}

// ---- 2. 天気の帯 ----

struct BandActivity: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: BandAttributes.self) { ctx in
            BandView(snap: ctx.state.snap, at: ctx.state.at)
                .activityBackgroundTint(ctx.state.snap.mood.colors[1])
                .activitySystemActionForegroundColor(.white)
                .widgetURL(dailyURL)
        } dynamicIsland: { ctx in
            let s = ctx.state.snap
            let v = s.at(ctx.state.at)
            return DynamicIsland {
                DynamicIslandExpandedRegion(.leading) {
                    HStack(spacing: 4) {
                        Image(systemName: v.symbol).symbolRenderingMode(.multicolor).font(.title)
                        Text("\(v.temp)°").font(.system(size: 40, weight: .heavy, design: .rounded))
                    }
                }
                DynamicIslandExpandedRegion(.trailing) {
                    VStack(alignment: .trailing) {
                        Text("最高\(s.high)° 最低\(s.low)°").font(.headline)
                        Text("雨 \(s.rainMax(after: ctx.state.at))%").font(.headline)
                    }
                }
                DynamicIslandExpandedRegion(.bottom) {
                    Text(s.umbrellaText(after: ctx.state.at))
                        .font(.title3.bold())
                        .foregroundStyle(s.rainFrom(after: ctx.state.at) == nil ? .white : .yellow)
                }
            } compactLeading: {
                HStack(spacing: 2) {
                    Image(systemName: v.symbol).symbolRenderingMode(.multicolor)
                    Text("\(v.temp)°").font(.headline)
                }
            } compactTrailing: {
                if s.rainFrom(after: ctx.state.at) != nil {
                    Label("\(s.rainMax(after: ctx.state.at))%", systemImage: "umbrella.fill").font(.headline)
                        .foregroundStyle(.cyan)
                } else {
                    Text("\(s.high)°/\(s.low)°").font(.headline)
                }
            } minimal: {
                Text("\(v.temp)°").font(.headline)
            }
            .widgetURL(dailyURL)
        }
    }
}
