import SwiftUI
import UIKit
import WidgetKit

// ウィジェットと帯の見た目。アプリの「見本」でも同じものを並べる。
// ロック画面とスタンバイの夜は1色になるので、色ではなく形と大きさで見分ける。

private func icon(_ name: String) -> String {
    // 塗りつぶしの形のほうが小さくても読める
    // (wind・snowflake のように塗りつぶしの形がないものはそのまま)
    if name.hasSuffix(".fill") { return name }
    return UIImage(systemName: name + ".fill") != nil ? name + ".fill" : name
}

/// ロック画面の長方形: 気温(アイコン+気温を枠の高さいっぱいに)
struct TempRectView: View {
    let snap: WxSnap?
    var now = Date()
    var body: some View {
        if let s = snap {
            let v = s.at(now)
            HStack(spacing: 4) {
                Image(systemName: icon(v.symbol))
                    .font(.system(size: 30, weight: .semibold))
                    .symbolRenderingMode(.hierarchical)
                Text("\(v.temp)°")
                    .font(.system(size: 64, weight: .heavy, design: .rounded))
                    .minimumScaleFactor(0.5).lineLimit(1)
                    .monospacedDigit()
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity)
        } else {
            NoWx()
        }
    }
}

/// ロック画面の長方形: 雨(傘+降水確率を大きく、下に「15時から雨」)
struct RainRectView: View {
    let snap: WxSnap?
    var now = Date()
    var body: some View {
        if let s = snap {
            VStack(spacing: -4) {
                HStack(spacing: 4) {
                    Image(systemName: "umbrella.fill")
                        .font(.system(size: 26, weight: .semibold))
                    Text("\(s.rainMax(after: now))%")
                        .font(.system(size: 48, weight: .heavy, design: .rounded))
                        .minimumScaleFactor(0.5).lineLimit(1)
                        .monospacedDigit()
                }
                Text(s.rainText(after: now))
                    .font(.system(size: 17, weight: .bold))
                    .minimumScaleFactor(0.7).lineLimit(1)
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity)
        } else {
            NoWx()
        }
    }
}

