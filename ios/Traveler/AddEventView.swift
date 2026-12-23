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
    // 場所さがし(2026-12-23)
    @State private var finding = false
    @State private var answer: PlaceAnswer?
    @State private var picked: FoundPlace?
    @State private var findTask: Task<Void, Never>?
    @State private var searched = ""
    @State private var saving = false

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
                            .buttonStyle(.borderedProminent).tint(.red).disabled(saving)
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
        // 「直す」で場所や名前を変えたら、少し待って探し直す
        .onChange(of: searchKey) { _, k in
            guard draft != nil, !reading, k != searched else { return }
            findPlace(wait: 0.9)
        }
        // 打っている間はカレンダーを小さく(キーボードで上が狭くなるため)、終わったら元の大きさへ
        .onChange(of: focused) { _, f in
            withAnimation(.spring(response: 0.3, dampingFraction: 0.85)) {
                if f { panelBeforeTyping = panel; panel = .small }
                else if let p = panelBeforeTyping { panel = p; panelBeforeTyping = nil }
            }
        }
        .onDisappear { speech.stop(); findTask?.cancel() }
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
                calendarBadge
                Text(binding.wrappedValue.title).font(.largeTitle.weight(.semibold))
                placeSection(binding.wrappedValue)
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
            .buttonStyle(.borderedProminent).disabled(saving)
        }
    }

    // MARK: - 入れ先の札(タップで 個人 ⇔ ファミリー)

    private var isFamily: Bool { !calendarID.isEmpty && calendarID == store.familyCalendar?.calendarIdentifier }

    @ViewBuilder
    private var calendarBadge: some View {
        let own = store.ownCalendar, fam = store.familyCalendar
        let name = isFamily ? "ファミリー" : calendarID == own?.calendarIdentifier ? "個人" : store.calendar(id: calendarID)?.title ?? "カレンダー"
        let next = isFamily ? own : fam
        Button {
            if let next { calendarID = next.calendarIdentifier }
        } label: {
            HStack(spacing: 6) {
                Text(name)
                if next != nil { Image(systemName: "arrow.left.arrow.right") }
            }
            .font(.title3.bold()).foregroundStyle(.white)
            .padding(.horizontal, 14).frame(minHeight: 44)
            .background(isFamily ? Color(red: 0.18, green: 0.62, blue: 0.27) : Color(red: 0.10, green: 0.45, blue: 0.91), in: Capsule())
        }
        .buttonStyle(.plain).disabled(next == nil)
        .accessibilityIdentifier("calBadge")
        .accessibilityHint("押すと個人とファミリーが切り替わります")
        if fam == nil {
            Text("「ファミリー」がこの iPhone にないので、個人に入れます(直し方は下)")
                .font(.headline).foregroundStyle(.orange).fixedSize(horizontal: false, vertical: true)
        }
    }

    // MARK: - 場所(正式な名前・住所・候補)

    private var searchKey: String { draft.map { $0.location.isEmpty ? "t:" + $0.title : "p:" + $0.location } ?? "" }
    private func query(_ d: Draft) -> String { d.location.isEmpty ? d.title : d.location }

    @ViewBuilder
    private func placeSection(_ d: Draft) -> some View {
        if let p = picked {
            Label {
                VStack(alignment: .leading, spacing: 2) {
                    Text(p.name).font(.title2.bold())
                    Text(p.addr).font(.title3).foregroundStyle(.secondary).accessibilityIdentifier("placeAddr")
                }
            } icon: { Image(systemName: "mappin.and.ellipse").font(.title2) }
        } else if !d.location.isEmpty {
            Label(d.location, systemImage: "mappin.and.ellipse").font(.title2)
        }
        if finding {
            HStack { ProgressView(); Text("場所を探しています…").font(.title3) }
        } else if answer?.skipped != true {
            let list = answer?.list ?? []
            if picked == nil {
                Text(!list.isEmpty ? "どこですか?(押して選ぶ)" : answer == nil ? "場所を探せませんでした(電波を確かめてください)" : "場所が見つかりませんでした")
                    .font(.headline).foregroundStyle(.orange).accessibilityIdentifier("placeState")
            }
            if picked == nil || list.count > 1 {
                ForEach(Array(list.enumerated()), id: \.offset) { _, p in
                    Button { picked = p } label: {
                        HStack {
                            VStack(alignment: .leading, spacing: 2) {
                                Text(p.name).font(.headline).foregroundStyle(Color.primary)
                                Text([p.addr, p.km.map { String(format: "%.1fkm", $0) } ?? ""].filter { !$0.isEmpty }.joined(separator: "・"))
                                    .font(.subheadline).foregroundStyle(.secondary)
                            }
                            Spacer()
                            if p == picked { Image(systemName: "checkmark.circle.fill") }
                        }
                        .multilineTextAlignment(.leading)
                        .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
                    }
                    .buttonStyle(.bordered).buttonBorderShape(.roundedRectangle(radius: 12))
                }
            }
            if picked == nil {
                Button { UIApplication.shared.open(PlaceFinder.mapURL(query(d))) } label: {
                    Label("Google マップで探す", systemImage: "magnifyingglass").font(.title3.bold()).frame(maxWidth: .infinity, minHeight: 44)
                }
                .buttonStyle(.bordered)
            }
        }
    }

    private func findPlace(wait: Double = 0) {
        findTask?.cancel()
        picked = nil; answer = nil
        guard let d = draft else { finding = false; return }
        searched = searchKey; finding = true
        findTask = Task {
            if wait > 0 { try? await Task.sleep(for: .seconds(wait)) }
            if Task.isCancelled { return }
            let a = await PlaceFinder.find(query(d), day: d.start, fromTitle: d.location.isEmpty)
            if Task.isCancelled { return }
            answer = a
            if a?.state == .one { picked = a?.list.first }
            finding = false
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
            // 「ランチの後」で基準にした予定があれば、その予定と同じカレンダー(書けるものだけ)。「個人」などと言った時は言った通りに
            if !EventParser.wantsMine(t), let id = g.calendarID, store.writableCalendars.contains(where: { $0.calendarIdentifier == id }) {
                calendarID = id
            } else {
                calendarID = pickCalendar(for: t)?.calendarIdentifier ?? store.writableCalendars.first?.calendarIdentifier ?? ""
            }
            findPlace()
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

    /// 基本はファミリー。「個人」「自分」「僕だけ」などと言った時だけ個人(2026-12-23 Taku。前は旅行・お出かけだけファミリー)
    private func pickCalendar(for text: String) -> EKCalendar? {
        (EventParser.wantsMine(text) ? nil : store.familyCalendar) ?? store.ownCalendar
    }

    /// 場所を探している途中なら少し待ってから入れる(住所のないまま入れない。長くても6秒)
    private func save(_ d: Draft) {
        guard !saving else { return }
        saving = true
        Task {
            for _ in 0..<30 where finding { try? await Task.sleep(for: .milliseconds(200)) }
            var x = draft ?? d
            if let p = picked { x.location = p.location; x.pin = (p.lat, p.lng) }
            saveNow(x)
            saving = false
        }
    }

    private func saveNow(_ d: Draft) {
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
