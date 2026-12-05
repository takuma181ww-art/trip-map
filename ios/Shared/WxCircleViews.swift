import SwiftUI
import UIKit
import WidgetKit

// ロック画面の小さい丸(時計の下に4つ並べる形・2026-12-05)
// 老眼でも読めるよう、太字だけ・薄い色は使わない

private func fillIcon(_ name: String) -> String {
    if name.hasSuffix(".fill") { return name }
    return UIImage(systemName: name + ".fill") != nil ? name + ".fill" : name
}

/// 小さい丸: 天気(☀ 13° 晴れ)
struct TempCircleView: View {
    let snap: WxSnap?
    var now = Date()
    var body: some View {
        if let s = snap {
            let v = s.at(now)
            VStack(spacing: -3) {
                Image(systemName: fillIcon(v.symbol))
                    .font(.system(size: 15, weight: .bold))
                Text("\(v.temp)°")
                    .font(.system(size: 25, weight: .heavy, design: .rounded))
                    .monospacedDigit().minimumScaleFactor(0.6).lineLimit(1)
                Text(s.condition)
                    .font(.system(size: 12, weight: .heavy))
                    .minimumScaleFactor(0.6).lineLimit(1)
            }
            .padding(.horizontal, 3)
        } else {
            Image(systemName: "cloud.sun.fill").font(.title2)
        }
    }
}

/// 小さい丸: 雨(☂ 0% 雨なし / ☂ 80% 15時〜)
struct RainCircleView: View {
    let snap: WxSnap?
    var now = Date()
    var body: some View {
        if let s = snap {
            VStack(spacing: -3) {
                Image(systemName: "umbrella.fill")
                    .font(.system(size: 15, weight: .bold))
                Text("\(s.rainMax(after: now))%")
                    .font(.system(size: 22, weight: .heavy, design: .rounded))
                    .monospacedDigit().minimumScaleFactor(0.5).lineLimit(1)
                Text(label(s))
                    .font(.system(size: 12, weight: .heavy))
                    .minimumScaleFactor(0.6).lineLimit(1)
            }
            .padding(.horizontal, 3)
        } else {
            Image(systemName: "umbrella.fill").font(.title2)
        }
    }

    private func label(_ s: WxSnap) -> String {
        guard let from = s.rainFrom(after: now)?.time else { return "雨なし" }
        if from <= now.addingTimeInterval(30 * 60) { return "いま雨" }
        return "\(WxFmt.hour(from))時〜"
    }
}

/// 小さい丸: 次の予定・その次の予定(17:00 車検)
struct NextCircleView: View {
    let ev: NextEv?
    var now = Date()
    var body: some View {
        if let e = ev {
            VStack(spacing: -1) {
                Text(e.allDay ? "終日" : WxFmt.hm(e.start))
                    .font(.system(size: 19, weight: .heavy, design: .rounded))
                    .monospacedDigit().minimumScaleFactor(0.6).lineLimit(1)
                Text(e.short)
                    .font(.system(size: 13, weight: .heavy))
                    .multilineTextAlignment(.center)
                    .minimumScaleFactor(0.7).lineLimit(2)
            }
            .padding(.horizontal, 4)
        } else {
            Text("予定\nなし")
                .font(.system(size: 14, weight: .heavy))
                .multilineTextAlignment(.center)
        }
    }
}
