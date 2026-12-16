import AppKit
import CoreImage
import Foundation

struct EngineManifest: Codable {
    var schemaVersion: Int = 1
    var appVersion: String = "0.0.0"
    var entry: String = "server/index.js"
    var statusPath: String = "/api/controller/status"
    var fallbackStatusPath: String = "/api/state"
    var tvPath: String = "/tv"
    var remotePath: String = "/"

    static let `default` = EngineManifest()

    static func load(from engineDir: URL) -> EngineManifest {
        let manifestURL = engineDir.appendingPathComponent("engine.json")
        if let data = try? Data(contentsOf: manifestURL),
           let decoded = try? JSONDecoder().decode(EngineManifest.self, from: data) {
            return decoded
        }

        // Fallback: read version from package.json when pointing at a raw dev repo
        var manifest = EngineManifest.default
        let pkgURL = engineDir.appendingPathComponent("package.json")
        if let data = try? Data(contentsOf: pkgURL),
           let json = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
           let ver = json["version"] as? String {
            manifest.appVersion = ver
        }
        return manifest
    }
}

enum EngineSourceMode: String, Codable, CaseIterable, Identifiable {
    case bundled
    case custom

    var id: String { rawValue }

    var label: String {
        switch self {
        case .bundled: return "ในตัวแอป (Bundled)"
        case .custom: return "โฟลเดอร์ภายนอก (Custom)"
        }
    }
}

struct ControllerConfig: Codable, Equatable {
    var port: Int = 3456
    var autoOpenTv: Bool = true
    var autoStartOnLaunch: Bool = false
    var preventSleep: Bool = true
    var youtubeApiKey: String = ""
    var engineSourceMode: EngineSourceMode = .bundled
    var customEnginePath: String = ""
    var customEnvVars: String = ""

    static func parsedEnvVars(from raw: String) -> [String: String] {
        var result: [String: String] = [:]
        for line in raw.components(separatedBy: .newlines) {
            let trimmed = line.trimmingCharacters(in: .whitespacesAndNewlines)
            if trimmed.isEmpty || trimmed.hasPrefix("#") {
                continue
            }
            guard let eqIdx = trimmed.firstIndex(of: "=") else {
                continue
            }
            let key = String(trimmed[..<eqIdx]).trimmingCharacters(in: .whitespacesAndNewlines)
            let value = String(trimmed[trimmed.index(after: eqIdx)...]).trimmingCharacters(in: .whitespacesAndNewlines)
            if !key.isEmpty && !key.contains(" ") {
                result[key] = value
            }
        }
        return result
    }

    static func load(from fileURL: URL) -> ControllerConfig {
        guard let data = try? Data(contentsOf: fileURL),
              let decoded = try? JSONDecoder().decode(ControllerConfig.self, from: data) else {
            return ControllerConfig()
        }
        return decoded
    }

    func save(to fileURL: URL) throws {
        let dir = fileURL.deletingLastPathComponent()
        try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        let encoder = JSONEncoder()
        encoder.outputFormatting = [.prettyPrinted, .sortedKeys]
        let data = try encoder.encode(self)
        try data.write(to: fileURL, options: [.atomic])
        try? FileManager.default.setAttributes([.posixPermissions: 0o600], ofItemAtPath: fileURL.path)
    }
}

enum NetworkTab: String, CaseIterable, Identifiable {
    case lan
    case tailscale

    var id: String { rawValue }

    var label: String {
        switch self {
        case .lan: return "Wi-Fi (LAN)"
        case .tailscale: return "Tailscale"
        }
    }
}

enum ServerPhase: Equatable {
    case stopped
    case starting
    case running
    case stopping
    case failed(String)

    var isRunning: Bool {
        if case .running = self { return true }
        return false
    }

    var isBusy: Bool {
        switch self {
        case .starting, .stopping: return true
        default: return false
        }
    }

    var titleText: String {
        switch self {
        case .stopped: return "หยุดอยู่"
        case .starting: return "กำลังเริ่มเซิร์ฟเวอร์..."
        case .running: return "พร้อมใช้งาน"
        case .stopping: return "กำลังหยุดเซิร์ฟเวอร์..."
        case .failed: return "เกิดข้อผิดพลาด"
        }
    }
}

struct ControllerStatusSnapshot: Equatable {
    let appVersion: String?
    let port: Int
    let tvUrl: String
    let remoteUrl: String
    let lanUrl: String
    let tailscaleUrl: String?
    let activeUrl: String
    let tvConnected: Bool
    let queueCount: Int
    let nowPlayingTitle: String?
    let activeSlotTitle: String?
    let effectiveMode: String

