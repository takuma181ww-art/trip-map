import SwiftUI

/// ロック画面の並べ方 A・B を、本物の天気と予定で実物の大きさに近くまねる(写真と説明用)
/// A: 時計の上の1行=次の予定/時計の下に小さい丸4つ(天気・雨・次・その次)
/// B: 時計の上の1行=次の予定/時計の下に 気温の長方形+雨の長方形
struct LockMock: View {
    let layout: String   // "A" か "B"
    var sample = false   // 見本の天気と予定(写真用)
    @State private var snap: WxSnap? = WxFetch.cachedSnap()
    @State private var evs: [NextEv] = NextEv.upcoming()

    var body: some View {
        let now = Date()
        let sn = sample ? WxSnap.sample(now: now, rain: false) : snap
        let at17 = WxFmt.cal.date(bySettingHour: 17, minute: 0, second: 0, of: now) ?? now
        let evs = sample ? [NextEv(title: "フィット 車検の引き取り", start: at17, allDay: false),
                            NextEv(title: "歯医者", start: at17.addingTimeInterval(3600), allDay: false)] : evs
        let up = evs.filter { $0.allDay || $0.start > now.addingTimeInterval(-60) }
        let e0 = up.first
        let e1 = up.count > 1 ? up[1] : nil
        ZStack {
            LinearGradient(colors: [Color(red: 0.10, green: 0.20, blue: 0.32), Color(red: 0.04, green: 0.06, blue: 0.10)],
                           startPoint: .top, endPoint: .bottom)
                .ignoresSafeArea()
            VStack(spacing: 6) {
                Text("並べ方 \(layout)(まねた見本)")
                    .font(.caption.bold()).foregroundStyle(.white.opacity(0.7))
                    .padding(.top, 4)
                Text(e0?.inline ?? "このあと予定なし")
                    .font(.system(size: 17, weight: .semibold))
                    .lineLimit(1)
                    .padding(.top, 18)
                Text(now, format: .dateTime.hour().minute())
                    .font(.system(size: 96, weight: .bold, design: .rounded))
                    .monospacedDigit()
                    .padding(.top, -8)
                Group {
                    if layout == "A" {
                        HStack(spacing: 14) {
                            TempCircleView(snap: sn, now: now).lockCircle()
                            RainCircleView(snap: sn, now: now).lockCircle()
                            NextCircleView(ev: e0, now: now).lockCircle()
                            NextCircleView(ev: e1, now: now).lockCircle()
                        }
                    } else {
                        HStack(spacing: 14) {
                            TempRectView(snap: sn, now: now).lockRectMock()
                            RainRectView(snap: sn, now: now).lockRectMock()
                        }
                    }
                }
                .padding(.top, 2)
                Spacer()
            }
            .foregroundStyle(.white)
        }
        .task {
            if snap == nil {
                for _ in 0..<4 {
                    if let n = await WxFetch.load() { snap = n; return }
                    try? await Task.sleep(for: .seconds(3))
                }
            }
        }
    }
}

private extension View {
    /// ロック画面の小さい丸(iPhone Air でおよそ 72pt)
    func lockCircle() -> some View {
        self.frame(width: 72, height: 72)
            .background(.white.opacity(0.18), in: Circle())
    }
    /// ロック画面の長方形(およそ 160×72pt)
    func lockRectMock() -> some View {
        self.padding(6)
            .frame(width: 160, height: 72)
            .background(.white.opacity(0.18), in: RoundedRectangle(cornerRadius: 18))
    }
}
