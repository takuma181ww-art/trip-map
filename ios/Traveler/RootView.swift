import SwiftUI

struct RootView: View {
    @EnvironmentObject var store: CalendarStore
    @EnvironmentObject var router: Router
    @State private var showSettings = false

    var body: some View {
        TabView(selection: $router.tab) {
            WebScreen()
                .tabItem { Label("旅行", systemImage: "airplane") }
                .tag(Screen.trip)
            NavigationStack { DailyView(showSettings: $showSettings) }
                .tabItem { Label("日常", systemImage: "house") }
                .tag(Screen.daily)
            NavigationStack { MonthView(showSettings: $showSettings) }
                .tabItem { Label("月", systemImage: "calendar") }
                .tag(Screen.month)
        }
        .sheet(isPresented: $router.showAdd) {
            AddEventView(initialText: router.addText)
                .environmentObject(store)
        }
        .sheet(isPresented: $showSettings) {
            SettingsView().environmentObject(store)
        }
    }
}

/// 右上のボタン(予定を入れる・設定)
struct TopButtons: ToolbarContent {
    @Binding var showSettings: Bool
    var body: some ToolbarContent {
        ToolbarItem(placement: .topBarLeading) {
            Button { showSettings = true } label: { Image(systemName: "gearshape").font(.title2) }
                .accessibilityLabel("設定")
        }
        ToolbarItem(placement: .topBarTrailing) {
            Button { Router.shared.openAdd("") } label: {
                Label("予定を入れる", systemImage: "plus.circle.fill").font(.title2).labelStyle(.titleAndIcon)
            }
        }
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