    // Primary decoder for GET /api/controller/status (schemaVersion: 1)
    static func decodeControllerStatus(from data: Data, fallbackPort: Int, manifest: EngineManifest) -> ControllerStatusSnapshot? {
        guard let raw = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else {
            return nil
        }
        guard (raw["ok"] as? Bool) == true else {
            return nil
        }
        let port = raw["port"] as? Int ?? fallbackPort
        let urls = raw["urls"] as? [String: Any] ?? [:]
        let summary = raw["summary"] as? [String: Any] ?? [:]

        let defaultTv = "http://localhost:\(port)\(manifest.tvPath)"
        let defaultRemote = "http://localhost:\(port)\(manifest.remotePath)"
        let lan = (urls["lan"] as? String) ?? defaultRemote
        let tailscale = urls["tailscale"] as? String
        let active = (urls["active"] as? String) ?? lan

        return ControllerStatusSnapshot(
            appVersion: raw["appVersion"] as? String,
            port: port,
            tvUrl: (urls["tv"] as? String) ?? defaultTv,
            remoteUrl: (urls["remote"] as? String) ?? defaultRemote,
            lanUrl: lan,
            tailscaleUrl: (tailscale?.isEmpty == false) ? tailscale : nil,
            activeUrl: active,
            tvConnected: (summary["tvConnected"] as? Bool) ?? false,
            queueCount: (summary["queueCount"] as? Int) ?? 0,
            nowPlayingTitle: summary["nowPlayingTitle"] as? String,
            activeSlotTitle: summary["activeSlotTitle"] as? String,
            effectiveMode: (summary["effectiveMode"] as? String) ?? "karaoke"
        )
    }

    // Defensive fallback decoder for legacy GET /api/state
    static func decodeLegacyState(from data: Data, fallbackPort: Int, manifest: EngineManifest) -> ControllerStatusSnapshot? {
        guard let raw = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else {
            return nil
        }
        let network = raw["network"] as? [String: Any] ?? [:]
        let playerState = raw["playerState"] as? [String: Any] ?? [:]
        let nowPlaying = raw["nowPlaying"] as? [String: Any]
        let queue = raw["queue"] as? [[String: Any]] ?? []
        let scheduleState = raw["scheduleState"] as? [String: Any] ?? [:]
        let activeSlot = scheduleState["activeSlot"] as? [String: Any]

        let defaultTv = "http://localhost:\(fallbackPort)\(manifest.tvPath)"
        let defaultRemote = "http://localhost:\(fallbackPort)\(manifest.remotePath)"
        let lan = (network["lanUrl"] as? String) ?? defaultRemote
        let tailscale = network["tailscaleUrl"] as? String
        let active = (network["activeUrl"] as? String) ?? lan

        return ControllerStatusSnapshot(
            appVersion: nil,
            port: fallbackPort,
            tvUrl: defaultTv,
            remoteUrl: defaultRemote,
            lanUrl: lan,
            tailscaleUrl: (tailscale?.isEmpty == false) ? tailscale : nil,
            activeUrl: active,
            tvConnected: (playerState["tvConnected"] as? Bool) ?? false,
            queueCount: queue.count,
            nowPlayingTitle: nowPlaying?["title"] as? String,
            activeSlotTitle: activeSlot?["title"] as? String,
            effectiveMode: (scheduleState["effectiveMode"] as? String) ?? "karaoke"
        )
    }
}

struct LogEntry: Identifiable, Equatable {
    let id: Int
    let text: String
}

enum QRCodeHelper {
    private static let context = CIContext()
    private static var cachedKey: String?
    private static var cachedSize: CGFloat = 0
    private static var cachedImage: NSImage?

    @MainActor
    static func generate(from string: String, size: CGFloat = 240) -> NSImage? {
        if cachedKey == string, cachedSize == size, let cachedImage {
            return cachedImage
        }

        guard let data = string.data(using: .utf8),
              let filter = CIFilter(name: "CIQRCodeGenerator") else {
            return nil
        }
        filter.setValue(data, forKey: "inputMessage")
        filter.setValue("M", forKey: "inputCorrectionLevel")

        guard let outputImage = filter.outputImage else { return nil }
        let extent = outputImage.extent
        guard extent.width > 0, extent.height > 0 else { return nil }

        let scale = max(1, floor(size / max(extent.width, extent.height)))
        let scaled = outputImage.transformed(by: CGAffineTransform(scaleX: scale, y: scale))
        guard let cgImage = context.createCGImage(scaled, from: scaled.extent) else {
            return nil
        }
        let image = NSImage(cgImage: cgImage, size: NSSize(width: scaled.extent.width, height: scaled.extent.height))
        cachedKey = string
        cachedSize = size
        cachedImage = image
        return image
    }
}
