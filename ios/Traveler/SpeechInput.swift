import Foundation
import Speech
import AVFoundation
import Combine

/// 予定を声で入れる(2026-12-11 Taku「予定を入れる赤いボタン・音声入力と打ち込みの両方」)。
/// 押すと聞き始め、話した言葉をそのまま欄に出す。もう一度押す・2秒だまる・1分たつ、で止める。
/// できれば端末の中だけで聞き取る(声を外に送らない)。端末が対応していない時だけ Apple の聞き取りを使う
@MainActor
final class SpeechInput: ObservableObject {
    @Published var listening = false
    @Published var text = ""
    @Published var problem: String?

    private let recognizer = SFSpeechRecognizer(locale: Locale(identifier: "ja-JP"))
    private let engine = AVAudioEngine()
    private var request: SFSpeechAudioBufferRecognitionRequest?
    private var task: SFSpeechRecognitionTask?
    private var silence: Task<Void, Never>?
    private var limit: Task<Void, Never>?
    /// 止まった時に呼ぶ(聞き取れた言葉)
    var onFinish: ((String) -> Void)?

    func toggle() {
        if listening { stop() } else { Task { await start() } }
    }

    func start() async {
        problem = nil
        guard await Self.allowed() else {
            problem = "マイクと音声の聞き取りの許可がありません。iPhone の「設定 → アプリ → TakuVLOG Traveler」でオンにしてください(下の欄に打っても入れられます)"
            return
        }
        guard let recognizer, recognizer.isAvailable else {
            problem = "いま声の聞き取りが使えません(下の欄に打つか、キーボードのマイクで話してください)"
            return
        }
        text = ""
        do {
            let session = AVAudioSession.sharedInstance()
            try session.setCategory(.record, mode: .measurement, options: .duckOthers)
            try session.setActive(true, options: .notifyOthersOnDeactivation)
            let req = SFSpeechAudioBufferRecognitionRequest()
            req.shouldReportPartialResults = true
            if recognizer.supportsOnDeviceRecognition { req.requiresOnDeviceRecognition = true }
            req.contextualStrings = ["歯医者", "明日", "あさって", "午後", "ファミリー", "たまプラーザ", "あざみ野"]
            request = req
            let input = engine.inputNode
            input.removeTap(onBus: 0)
            input.installTap(onBus: 0, bufferSize: 1024, format: input.outputFormat(forBus: 0)) { [weak req] buf, _ in
                req?.append(buf)
            }
            engine.prepare()
            try engine.start()
            listening = true
            task = recognizer.recognitionTask(with: req) { [weak self] result, error in
                Task { @MainActor in
                    guard let self, self.listening else { return }
                    if let result {
                        self.text = result.bestTranscription.formattedString
                        self.waitSilence()
                        if result.isFinal { self.stop() }
                    } else if error != nil {
                        self.stop()
                    }
                }
            }
            limit = Task { [weak self] in
                try? await Task.sleep(for: .seconds(60))
                if !Task.isCancelled { self?.stop() }
            }
        } catch {
            problem = "マイクを使えませんでした(\(error.localizedDescription))"
            cleanUp()
        }
    }

    /// 2秒だまったら止める(話し終わったら押さなくても進む)
    private func waitSilence() {
        silence?.cancel()
        silence = Task { [weak self] in
            try? await Task.sleep(for: .seconds(2))
            if !Task.isCancelled { self?.stop() }
        }
    }

    func stop() {
        guard listening else { return }
        listening = false
        request?.endAudio()
        cleanUp()
        let t = text.trimmingCharacters(in: .whitespacesAndNewlines)
        if !t.isEmpty { onFinish?(t) }
    }

    private func cleanUp() {
        silence?.cancel(); limit?.cancel()
        if engine.isRunning { engine.stop() }
        engine.inputNode.removeTap(onBus: 0)
        task?.cancel()
        task = nil
        request = nil
        try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
    }

    private static func allowed() async -> Bool {
        let speech: Bool = await withCheckedContinuation { c in
            SFSpeechRecognizer.requestAuthorization { c.resume(returning: $0 == .authorized) }
        }
        guard speech else { return false }
        return await AVAudioApplication.requestRecordPermission()
    }
}

/// 日常の画面(ページ)の「🎤 話して入れる」から呼ばれる(2026-12-25)。聞き取りは上の SpeechInput のまま。
/// 言葉がなくても・許可がなくても、必ず1回だけ {text, problem} を返す(ページが黙って止まらないように)
@MainActor
final class PageVoice {
    static let shared = PageVoice()
    typealias Reply = @MainActor @Sendable (Any?, String?) -> Void
    private let voice = SpeechInput()
    private var reply: Reply?
    private var watch: AnyCancellable?
    private var starting: Task<Void, Never>?
    private var turn = 0   // 何回目の頼みか。止めた後に遅れて始まった分を見分ける

    func listen(_ done: @escaping Reply) {
        guard reply == nil else { done(nil, "busy"); return }
        reply = done
        turn += 1
        let mine = turn, before = starting
        starting = Task {
            await before?.value          // 前の許可の窓がまだ出ていたら、それが済んでから
            guard mine == turn, reply != nil else { return }
            voice.text = ""
            await voice.start()
            guard mine == turn, reply != nil else { voice.stop(); return }   // 許可の窓の間に止めた時は、聞き始めない
            watch = voice.$listening.first { !$0 }.sink { [weak self] _ in
                Task { @MainActor in if self?.turn == mine { self?.finish() } }
            }
        }
    }

    /// 聞いている途中なら、そこまでの言葉を返す。まだ許可の窓が出ている間なら、待たずにすぐ空で返す
    func stop() {
        guard reply != nil else { return }
        if voice.listening { voice.stop() } else { voice.text = ""; voice.problem = nil; finish() }
    }

    private func finish() {
        guard let done = reply else { return }
        reply = nil
        watch = nil
        done(["text": voice.text.trimmingCharacters(in: .whitespacesAndNewlines), "problem": voice.problem ?? ""], nil)
    }
}
