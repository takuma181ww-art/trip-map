import SwiftUI
import BackgroundTasks
import UserNotifications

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
        }
        .onChange(of: phase) { _, p in
            switch p {
            case .active:
                WebHost.shared.pageShown()
                Task {
                    await store.refresh()
                    await Notifier.reschedule()
                }
            case .background:
                WebHost.shared.pageHidden()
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
        await MainActor.run {
            Router.shared.tab = .daily
            Router.shared.focusTomorrow = tomorrow
        }
    }
}
