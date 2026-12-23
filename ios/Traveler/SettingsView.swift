import SwiftUI

struct SettingsView: View {
    @EnvironmentObject var store: CalendarStore
    @Environment(\.dismiss) private var dismiss

    @AppStorage(Prefs.startScreen) private var startScreen = Screen.daily.rawValue
    @AppStorage(Prefs.morningOn) private var morningOn = true
    @AppStorage(Prefs.morningMinutes) private var morningMinutes = 7 * 60 + 30
    @AppStorage(Prefs.onlyIfUnseen) private var onlyIfUnseen = true
    @AppStorage(Prefs.eveningOn) private var eveningOn = true
    @AppStorage(Prefs.eveningMinutes) private var eveningMinutes = 21 * 60
    @AppStorage(Prefs.ownCalendarID) private var ownID = ""
    @AppStorage(Prefs.familyCalendarID) private var familyID = ""
    @State private var notifyOK = true

    var body: some View {
        NavigationStack {
            Form {
                WeatherSettings()

                Section("起動した時に開く画面") {
                    Picker("開く画面", selection: $startScreen) {
                        ForEach(Screen.allCases) { Text($0.label).tag($0.rawValue) }
                    }
                    .pickerStyle(.segmented)
                }

                Section {
                    if !notifyOK {
                        Button("知らせを許可する(設定アプリ)") {
                            if let u = URL(string: UIApplication.openSettingsURLString) { UIApplication.shared.open(u) }
                        }
                    }
                    Toggle("朝に今日の予定のまとめ", isOn: $morningOn)
                    if morningOn {
                        DatePicker("時刻", selection: time($morningMinutes), displayedComponents: .hourAndMinute)
                        Toggle("その朝に今日の予定を見ていたら出さない", isOn: $onlyIfUnseen)
                    }
                    Toggle("前の晩に明日の予定", isOn: $eveningOn)
                    if eveningOn {
                        DatePicker("時刻", selection: time($eveningMinutes), displayedComponents: .hourAndMinute)
                    }
                } header: {
                    Text("知らせ")
                } footer: {
                    Text("知らせには名前・時刻・場所だけを出します。予定の説明欄は出しません。明日の予定がない夜は鳴りません。")
                }

                Section {
                    Picker("ふだんの入れ先", selection: $familyID) {
                        Text("ファミリー").tag("")   // 名前に「ファミリー」が入ったもの
                        ForEach(store.writableCalendars, id: \.calendarIdentifier) { Text($0.title).tag($0.calendarIdentifier) }
                    }
                    Picker("「個人」と言った時", selection: $ownID) {
                        Text("iPhone の既定").tag("")
                        ForEach(store.writableCalendars, id: \.calendarIdentifier) { Text($0.title).tag($0.calendarIdentifier) }
                    }
                    if store.familyCalendar == nil { FamilyMissingNote() }
                } header: {
                    Text("声で入れた予定の入れ先")
                } footer: {
                    Text("何も言わなければふだんの入れ先へ。「個人」「自分」「僕だけ」などと言うと個人へ。入れる前の画面でも、入れたあとのカードでも、札をタップすると切り替わります。")
                }

                Section {
                    Text("「Hey Siri、トラベラーに予定を入れて」→ どんな予定か話す → 確かめて入れる")
                    LabeledContent("Apple Intelligence", value: EventParser.aiStatusText)
                } header: {
                    Text("声で入れる")
                } footer: {
                    Text("アクションボタンやショートカットにも「予定を入れる」を割り当てられます。")
                }
            }
            .font(.title3)
            .navigationTitle("設定")
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) { Button("閉じる") { dismiss() }.font(.title3.bold()) }
            }
            .task { notifyOK = await Notifier.authorized() }
            .onChange(of: [morningOn, onlyIfUnseen, eveningOn]) { _, _ in resched() }
            .onChange(of: [morningMinutes, eveningMinutes]) { _, _ in resched() }
        }
    }

    private func resched() { Task { await Notifier.reschedule() } }

    private func time(_ minutes: Binding<Int>) -> Binding<Date> {
        Binding(
            get: { JP.cal.startOfDay(for: Date()).addingTimeInterval(TimeInterval(minutes.wrappedValue * 60)) },
            set: { d in
                let c = JP.cal.dateComponents([.hour, .minute], from: d)
                minutes.wrappedValue = (c.hour ?? 0) * 60 + (c.minute ?? 0)
            })
    }
}
