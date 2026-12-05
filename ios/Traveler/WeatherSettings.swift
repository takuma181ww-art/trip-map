import SwiftUI
import WidgetKit

/// 設定の「天気の見せ方」(2026-12-05)
struct WeatherSettings: View {
    @AppStorage(Shared.bandAuto, store: Shared.d) private var bandAuto = false
    @AppStorage(Shared.swapWhileBand, store: Shared.d) private var swap = false
    @AppStorage(Shared.homeName, store: Shared.d) private var homeName = ""
    @State private var showing = BandController.showing
    @State private var busy = false
    @State private var msg = ""

    var body: some View {
        Section {
            Button {
                Task {
                    busy = true
                    if showing { await BandController.stop(); msg = "" }
                    else { msg = await BandController.start() ?? "" }
                    showing = BandController.showing
                    busy = false
                }
            } label: {
                Label(showing ? "天気の帯を消す" : "天気の帯を出す",
                      systemImage: showing ? "xmark.circle.fill" : "cloud.sun.fill")
                    .font(.title2.bold())
            }
            .disabled(busy)
            if !msg.isEmpty { Text(msg).foregroundStyle(.red) }
            Toggle("帯(ライブアクティビティ)を毎朝自動で出す", isOn: $bandAuto)
            Toggle("帯が出ている間は、ロック画面の天気の枠を「次の予定」にする", isOn: $swap)
                .onChange(of: swap) { _, _ in WidgetCenter.shared.reloadAllTimelines() }
            LabeledContent("天気の場所", value: homeName.isEmpty ? "まだ決めていない" : homeName)
            Button("今いる所を、ふだんの天気の場所にする") {
                Task {
                    busy = true
                    if let n = await WxPlaces.setHomeHere() { homeName = n; msg = "" }
                    else { msg = "位置が取れませんでした(位置情報の許可を確かめてください)" }
                    busy = false
                }
            }
            .disabled(busy)
            NavigationLink("見た目の見本") { WxGallery() }
            NavigationLink("ロック画面の並べ方 A(小さい丸4つ)") { LockMock(layout: "A") }
            NavigationLink("ロック画面の並べ方 B(今の枠2つ)") { LockMock(layout: "B") }
        } header: {
            Text("天気の見せ方")
        } footer: {
            VStack(alignment: .leading, spacing: 6) {
                Text("毎朝自動: 朝の知らせを押すか、朝の時刻のあとに初めてアプリを開くと帯が出ます(8時間ほどで消えます)。旅行の期間中は、その日の行き先の天気です。")
                Text("位置は1回だけ取り、約1km に丸めて iPhone の中に置きます。取り続けることはしません。")
                Link("\u{F8FF} Weather(天気のデータの出どころ)", destination: URL(string: "https://weatherkit.apple.com/legal-attribution.html")!)
            }
        }
        .onAppear { showing = BandController.showing }
    }
}

/// 見た目の見本(ロック画面・帯・横置きを実物に近い大きさで並べる)
struct WxGallery: View {
    @State private var snap: WxSnap? = WxFetch.cachedSnap()
    @State private var ev: NextEv? = NextEv.upcoming().first
    var sampleMode = false

    var body: some View {
        let s = sampleMode ? WxSnap.sample() : (snap ?? WxSnap.sample())
        let e = sampleMode ? NextEv(title: "フィット車検の引き取り", start: Date().addingTimeInterval(6 * 3600 + 600), allDay: false) : ev
        ScrollView {
            VStack(alignment: .leading, spacing: 18) {
                if UserDefaults.standard.string(forKey: "wxGallery") == "night" {
                    Text("夜(赤い表示)・写真用").font(.headline)
                    HStack(spacing: 12) {
                        WeatherSmallView(snap: s).smallTile(night: true)
                        NextSmallView(ev: e).smallTile(night: true)
                    }
                }
                Text("1. ロック画面の枠").font(.title2.bold())
                Text(e?.inline ?? "このあと予定なし").font(.headline)
                HStack(spacing: 12) {
                    TempRectView(snap: s).lockRect()
                    RainRectView(snap: s).lockRect()
                }
                Text("帯が出ている間").font(.headline)
                HStack(spacing: 12) {
                    NextRectView(ev: e).lockRect()
                    NextRectView(ev: nil).lockRect()
                }
                Text("2. 天気の帯").font(.title2.bold())
                BandView(snap: s, at: Date())
                    .clipShape(RoundedRectangle(cornerRadius: 22))
                Text("3. 横置き(スタンバイ)").font(.title2.bold())
                HStack(spacing: 12) {
                    WeatherSmallView(snap: s).smallTile()
                    NextSmallView(ev: e).smallTile()
                }
                Text("夜(赤い表示)").font(.headline)
                HStack(spacing: 12) {
                    WeatherSmallView(snap: s).smallTile(night: true)
                    NextSmallView(ev: e).smallTile(night: true)
                }
                if !sampleMode, snap == nil {
                    Text("まだ天気を取っていないので、見本の天気で出しています").foregroundStyle(.secondary)
                }
            }
            .padding()
        }
        .background(Color(red: 0.05, green: 0.12, blue: 0.16))
        .foregroundStyle(.white)
        .environment(\.colorScheme, .dark)
        .navigationTitle("見た目の見本")
        .task {
            // 帯を出すのと同時に開くと1回目が取れないことがある。取れるまで数回やり直す
            guard !sampleMode else { return }
            for _ in 0..<4 {
                if let n = await WxFetch.load() { snap = n; return }
                try? await Task.sleep(for: .seconds(3))
            }
        }
    }
}

private extension View {
    /// ロック画面の長方形とほぼ同じ大きさ(iPhone Air)
    func lockRect() -> some View {
        self.foregroundStyle(.white)
            .padding(6)
            .frame(width: 170, height: 76)
            .background(.white.opacity(0.16), in: RoundedRectangle(cornerRadius: 18))
    }
    /// スタンバイの小(実物は2倍で出る)
    func smallTile(night: Bool = false) -> some View {
        self.foregroundStyle(night ? Color(red: 1, green: 0.2, blue: 0.15) : .white)
            .padding(14)
            .frame(width: 170, height: 170)
            .background(Color.black, in: RoundedRectangle(cornerRadius: 22))
    }
}
