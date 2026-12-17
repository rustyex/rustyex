import AVFoundation
import FluidAudio
import Foundation

// Reads 16 kHz mono signed 16-bit little-endian PCM from stdin.
// Writes JSON lines {start,end,text,final} to stdout. Times are seconds of audio.

setvbuf(stdout, nil, _IOLBF, 0)

final class State: @unchecked Sendable {
    private let lock = NSLock()
    private var samplesRead = 0
    private var utteranceStart: Double? = nil
    private var lastPartial = ""
    func addSamples(_ n: Int) { lock.lock(); samplesRead += n; lock.unlock() }
    var now: Double { lock.lock(); defer { lock.unlock() }; return Double(samplesRead) / 16000.0 }
    func partial(_ text: String) -> (Double, Double)? {
        lock.lock(); defer { lock.unlock() }
        let t = Double(samplesRead) / 16000.0
        if text == lastPartial { return nil }
        lastPartial = text
        if utteranceStart == nil { utteranceStart = t }
        return (utteranceStart!, t)
    }
    func final() -> (Double, Double) {
        lock.lock(); defer { lock.unlock() }
        let t = Double(samplesRead) / 16000.0
        let s = utteranceStart ?? t
        utteranceStart = nil
        lastPartial = ""
        return (s, t)
    }
}

func emit(start: Double, end: Double, text: String, final: Bool) {
    let obj: [String: Any] = [
        "start": (start * 100).rounded() / 100,
        "end": (end * 100).rounded() / 100,
        "text": text,
        "final": final,
    ]
    if let data = try? JSONSerialization.data(withJSONObject: obj, options: [.sortedKeys]),
        let s = String(data: data, encoding: .utf8)
    {
        print(s)
    }
}

func log(_ s: String) { FileHandle.standardError.write(Data((s + "\n").utf8)) }

let state = State()
let manager = StreamingEouAsrManager(chunkSize: .ms160, eouDebounceMs: 800)
let loadStart = Date()
try await manager.loadModels()
log("models loaded in \(String(format: "%.2f", Date().timeIntervalSince(loadStart))) s")

await manager.setPartialCallback { text in
    let t = text.trimmingCharacters(in: .whitespaces)
    if t.isEmpty { return }
    if let (s, e) = state.partial(t) { emit(start: s, end: e, text: t, final: false) }
}
await manager.setEouCallback { text in
    let t = text.trimmingCharacters(in: .whitespaces)
    let (s, e) = state.final()
    if !t.isEmpty { emit(start: s, end: e, text: t, final: true) }
}

let format = AVAudioFormat(commonFormat: .pcmFormatFloat32, sampleRate: 16000, channels: 1, interleaved: false)!
let chunkBytes = 3200 * 2  // 200 ms
var pending = Data()
let stdin = FileHandle.standardInput

func feed(_ bytes: Data) async throws {
    let n = bytes.count / 2
    guard n > 0,
        let buf = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: AVAudioFrameCount(n))
    else { return }
    buf.frameLength = AVAudioFrameCount(n)
    let dst = buf.floatChannelData![0]
    bytes.withUnsafeBytes { raw in
        let src = raw.bindMemory(to: Int16.self)
        for i in 0..<n { dst[i] = Float(Int16(littleEndian: src[i])) / 32768.0 }
    }
    state.addSamples(n)
    _ = try await manager.process(audioBuffer: buf)
}

while true {
    let d = stdin.readData(ofLength: chunkBytes)
    if d.isEmpty { break }
    pending.append(d)
    while pending.count >= chunkBytes {
        try await feed(pending.prefix(chunkBytes))
        pending.removeFirst(chunkBytes)
    }
}
if pending.count >= 2 { try await feed(pending.prefix(pending.count & ~1)) }
let tail = try await manager.finish()
let t = tail.trimmingCharacters(in: .whitespaces)
if !t.isEmpty {
    let (s, e) = state.final()
    emit(start: s, end: e, text: t, final: true)
}
