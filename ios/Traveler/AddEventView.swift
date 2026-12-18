import SwiftUI
import EventKit

/// 予定を入れる: 話した言葉(Siri・キーボードの音声入力)→ 読み取る → 大きな字で確かめる → 入れる
struct AddEventView: View {
    @EnvironmentObject var store: CalendarStore
    @Environment(\.dismiss) private var dismiss
    let initialText: String
    /// 月の画面で選んでいた日(言葉に日にちがない時はこの日。2026-12-11)
    var initialDay: Date? = nil

    @StateObject private var speech = SpeechInput()
    @State private var text = ""
    @State private var draft: Draft?
    @State private var usedAI = false
    @State private var reading = false
    @State private var calendarID = ""
    /// 時刻を当てた時のわけ(nil = 言った時刻のまま)。確かめ画面で時刻を目立たせる
    @State private var guessWhy: String?
    @State private var error: String?
    @FocusState private var focused: Bool
    /// 下のカレンダーで選んでいる日(言葉に日にちがない時はこの日。読み取った予定もこの日へ動かせる)
    @State private var selDay = JP.cal.startOfDay(for: Date())
    @State private var panel: AddCalendarPanel.PanelSize = .half
    @State private var panelBeforeTyping: AddCalendarPanel.PanelSize?