/// ロック画面の長方形: 次の予定(帯が出ている間は天気の代わりにこれ)
struct NextRectView: View {
    let ev: NextEv?
    var now = Date()
    var body: some View {
        if let e = ev {
            VStack(alignment: .leading, spacing: -2) {
                Text(e.allDay ? "終日" : WxFmt.hm(e.start))
                    .font(.system(size: 38, weight: .heavy, design: .rounded))
                    .monospacedDigit().minimumScaleFactor(0.6).lineLimit(1)
                Text(e.title)
                    .font(.system(size: 18, weight: .bold))
                    .lineLimit(1).minimumScaleFactor(0.7)
                if let p = e.place {
                    Text("📍\(p)")
                        .font(.system(size: 14, weight: .semibold))
                        .lineLimit(1).minimumScaleFactor(0.7)
                }
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
        } else {
            Text("予定なし")
                .font(.system(size: 26, weight: .bold))
                .frame(maxWidth: .infinity, maxHeight: .infinity)
        }
    }
}

private struct NoWx: View {
    var body: some View {
        VStack(spacing: 2) {
            Image(systemName: "cloud.sun").font(.title2)
            Text("アプリを開いて天気を取る").font(.caption.bold()).multilineTextAlignment(.center)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
    }
}

/// 横置き(スタンバイ)とホーム画面の小: 天気
struct WeatherSmallView: View {
    let snap: WxSnap?
    var now = Date()
    @Environment(\.widgetRenderingMode) private var mode
    var body: some View {
        if let s = snap {
            let v = s.at(now)
            let color = mode == .fullColor
            VStack(alignment: .leading, spacing: 0) {
                HStack(alignment: .center, spacing: 2) {
                    Image(systemName: icon(v.symbol))
                        .font(.system(size: 30, weight: .semibold))
                        .symbolRenderingMode(color ? .multicolor : .hierarchical)
                    Text("\(v.temp)°")
                        .font(.system(size: 62, weight: .heavy, design: .rounded))
                        .monospacedDigit().minimumScaleFactor(0.5).lineLimit(1)
                }
                Text("\(s.high)° / \(s.low)°")
                    .font(.system(size: 22, weight: .bold, design: .rounded))
                    .foregroundStyle(.secondary)
                    .lineLimit(1).minimumScaleFactor(0.6)
                Spacer(minLength: 2)
                HStack(spacing: 3) {
                    Image(systemName: "umbrella.fill")
                    Text(s.rainFrom(after: now) == nil ? "雨なし" : "\(s.rainText(after: now)) \(s.rainMax(after: now))%")
                }
                .font(.system(size: 17, weight: .heavy))
                .foregroundStyle(color ? Color(red: 0.45, green: 0.78, blue: 1.0) : .primary)
                .lineLimit(1).minimumScaleFactor(0.5)
                .widgetAccentable()
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
        } else {
            NoWx()
        }
    }
}

/// 横置き(スタンバイ)とホーム画面の小: 次の予定
struct NextSmallView: View {
    let ev: NextEv?
    var now = Date()
    var body: some View {
        if let e = ev {
            VStack(alignment: .leading, spacing: 0) {
                Text(e.dayLabel)
                    .font(.system(size: 15, weight: .bold))
                    .foregroundStyle(.secondary).lineLimit(1).minimumScaleFactor(0.7)
                Text(e.allDay ? "終日" : WxFmt.hm(e.start))
                    .font(.system(size: 52, weight: .heavy, design: .rounded))
                    .monospacedDigit().minimumScaleFactor(0.5).lineLimit(1)
                Text(e.title)
                    .font(.system(size: 20, weight: .bold))
                    .lineLimit(e.place == nil ? 2 : 1).minimumScaleFactor(0.6)
                if let p = e.place {
                    Text("📍\(p)")
                        .font(.system(size: 15, weight: .semibold))
                        .foregroundStyle(.secondary)
                        .lineLimit(1).minimumScaleFactor(0.6)
                }
                Spacer(minLength: 0)
                if !e.allDay {
                    Text(e.remain(from: now))
                        .font(.system(size: 18, weight: .heavy))
                        .foregroundStyle(.secondary)
                        .widgetAccentable()
                }
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
        } else {
            VStack(spacing: 6) {
                Image(systemName: "calendar").font(.system(size: 34, weight: .semibold))
                Text("このあと\n予定なし").font(.system(size: 22, weight: .bold)).multilineTextAlignment(.center)
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity)
        }
    }
}

// ---- 天気の帯(ライブアクティビティ)----

extension WxMood {
    var colors: [Color] {
        switch self {
        case .clear: return [Color(red: 0.15, green: 0.47, blue: 0.80), Color(red: 0.24, green: 0.36, blue: 0.62)]
        case .cloud: return [Color(red: 0.33, green: 0.42, blue: 0.53), Color(red: 0.24, green: 0.30, blue: 0.40)]
        case .rain:  return [Color(red: 0.13, green: 0.25, blue: 0.45), Color(red: 0.10, green: 0.17, blue: 0.32)]
        case .snow:  return [Color(red: 0.42, green: 0.55, blue: 0.68), Color(red: 0.30, green: 0.40, blue: 0.52)]
        case .night: return [Color(red: 0.12, green: 0.14, blue: 0.30), Color(red: 0.06, green: 0.07, blue: 0.16)]
        }
    }
    var tint: Color { colors[0] }
}

struct BandView: View {
    let snap: WxSnap
    let at: Date
    var body: some View {
        let v = snap.at(at)
        HStack(alignment: .center, spacing: 6) {
            VStack(alignment: .leading, spacing: 0) {
                HStack(alignment: .center, spacing: 4) {
                    Image(systemName: icon(v.symbol))
                        .symbolRenderingMode(.multicolor)
                        .font(.system(size: 40, weight: .semibold))
                    Text("\(v.temp)°")
                        .font(.system(size: 66, weight: .heavy, design: .rounded))
                        .monospacedDigit().lineLimit(1).minimumScaleFactor(0.6)
                }
                Text("\(snap.condition)・最高\(snap.high)° 最低\(snap.low)°")
                    .font(.system(size: 17, weight: .bold))
                    .lineLimit(1).minimumScaleFactor(0.6)
                Text(snap.umbrellaText(after: at))
                    .font(.system(size: 21, weight: .heavy))
                    .foregroundStyle(snap.rainFrom(after: at) == nil ? Color.white.opacity(0.85) : Color(red: 1.0, green: 0.82, blue: 0.25))
                    .lineLimit(1).minimumScaleFactor(0.6)
            }
            .layoutPriority(1)
            Spacer(minLength: 0)
            HStack(spacing: 4) {
                ForEach(snap.slots(after: at), id: \.time) { h in
                    VStack(spacing: 4) {
                        Text("\(WxFmt.hour(h.time))時")
                            .font(.system(size: 17, weight: .bold)).opacity(0.9)
                        Image(systemName: h.rain >= WxSnap.rainLine ? "umbrella.fill" : icon(h.symbol))
                            .symbolRenderingMode(.multicolor)
                            .font(.system(size: 26, weight: .semibold))
                            .frame(height: 30)
                        Text(h.rain >= WxSnap.rainLine ? "\(h.rain)%" : "\(h.temp)°")
                            .font(.system(size: 21, weight: .heavy, design: .rounded))
                            .monospacedDigit().lineLimit(1).minimumScaleFactor(0.6)
                    }
                    .frame(minWidth: 50)
                }
            }
        }
        .foregroundStyle(.white)
        .padding(.horizontal, 16)
        .padding(.vertical, 12)
        .frame(maxWidth: .infinity, minHeight: 150, maxHeight: 160)
        .background(LinearGradient(colors: snap.mood.colors, startPoint: .top, endPoint: .bottom))
    }
}
