import SwiftUI

/// 日常: 今日・明日・この先1週間の予定(大きな字)
struct DailyView: View {
    @EnvironmentObject var store: CalendarStore
    @EnvironmentObject var router: Router
    @Environment(\.scenePhase) private var phase
    @Binding var showSettings: Bool

    private var days: [Date] {
        let t = JP.cal.startOfDay(for: Date())
        return (0..<8).compactMap { JP.cal.date(byAdding: .day, value: $0, to: t) }
    }

    var body: some View {
        Group {
            if store.authorized {
                ScrollViewReader { proxy in
                    List {
                        ForEach(Array(days.enumerated()), id: \.offset) { i, day in
                            let evs = store.events(on: day)
                            if i < 2 || !evs.isEmpty {
                                Section {
                                    if evs.isEmpty {
                                        Text("予定はありません").font(.title3).foregroundStyle(.secondary)
                                    }
                                    ForEach(evs) { EventRow(ev: $0) }
                                } header: {
                                    Text(JP.dayTitle(day))
                                        .font(i == 0 ? .title.bold() : .title2.bold())
                                        .foregroundStyle(.primary)
                                        .textCase(nil)
                                }
                                .id(i)
                            }
                        }
                    }
                    .listStyle(.insetGrouped)
                    .id(store.version)
                    .onChange(of: router.focusTomorrow) { _, v in
                        if v { withAnimation { proxy.scrollTo(1, anchor: .top) }; router.focusTomorrow = false }
                    }
                }
                .refreshable { await store.refresh() }
                .onAppear(perform: markSeen)
                .onChange(of: phase) { _, p in if p == .active { markSeen() } }
            } else {
                NeedCalendarView()
            }
        }
        .navigationTitle("日常")
        .toolbar { TopButtons(showSettings: $showSettings) }
    }

    private func markSeen() {
        if phase == .active && router.tab == .daily { Notifier.markSeenToday() }
    }
}
