import SwiftUI

/// 月: 大きな字の月カレンダー。日付を押すとその日の予定
struct MonthView: View {
    @EnvironmentObject var store: CalendarStore
    @Binding var showSettings: Bool
    @State private var month = JP.cal.date(from: JP.cal.dateComponents([.year, .month], from: Date()))!
    @State private var picked: Date?

    private let weekdays = ["日", "月", "火", "水", "木", "金", "土"]

    private var cells: [Date?] {
        let cal = JP.cal
        let lead = cal.component(.weekday, from: month) - 1
        let count = cal.range(of: .day, in: .month, for: month)!.count
        var a: [Date?] = Array(repeating: nil, count: lead)
        a += (0..<count).map { cal.date(byAdding: .day, value: $0, to: month) }
        while a.count % 7 != 0 { a.append(nil) }
        return a
    }

    var body: some View {
        Group {
            if store.authorized {
                ScrollView {
                    VStack(spacing: 12) {
                        HStack {
                            Button { shift(-1) } label: { Image(systemName: "chevron.left").font(.title.bold()) }
                            Spacer()
                            Text(JP.month.string(from: month)).font(.largeTitle.bold())
                            Spacer()
                            Button { shift(1) } label: { Image(systemName: "chevron.right").font(.title.bold()) }
                        }
                        .padding(.horizontal)
                        Button("今月に戻る") {
                            month = JP.cal.date(from: JP.cal.dateComponents([.year, .month], from: Date()))!
                        }
                        .font(.title3)

                        let evs = monthEvents()
                        LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 4), count: 7), spacing: 4) {
                            ForEach(0..<7, id: \.self) { i in
                                Text(weekdays[i]).font(.title3.bold())
                                    .foregroundStyle(i == 0 ? .red : (i == 6 ? .blue : .primary))
                            }
                            ForEach(Array(cells.enumerated()), id: \.offset) { i, day in
                                if let day {
                                    DayCell(day: day, evs: evs[JP.cal.startOfDay(for: day)] ?? [], col: i % 7)
                                        .onTapGesture { picked = day }
                                } else {
                                    Color.clear.frame(minHeight: 84)
                                }
                            }
                        }
                        .padding(.horizontal, 6)
                    }
                    .padding(.vertical)
                    .id(store.version)
                }
                .gesture(DragGesture(minimumDistance: 40).onEnded { v in
                    if v.translation.width < -60 { shift(1) } else if v.translation.width > 60 { shift(-1) }
                })
            } else {
                NeedCalendarView()
            }
        }
        .navigationTitle("月")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar { TopButtons(showSettings: $showSettings) }
        .sheet(item: Binding(get: { picked.map { PickedDay(date: $0) } }, set: { picked = $0?.date })) { p in
            NavigationStack {
                List {
                    let evs = store.events(on: p.date)
                    if evs.isEmpty { Text("予定はありません").font(.title3).foregroundStyle(.secondary) }
                    ForEach(evs) { EventRow(ev: $0) }
                }
                .navigationTitle(JP.dayTitle(p.date))
                .toolbar {
                    ToolbarItem(placement: .topBarTrailing) {
                        Button("閉じる") { picked = nil }.font(.title3)
                    }
                }
            }
            .presentationDetents([.medium, .large])
        }
    }

    private func shift(_ n: Int) {
        withAnimation { month = JP.cal.date(byAdding: .month, value: n, to: month)! }
    }

    private func monthEvents() -> [Date: [Ev]] {
        let end = JP.cal.date(byAdding: .month, value: 1, to: month)!
        var out: [Date: [Ev]] = [:]
        for e in store.events(from: month, to: end) {
            // 何日にもまたがる予定は、その日ごとに入れる
            var d = JP.cal.startOfDay(for: max(e.start, month))
            let last = e.end.addingTimeInterval(-1)
            while d <= last && d < end {
                out[d, default: []].append(e)
                d = JP.cal.date(byAdding: .day, value: 1, to: d)!
            }
        }
        return out
    }
}

private struct PickedDay: Identifiable {
    let date: Date
    var id: Date { date }
}

private struct DayCell: View {
    let day: Date
    let evs: [Ev]
    let col: Int

    var body: some View {
        let isToday = JP.cal.isDateInToday(day)
        VStack(alignment: .leading, spacing: 2) {
            Text("\(JP.cal.component(.day, from: day))")
                .font(.title2.bold().monospacedDigit())
                .foregroundStyle(isToday ? .white : (col == 0 ? .red : (col == 6 ? .blue : .primary)))
                .frame(width: 38, height: 34)
                .background(isToday ? Circle().fill(Color.accentColor) : nil)
            ForEach(evs.prefix(2)) { e in
                Text(e.title)
                    .font(.caption.weight(.semibold))
                    .lineLimit(1)
                    .padding(.horizontal, 3)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .background(e.color.opacity(0.25), in: RoundedRectangle(cornerRadius: 4))
            }
            if evs.count > 2 { Text("ほか\(evs.count - 2)").font(.caption2.bold()).foregroundStyle(.secondary) }
            Spacer(minLength: 0)
        }
        .frame(maxWidth: .infinity, minHeight: 84, alignment: .topLeading)
        .padding(3)
        .background(Color(.secondarySystemBackground), in: RoundedRectangle(cornerRadius: 8))
        .contentShape(Rectangle())
    }
}
