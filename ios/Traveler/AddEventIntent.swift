import AppIntents

/// Siri:「トラベラーに予定を入れて」→「どんな予定ですか?」→ 話す → アプリが開き、大きな字で確かめてから入れる
struct AddEventIntent: AppIntent {
    static var title: LocalizedStringResource = "予定を入れる"
    static var description = IntentDescription("話した言葉から予定をつくり、大きな字で確かめてからカレンダーに入れます")
    static var openAppWhenRun: Bool = true

    @Parameter(title: "予定", requestValueDialog: IntentDialog("どんな予定ですか?"))
    var text: String

    @MainActor
    func perform() async throws -> some IntentResult {
        Router.shared.openAdd(text)
        return .result()
    }
}

struct TravelerShortcuts: AppShortcutsProvider {
    static var appShortcuts: [AppShortcut] {
        AppShortcut(
            intent: AddEventIntent(),
            phrases: [
                "\(.applicationName)に予定を入れて",
                "\(.applicationName)で予定を入れて",
                "\(.applicationName)に予定を追加",
                "\(.applicationName)で予定を追加",
            ],
            shortTitle: "予定を入れる",
            systemImageName: "calendar.badge.plus"
        )
    }
}
