import SwiftUI
import BackgroundTasks
import UserNotifications
import WidgetKit

// トラベラー(iPhone / iPad アプリ)
// 予定は iPhone のカレンダー(EventKit)から読む。Google の許可は使わない。
// 予定の説明欄(notes)は一度も読まない。出すのは名前・時刻・場所だけ。

@main
struct TravelerApp: App {
    @UIApplicationDelegateAdaptor(AppDelegate.self) private var delegate
    @Environment(\.scenePhase) private var phase
    @StateObject private var store = CalendarStore.shared
    @StateObject private var router = Router.shared

    var body: some Scene {
        WindowGroup {
            RootView()
                .environmentObject(store)
                .environmentObject(router)
                .environment(\.locale, Locale(identifier: "ja_JP"))
                // ウィジェットを押した時: traveler://band/start(天気の帯を出す)・traveler://daily
                #if DEBUG
                // 試し用(シミュレータだけ): `-debugAddText "明日 カフェ"` で、開いたらすぐ「予定を入れる」を読み取る
                .task {
                    if let t = UserDefaults.standard.string(forKey: "debugAddText"), !t.isEmpty { router.openAdd(t) }
                }
                #endif
                .onOpenURL { url in
                    // 天気の枠を押しただけでは帯を出さない(設定で「毎朝自動」をオンにした端末だけ)
                    Shared.registerDefaults()
                    if url.host == "band", Shared.d.bool(forKey: Shared.bandAuto) {
                        Task { await BandController.start() }
                    }
                    if url.host == "daily" || url.host == "band" { router.tab = .daily }
                }
        }
        .onChange(of: phase) { _, p in
            switch p {
            case .active:
                WebHost.shared.pageShown()
                WebHost.shared.startAutoRefresh()
                Task {
                    await store.refresh()
                    await Notifier.reschedule()
                    // 天気: 朝の時刻を過ぎて最初に開いたら帯を出す(毎朝自動がオンの時)・出ている帯は取り直す
                    await BandController.autoStartIfMorning()
                    await BandController.refresh()
                    WidgetCenter.shared.reloadAllTimelines()
                }
            case .background:
                WebHost.shared.pageHidden()
                WebHost.shared.stopAutoRefresh()
                Notifier.scheduleBackgroundRefresh()
            case .inactive:
                WebHost.shared.pageHidden()
            default:
                break
            }
        }
    }
}

final class AppDelegate: NSObject, UIApplicationDelegate, UNUserNotificationCenterDelegate {
    func application(_ application: UIApplication,
                     didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil) -> Bool {
        UNUserNotificationCenter.current().delegate = self
        BGTaskScheduler.shared.register(forTaskWithIdentifier: Notifier.refreshID, using: nil) { task in
            if let t = task as? BGAppRefreshTask { Notifier.handle(t) } else { task.setTaskCompleted(success: false) }
        }
        return true
    }

    // アプリを開いている時も知らせを出す
    func userNotificationCenter(_ center: UNUserNotificationCenter,
                                willPresent notification: UNNotification) async -> UNNotificationPresentationOptions {
        [.banner, .list, .sound]
    }

    // 知らせを押したら日常の画面(朝=今日・夜=明日)
    func userNotificationCenter(_ center: UNUserNotificationCenter,
                                didReceive response: UNNotificationResponse) async {
        let tomorrow = (response.notification.request.content.userInfo["day"] as? String) == "tomorrow"
        // 朝の知らせを押したら天気の帯も出す(毎朝自動がオンの時)
        if !tomorrow {
            Shared.registerDefaults()
            if Shared.d.bool(forKey: Shared.bandAuto) {
                await MainActor.run { Task { await BandController.start() } }
            }
        }
        await MainActor.run {
            Router.shared.tab = .daily
            Router.shared.focusTomorrow = tomorrow
        }
    }
}