    var body: some View {
        NavigationStack {
            GeometryReader { geo in
                VStack(spacing: 0) {
                    ScrollViewReader { proxy in
                        ScrollView {
                            VStack(alignment: .leading, spacing: 20) {
                                if !store.authorized {
                                    NeedCalendarView()
                                } else {
                                    inputSection
                                    if let draft { confirmSection(draft).id("confirm") }
                                }
                            }
                            .padding()
                        }
                        // 読み取ったら「この内容で入れます」を上に出す(下のカレンダーに隠れないように)
                        .onChange(of: draft == nil) { _, none in
                            if !none { withAnimation { proxy.scrollTo("confirm", anchor: .top) } }
                        }
                    }
                    if store.authorized {
                        AddCalendarPanel(day: $selDay, draft: draft, total: geo.size.height, size: $panel)
                    }
                }
            }
            .navigationTitle("予定を入れる")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarLeading) { Button("やめる") { dismiss() }.font(.title3) }
                // 読み取ったら右上からも入れられる(下の大きなボタンまで動かさなくてよい)
                if let d = draft {
                    ToolbarItem(placement: .topBarTrailing) {
                        Button { save(d) } label: { Text("入れる").font(.title3.bold()) }
                            .buttonStyle(.borderedProminent).tint(.red)
                            .accessibilityIdentifier("saveTop")
                    }
                }
            }
            .alert("入れられませんでした", isPresented: Binding(get: { error != nil }, set: { if !$0 { error = nil } })) {
                Button("OK") { error = nil }
            } message: { Text(error ?? "") }
        }
        .onAppear {
            if let d = initialDay { selDay = JP.cal.startOfDay(for: d) }
            #if DEBUG
            switch UserDefaults.standard.string(forKey: "debugPanel") { case "small": panel = .small; case "large": panel = .large; default: break }
            #endif
            text = initialText
            // 話し終わったら(2秒だまる・もう一度押す)そのまま読み取る
            speech.onFinish = { t in text = t; read() }
            if !initialText.isEmpty { read() }
        }
        .onChange(of: speech.text) { _, t in if speech.listening { text = t } }
        // 下の月(ページ)で日を押した時
        .onReceive(Router.shared.$addPickedDay) { d in
            if let d { selDay = JP.cal.startOfDay(for: d); Router.shared.addPickedDay = nil }
        }
        // カレンダーで日をタップしたら、読み取った予定もその日へ(時刻はそのまま)
        .onChange(of: selDay) { _, d in
            guard var x = draft, !JP.cal.isDate(x.start, inSameDayAs: d) else { return }
            let shift = d.timeIntervalSince(JP.cal.startOfDay(for: x.start))
            let n = Int((shift / 86400).rounded())
            x.start = JP.cal.date(byAdding: .day, value: n, to: x.start)!
            x.end = JP.cal.date(byAdding: .day, value: n, to: x.end)!
            draft = x
        }
        // 読み取った・直した日にカレンダーも合わせる
        .onChange(of: draft?.start) { _, s in
            if let s, !JP.cal.isDate(s, inSameDayAs: selDay) { selDay = JP.cal.startOfDay(for: s) }
        }
        // 打っている間はカレンダーを小さく(キーボードで上が狭くなるため)、終わったら元の大きさへ
        .onChange(of: focused) { _, f in
            withAnimation(.spring(response: 0.3, dampingFraction: 0.85)) {
                if f { panelBeforeTyping = panel; panel = .small }
                else if let p = panelBeforeTyping { panel = p; panelBeforeTyping = nil }
            }
        }
        .onDisappear { speech.stop() }
    }

    private var inputSection: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text("どんな予定ですか?").font(.title2.bold())
            Text("例: 明日15時 歯医者 たまプラーザ")
                .font(.body).foregroundStyle(.secondary)
            // 声で入れる(大きな赤いボタン。押して話す → 2秒だまると読み取る)
            Button {
                focused = false
                speech.toggle()
            } label: {
                HStack(spacing: 10) {
                    Image(systemName: speech.listening ? "stop.circle.fill" : "mic.fill").font(.title)
                    Text(speech.listening ? "聞いています(押すと止まる)" : "話して入れる").font(.title2.bold())
                }
                .frame(maxWidth: .infinity, minHeight: 60)
            }
            .buttonStyle(.borderedProminent)
            .tint(speech.listening ? .orange : .red)
            .accessibilityIdentifier("mic")
            if let p = speech.problem {
                Text(p).font(.callout).foregroundStyle(.orange).fixedSize(horizontal: false, vertical: true)
            }
            Text("打って入れる(キーボードのマイクでも話せます)")
                .font(.callout).foregroundStyle(.secondary).padding(.top, 4)
            TextField("話す・打つ", text: $text, axis: .vertical)
                .font(.title2)
                .lineLimit(1...4)
                .padding(12)
                .background(Color(.secondarySystemBackground), in: RoundedRectangle(cornerRadius: 12))
                .focused($focused)
                .submitLabel(.done)
                .onSubmit(read)
            Button(action: read) {
                HStack {
                    if reading { ProgressView() }
                    Text(reading ? "読み取っています" : "読み取る").font(.title2.bold())
                }
                .frame(maxWidth: .infinity, minHeight: 44)
            }
            .buttonStyle(.bordered)
            .disabled(text.trimmingCharacters(in: .whitespaces).isEmpty || reading)
        }
    }

    @ViewBuilder
    private func confirmSection(_ d: Draft) -> some View {
        let binding = Binding(get: { draft ?? d }, set: { draft = $0 })
        VStack(alignment: .leading, spacing: 16) {
            Divider()
            Text("この内容で入れます").font(.title2.bold())

            // 大きな字の確かめ
            VStack(alignment: .leading, spacing: 10) {
                Text(JP.dayTitle(binding.wrappedValue.start)).font(.title.bold())
                Text(binding.wrappedValue.allDay ? "終日"
                     : "\(JP.time.string(from: binding.wrappedValue.start)) 〜 \(JP.time.string(from: binding.wrappedValue.end))")
                    .font(.largeTitle.bold().monospacedDigit())
                    .foregroundStyle(guessWhy != nil ? Color.orange : Color.primary)
                    .accessibilityIdentifier("draftTime")
                // 当てた時刻は目立たせ、その場で30分ずつ動かせる(カレンダーでドラッグしても動かせる)
                if let why = guessWhy, !binding.wrappedValue.allDay {
                    Label("時刻はおすすめで入れました(\(why))。違えば下のボタンで動かせます", systemImage: "clock.badge.questionmark")
                        .font(.headline).foregroundStyle(.orange)
                        .accessibilityIdentifier("guessWhy")
                    HStack(spacing: 12) {
                        ForEach([-60, -30, 30, 60], id: \.self) { mins in
                            Button(mins > 0 ? "+\(mins)分" : "\(mins)分") {
                                let sec = TimeInterval(mins * 60)
                                binding.wrappedValue.start.addTimeInterval(sec)
                                binding.wrappedValue.end.addTimeInterval(sec)
                            }
                            .buttonStyle(.bordered).font(.title3.monospacedDigit())
                        }
                    }
                }
                Text(binding.wrappedValue.title).font(.largeTitle.weight(.semibold))
                if !binding.wrappedValue.location.isEmpty {
                    Label(binding.wrappedValue.location, systemImage: "mappin.and.ellipse").font(.title2)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding()
            .background(Color.accentColor.opacity(0.12), in: RoundedRectangle(cornerRadius: 16))

            Text(usedAI ? "端末の中の AI で読み取りました" : "決まりで読み取りました")
                .font(.footnote).foregroundStyle(.secondary)

            // 直すところ
            GroupBox("直す") {
                VStack(alignment: .leading, spacing: 12) {
                    TextField("名前", text: binding.title).font(.title3).textFieldStyle(.roundedBorder)
                    TextField("場所(なくてよい)", text: binding.location).font(.title3).textFieldStyle(.roundedBorder)
                    Toggle("終日", isOn: binding.allDay).font(.title3)
                    if binding.wrappedValue.allDay {
                        DatePicker("日にち", selection: binding.start, displayedComponents: .date).font(.title3)
                    } else {
                        DatePicker("始まり", selection: Binding(
                            get: { binding.wrappedValue.start },
                            set: { new in
                                let len = binding.wrappedValue.end.timeIntervalSince(binding.wrappedValue.start)
                                binding.wrappedValue.start = new
                                binding.wrappedValue.end = new.addingTimeInterval(max(len, 900))
                            })).font(.title3)
                        DatePicker("終わり", selection: binding.end, in: binding.wrappedValue.start...).font(.title3)
                    }
                    Picker("入れるカレンダー", selection: $calendarID) {
                        ForEach(store.writableCalendars, id: \.calendarIdentifier) { c in
                            Text(c.title).tag(c.calendarIdentifier)
                        }
                    }
                    .font(.title3)
                    if store.familyCalendar == nil { FamilyMissingNote() }
                }
            }

            Button {
                save(binding.wrappedValue)
            } label: {
                Text("この内容で入れる").font(.title.bold()).frame(maxWidth: .infinity, minHeight: 56)
            }
            .buttonStyle(.borderedProminent)
        }
    }

    private func read() {
        let t = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !t.isEmpty else { return }
        focused = false
        reading = true
        Task {
            let (d, ai) = await EventParser.parseSmart(t, baseDay: selDay)
            // 時刻の数字がない時も終日にしない:「ランチの後」はその日のランチの予定の後、言葉の時間帯、なければ空いている枠に1時間(2026-12-18 Taku)
            let items = store.events(on: d.start).map {
                DayItem(title: $0.title, location: $0.location ?? "", start: $0.start, end: $0.end,
                        allDay: $0.allDay, calendarID: $0.calendarID)
            }
            let g = TimeGuess.place(d, text: t, dayItems: items)
            var out = g.draft
            guessWhy = g.why
            // 終日で日にちしかない時は、その日の 0時〜翌0時(「終日」と言った時だけ)
            if out.allDay {
                out.start = JP.cal.startOfDay(for: out.start)
                out.end = JP.cal.date(byAdding: .day, value: 1, to: out.start)!
            }
            draft = out
            usedAI = ai
            // 「ランチの後」で基準にした予定があれば、その予定と同じカレンダー(書けるものだけ)
            if let id = g.calendarID, store.writableCalendars.contains(where: { $0.calendarIdentifier == id }) {
                calendarID = id
            } else {
                calendarID = pickCalendar(for: t)?.calendarIdentifier ?? store.writableCalendars.first?.calendarIdentifier ?? ""
            }
            reading = false
            #if DEBUG
            // 試し用(シミュレータだけ・押す道具の代わり): `-debugAutoSave 1` で、読み取ったら2秒後にそのまま入れる
            if UserDefaults.standard.bool(forKey: "debugAutoSave") {
                try? await Task.sleep(for: .seconds(2))
                save(out)
            }
            #endif
        }
    }

    /// 旅行・お出かけはファミリー、ほかは自分のカレンダー(2026-12-03 Taku)
    private func pickCalendar(for text: String) -> EKCalendar? {
        let family = ["旅行", "お出かけ", "おでかけ", "旅", "家族", "ファミリー"].contains { text.contains($0) }
        return (family ? store.familyCalendar : nil) ?? store.ownCalendar
    }

    private func save(_ d: Draft) {
        guard let cal = store.calendar(id: calendarID) ?? store.ownCalendar else {
            error = "入れるカレンダーが見つかりません"
            return
        }
        var d = d
        if d.title.trimmingCharacters(in: .whitespaces).isEmpty { d.title = "予定" }
        if d.allDay {
            d.start = JP.cal.startOfDay(for: d.start)
            d.end = JP.cal.date(byAdding: .day, value: 1, to: d.start)!
        }
        do {
            try store.add(d, calendar: cal)
            dismiss()
        } catch {
            self.error = error.localizedDescription
        }
    }
}

/// 「ファミリー」が iPhone のカレンダーにない時の直し方(2026-12-05)。
/// アプリは iPhone のカレンダー(EventKit)を読むので、Google の共有カレンダーは、Google の「同期するカレンダー」で
/// チェックを入れないと iPhone に来ない(Safari 版は Google から直接読んでいたので見えていた)。
/// アプリの中で Google にログインする形は Google がアプリ内の画面でのログインを止めているため使わず、iPhone 側をそろえる
struct FamilyMissingNote: View {
    @EnvironmentObject var store: CalendarStore
    @State private var checking = false
    static let syncURL = URL(string: "https://calendar.google.com/calendar/syncselect")!

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            Label("「ファミリー」のカレンダーが、この iPhone に入っていません", systemImage: "exclamationmark.triangle.fill")
                .font(.title3.bold()).foregroundStyle(.orange)
            Text("直し方(1回だけ):\n① 下のボタンで Google の「同期するカレンダー」を開く(ふだんの Google のアカウントで)\n② 「ファミリー」にチェックを入れて「保存」\n③ このアプリに戻って「もう一度さがす」(出るまで数分かかることがあります)")
                .font(.body).fixedSize(horizontal: false, vertical: true)
            Button {
                UIApplication.shared.open(Self.syncURL)
            } label: {
                Label("Google の同期の設定を開く", systemImage: "safari").font(.title3.bold()).frame(maxWidth: .infinity, minHeight: 48)
            }
            .buttonStyle(.borderedProminent)
            Button {
                checking = true
                store.ek.refreshSourcesIfNecessary()
                Task {
                    try? await Task.sleep(for: .seconds(3))
                    await store.refresh()
                    checking = false
                }
            } label: {
                Text(checking ? "さがしています…" : "もう一度さがす").font(.title3).frame(maxWidth: .infinity, minHeight: 44)
            }
            .buttonStyle(.bordered).disabled(checking)
        }
        .padding(12)
        .background(Color.orange.opacity(0.12), in: RoundedRectangle(cornerRadius: 12))
    }
}
