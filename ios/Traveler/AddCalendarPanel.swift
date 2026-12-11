import SwiftUI

/// 「予定を入れる」の下半分のカレンダー(2026-12-11 Taku)。予定を見ながら入れられるように。
/// - 上のつまみを上下にスワイプすると、小・半分・大の3段で大きさが変わる(指を離すと近い段にそろう)
/// - 月は左右のスワイプか ◀ ▶ で変わる。日をタップすると、その日の予定が下に出て、入れる日もその日になる
/// - 読み取った予定は、その日の一覧の一番上に赤で「これから入れる」と出る(重なりが見える)
struct AddCalendarPanel: View {
    @EnvironmentObject var store: CalendarStore
    @Binding var day: Date
    /// これから入れる予定(読み取った後だけ)
    var draft: Draft?
    /// 全体の高さ(この中で 小・半分・大 を決める)
    let total: CGFloat
    @Binding var size: PanelSize

    @State private var month = JP.cal.startOfMonth(Date())
    @State private var dragH: CGFloat?
    @State private var swipeX: CGFloat = 0

    enum PanelSize: CaseIterable { case small, half, large
        var ratio: CGFloat { switch self { case .small: 0.2; case .half: 0.5; case .large: 0.85 } }
    }

    private var height: CGFloat { dragH ?? total * size.ratio }

    var body: some View {
        VStack(spacing: 0) {
            handle
            ScrollView {
                VStack(spacing: 10) {
                    header
                    grid
                    dayList
                }
                .padding(.horizontal, 14)
                .padding(.bottom, 20)
            }
            .scrollDisabled(size == .small && dragH == nil)
        }
        .frame(height: max(height, 90), alignment: .top)
        .frame(maxWidth: .infinity)
        .background(Color(.systemBackground))
        .clipShape(UnevenRoundedRectangle(topLeadingRadius: 20, topTrailingRadius: 20))
        .shadow(color: .black.opacity(0.18), radius: 8, y: -2)
        .onAppear { month = JP.cal.startOfMonth(day) }
        .onChange(of: day) { _, d in
            let m = JP.cal.startOfMonth(d)
            if m != month { withAnimation(.easeOut(duration: 0.2)) { month = m } }
        }
        .accessibilityIdentifier("calPanel")
    }

    // つまみ(ここを上下にスワイプ)
    private var handle: some View {
        VStack(spacing: 4) {
            Capsule().fill(Color.secondary.opacity(0.5)).frame(width: 54, height: 6)
            Text(size == .small ? "上にスワイプでカレンダー" : "上下にスワイプで大きさを変える")
                .font(.caption).foregroundStyle(.secondary)
        }
        .frame(maxWidth: .infinity, minHeight: 40)
        .contentShape(Rectangle())
        .gesture(
            DragGesture(minimumDistance: 4, coordinateSpace: .global)
                .onChanged { g in
                    let base = total * size.ratio
                    dragH = min(max(base - g.translation.height, total * 0.12), total * 0.92)
                }
                .onEnded { g in
                    let h = (dragH ?? total * size.ratio) - g.predictedEndTranslation.height * 0.25 + g.translation.height * 0.25
                    let next = PanelSize.allCases.min { abs($0.ratio * total - h) < abs($1.ratio * total - h) } ?? .half
                    withAnimation(.spring(response: 0.3, dampingFraction: 0.85)) { size = next; dragH = nil }
                }
        )
        .onTapGesture {
            // タップでも 小 → 半分 → 大 → 小 と回る(スワイプが苦手な時に)
            withAnimation(.spring(response: 0.3, dampingFraction: 0.85)) {
                size = size == .small ? .half : size == .half ? .large : .small
            }
        }
        .accessibilityIdentifier("calHandle")
    }

    private var header: some View {
        HStack {
            Button { moveMonth(-1) } label: { Image(systemName: "chevron.left").font(.title2.bold()).frame(width: 44, height: 44) }
            Spacer()
            Text(JP.month.string(from: month)).font(.title2.bold())
            Spacer()
            Button("今日") { day = JP.cal.startOfDay(for: Date()) }.font(.title3).buttonStyle(.bordered)
            Button { moveMonth(1) } label: { Image(systemName: "chevron.right").font(.title2.bold()).frame(width: 44, height: 44) }
        }
    }

    private func moveMonth(_ n: Int) {
        withAnimation(.easeOut(duration: 0.2)) { month = JP.cal.date(byAdding: .month, value: n, to: month)! }
    }

