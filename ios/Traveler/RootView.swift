import SwiftUI

/// 画面は公開ページ1つ(地図とカード・月)。下の大きなボタンで旅行・日常・月を切りかえる
/// 予定を入れる(声・文字)と設定はアプリの画面
struct RootView: View {
    @EnvironmentObject var store: CalendarStore
    @EnvironmentObject var router: Router
    @StateObject private var host = WebHost.shared
    @State private var showSettings = false

    var body: some View {
        VStack(spacing: 0) {
            if UserDefaults.standard.string(forKey: "wxGallery") == nil { WebScreen() } else { Spacer() }
            BottomBar(showSettings: $showSettings)
        }
        .onAppear { host.show(router.tab) }
        .onChange(of: router.tab) { _, t in
            if router.focusTomorrow, t == .daily { return }
            host.show(t)
        }
        .onChange(of: router.focusTomorrow) { _, on in
            guard on else { return }
            router.focusTomorrow = false
            let tomorrow = JP.cal.date(byAdding: .day, value: 1, to: Date())!
            host.open(.daily, date: Prefs.dayKey(tomorrow))
        }
        // 予定を入れた・カレンダーが変わった → ページに知らせて読み直す(途中の作業があれば、ページが終わるまで待つ)
        .onChange(of: store.version) { _, _ in if host.web.url != nil { host.calendarChanged() } }
        .onChange(of: router.tab) { _, t in if t == .daily { Notifier.markSeenToday() } }
        .sheet(isPresented: $router.showAdd) {
            AddEventView(initialText: router.addText, initialDay: router.addDay)
                .environmentObject(store)
        }
        .sheet(isPresented: $showSettings) {
            SettingsView().environmentObject(store)
        }
        // 写真を撮るため(起動の引数 -wxGallery sample|live・-wxBand start)
        .fullScreenCover(isPresented: .constant(UserDefaults.standard.string(forKey: "wxGallery") != nil)) {
            let g = UserDefaults.standard.string(forKey: "wxGallery") ?? ""
            Group {
                if g.hasPrefix("lock") { LockMock(layout: g.contains("B") ? "B" : "A", sample: g.hasSuffix("s")) }
                else { NavigationStack { WxGallery(sampleMode: g != "live") } }
            }
            .preferredColorScheme(.dark)
        }
        .task {
            if UserDefaults.standard.string(forKey: "wxBand") == "start" { await BandController.start() }
        }
    }
}

/// 下の大きなボタン(老眼でも押しやすく)
private struct BottomBar: View {
    @EnvironmentObject var router: Router
    @Binding var showSettings: Bool

    var body: some View {
        HStack(spacing: 0) {
            tab(.trip, "旅行", "airplane")
            tab(.daily, "日常", "house.fill")
            tab(.month, "月", "calendar")
            tab(.stock, "ストック", "star.fill")   // トラベルリストの候補を地図で眺めて、日を選んで足す(2026-12-15)
            // 「入れる」タブはやめた(2026-12-11 Taku)。月・日常・旅行の赤いボタンから入れる画面(カレンダー付き)を開く
            button("設定", "gearshape") { showSettings = true }
        }
        .padding(.top, 6)
        .background(.bar)
    }

    private func tab(_ s: Screen, _ label: String, _ icon: String) -> some View {
        button(label, icon, on: router.tab == s) {
            if router.tab == s { WebHost.shared.open(s) } else { router.tab = s }
        }
    }

    private func button(_ label: String, _ icon: String, on: Bool = false, _ act: @escaping () -> Void) -> some View {
        Button(action: act) {
            VStack(spacing: 2) {
                Image(systemName: icon).font(.title2)
                Text(label).font(.callout.bold())
            }
            .frame(maxWidth: .infinity, minHeight: 52)
            .foregroundStyle(on ? Color.accentColor : Color.secondary)
        }
        .accessibilityLabel(label)
    }
}

/// カレンダーをまだ使えない時の案内
struct NeedCalendarView: View {
    @EnvironmentObject var store: CalendarStore
    var body: some View {
        VStack(spacing: 20) {
            Image(systemName: "calendar.badge.exclamationmark").font(.system(size: 56))
            Text("iPhone のカレンダーを読めるようにしてください")
                .font(.title2.bold()).multilineTextAlignment(.center)
            Text("Google カレンダーも、iPhone のカレンダーに入っていればそのまま出ます。予定の説明欄は読みません。")
                .font(.title3).foregroundStyle(.secondary).multilineTextAlignment(.center)
            if store.status == .notDetermined {
                Button("カレンダーを使う") { Task { await store.requestAccess() } }
                    .font(.title2.bold()).buttonStyle(.borderedProminent)
            } else {
                Button("設定アプリで「フルアクセス」にする") {
                    if let u = URL(string: UIApplication.openSettingsURLString) { UIApplication.shared.open(u) }
                }
                .font(.title3.bold()).buttonStyle(.borderedProminent)
            }
        }
        .padding(32)
    }
}

/// 予定1件(大きな字)
struct EventRow: View {
    let ev: Ev
    var body: some View {
        HStack(alignment: .top, spacing: 14) {
            RoundedRectangle(cornerRadius: 3).fill(ev.color).frame(width: 6)
            VStack(alignment: .leading, spacing: 6) {
                Text(ev.allDay ? "終日" : "\(JP.time.string(from: ev.start)) 〜 \(JP.time.string(from: ev.end))")
                    .font(.title3.bold().monospacedDigit())
                Text(ev.title).font(.title2.weight(.semibold)).fixedSize(horizontal: false, vertical: true)
                if let loc = ev.location {
                    Button {
                        let q = loc.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed) ?? ""
                        if let u = URL(string: "https://maps.apple.com/?q=\(q)") { UIApplication.shared.open(u) }
                    } label: {
                        Label(loc, systemImage: "mappin.and.ellipse").font(.title3).multilineTextAlignment(.leading)
                    }
                    .buttonStyle(.borderless)
                }
            }
            Spacer(minLength: 0)
        }
        .padding(.vertical, 6)
    }
}