    // 月の表(予定の数だけ点。選んだ日は赤い丸、これから入れる日は赤い枠)
    private var grid: some View {
        let cols = Array(repeating: GridItem(.flexible(), spacing: 2), count: 7)
        let days = monthDays()
        let evs = monthEvents()
        let today = JP.cal.startOfDay(for: Date())
        let draftDay = draft.map { JP.cal.startOfDay(for: $0.start) }
        return VStack(spacing: 4) {
            HStack(spacing: 2) {
                ForEach(Array("日月火水木金土").indices, id: \.self) { i in
                    Text(String(Array("日月火水木金土")[i])).font(.callout.bold())
                        .foregroundStyle(i == 0 ? .red : i == 6 ? .blue : .secondary)
                        .frame(maxWidth: .infinity)
                }
            }
            LazyVGrid(columns: cols, spacing: 2) {
                ForEach(days.indices, id: \.self) { i in
                    if let d = days[i] {
                        let sel = JP.cal.isDate(d, inSameDayAs: day)
                        let n = evs[d] ?? []
                        Button { day = d } label: {
                            VStack(spacing: 2) {
                                Text("\(JP.cal.component(.day, from: d))")
                                    .font(.title3.weight(sel || d == today ? .bold : .regular).monospacedDigit())
                                    .foregroundStyle(sel ? .white : d == today ? .red : .primary)
                                    .frame(width: 34, height: 34)
                                    .background(Circle().fill(sel ? Color.red : .clear))
                                    .overlay(Circle().stroke(Color.red, lineWidth: draftDay == d && !sel ? 2.5 : 0))
                                HStack(spacing: 3) {
                                    ForEach(n.prefix(3).indices, id: \.self) { k in Circle().fill(n[k].color).frame(width: 6, height: 6) }
                                }
                                .frame(height: 7)
                            }
                            .frame(maxWidth: .infinity, minHeight: 44)
                            .contentShape(Rectangle())
                        }
                        .buttonStyle(.plain)
                        .accessibilityLabel("\(JP.dayLong.string(from: d)) 予定\(n.count)件")
                    } else {
                        Color.clear.frame(height: 44)
                    }
                }
            }
            .offset(x: swipeX)
            .gesture(
                DragGesture(minimumDistance: 24)
                    .onChanged { g in if abs(g.translation.width) > abs(g.translation.height) { swipeX = g.translation.width * 0.4 } }
                    .onEnded { g in
                        withAnimation(.easeOut(duration: 0.15)) { swipeX = 0 }
                        guard abs(g.translation.width) > 50, abs(g.translation.width) > abs(g.translation.height) else { return }
                        moveMonth(g.translation.width < 0 ? 1 : -1)
                    }
            )
        }
        .id(store.version)
    }

    // 選んだ日の予定
    private var dayList: some View {
        let list = store.events(on: day)
        let mine = draft.flatMap { JP.cal.isDate($0.start, inSameDayAs: day) ? $0 : nil }
        return VStack(alignment: .leading, spacing: 8) {
            Text(JP.dayTitle(day) + " の予定").font(.title3.bold()).padding(.top, 6)
            if let m = mine {
                row(time: m.allDay ? "終日" : JP.time.string(from: m.start), title: "＋ " + (m.title.isEmpty ? "予定" : m.title),
                    place: m.location.isEmpty ? nil : m.location, color: .red, note: "これから入れる")
            }
            if list.isEmpty && mine == nil {
                Text("予定はありません").font(.body).foregroundStyle(.secondary)
            }
            ForEach(list) { e in row(time: e.timeText, title: e.title, place: e.location, color: e.color, note: nil) }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .id(store.version)
    }

    private func row(time: String, title: String, place: String?, color: Color, note: String?) -> some View {
        HStack(alignment: .top, spacing: 10) {
            RoundedRectangle(cornerRadius: 2).fill(color).frame(width: 5)
            Text(time).font(.body.monospacedDigit().bold()).frame(width: 52, alignment: .leading)
            VStack(alignment: .leading, spacing: 2) {
                Text(title).font(.body.weight(.semibold)).foregroundStyle(note != nil ? .red : .primary)
                if let p = place { Text(p).font(.callout).foregroundStyle(.secondary) }
                if let n = note { Text(n).font(.caption.bold()).foregroundStyle(.red) }
            }
            Spacer(minLength: 0)
        }
        .padding(.vertical, 6).padding(.horizontal, 8)
        .background(note != nil ? Color.red.opacity(0.08) : Color(.secondarySystemBackground), in: RoundedRectangle(cornerRadius: 10))
    }

    private func monthDays() -> [Date?] {
        let first = month
        let lead = JP.cal.component(.weekday, from: first) - 1
        let count = JP.cal.range(of: .day, in: .month, for: first)?.count ?? 30
        var out: [Date?] = Array(repeating: nil, count: lead)
        for i in 0..<count { out.append(JP.cal.date(byAdding: .day, value: i, to: first)) }
        while out.count % 7 != 0 { out.append(nil) }
        return out
    }

    private func monthEvents() -> [Date: [Ev]] {
        let end = JP.cal.date(byAdding: .month, value: 1, to: month)!
        var out: [Date: [Ev]] = [:]
        for e in store.events(from: month, to: end) {
            // 何日もまたぐ予定は、またいだ日すべてに点
            var d = max(JP.cal.startOfDay(for: e.start), month)
            let last = e.allDay ? e.end.addingTimeInterval(-1) : e.end
            while d <= last && d < end {
                out[d, default: []].append(e)
                d = JP.cal.date(byAdding: .day, value: 1, to: d)!
            }
        }
        return out
    }
}

extension Calendar {
    func startOfMonth(_ d: Date) -> Date {
        date(from: dateComponents([.year, .month], from: d)) ?? startOfDay(for: d)
    }
}
