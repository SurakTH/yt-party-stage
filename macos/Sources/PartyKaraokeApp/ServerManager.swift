import AppKit
import Combine
import Foundation
import IOKit.pwr_mgt
import PartyKaraokeCore

private final class ProcessRunState: @unchecked Sendable {
    private let lock = NSLock()
    private var sawAddressInUse = false

    func markAddressInUse() {
        lock.lock()
        sawAddressInUse = true
        lock.unlock()
    }

    func didSeeAddressInUse() -> Bool {
        lock.lock()
        let val = sawAddressInUse
        lock.unlock()
        return val
    }
}

@MainActor
final class ServerManager: ObservableObject {
    @Published var phase: ServerPhase = .stopped
    @Published var config: ControllerConfig
    @Published var status: ControllerStatusSnapshot?
    @Published var logs: [LogEntry] = []
    @Published var isSleepPrevented: Bool = false
    @Published var activeEngineVersion: String = "0.0.0"
    @Published var isUsingCustomEngine: Bool = false
    @Published var selectedNetworkTab: NetworkTab = .lan
    @Published var copiedFeedback: Bool = false

    let appSupportDir: URL
    let dataDir: URL
    let configFileURL: URL

    private var process: Process?
    private var stdoutPipe: Pipe?
    private var stderrPipe: Pipe?
    private var healthTask: Task<Void, Never>?
    private var pollTask: Task<Void, Never>?
    private var sleepAssertionID: IOPMAssertionID = 0
    private var hasSleepAssertion: Bool = false
    private var activeManifest: EngineManifest = .default
    private var preservingFailureOnStop: Bool = false
    private var nextLogID: Int = 1

    private let maxLogLines = 300

    init() {
        let baseAppSupport = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask).first
            ?? FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent("Library/Application Support")
        self.appSupportDir = baseAppSupport.appendingPathComponent("Party Karaoke", isDirectory: true)
        self.dataDir = appSupportDir.appendingPathComponent("data", isDirectory: true)
        self.configFileURL = appSupportDir.appendingPathComponent("controller-config.json", isDirectory: false)
        self.config = ControllerConfig.load(from: configFileURL)
        refreshEngineMetadata()
    }

    var bundleAppVersion: String {
        (Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String) ?? activeEngineVersion
    }

    var currentDisplayUrl: String {
        if let status {
            if selectedNetworkTab == .tailscale, let ts = status.tailscaleUrl {
                return ts
            }
            return status.lanUrl
        }
        return "http://localhost:\(config.port)"
    }

    func refreshEngineMetadata() {
        let resolution = resolveEngineDirectory()
        isUsingCustomEngine = resolution.isCustom
        activeManifest = EngineManifest.load(from: resolution.directory)
        activeEngineVersion = activeManifest.appVersion
    }

    private func resolveBundledEngineDirectory() -> URL? {
        if let resourceEngine = Bundle.main.resourceURL?.appendingPathComponent("engine", isDirectory: true),
           FileManager.default.fileExists(atPath: resourceEngine.path) {
            return resourceEngine
        }
        // Dev fallback when running bare executable inside repo
        let cwd = URL(fileURLWithPath: FileManager.default.currentDirectoryPath, isDirectory: true)
        if FileManager.default.fileExists(atPath: cwd.appendingPathComponent("server/index.js").path) {
            return cwd
        }
        return nil
    }

    private func resolveEngineDirectory() -> (directory: URL, isCustom: Bool) {
        if config.engineSourceMode == .custom {
            let trimmed = config.customEnginePath.trimmingCharacters(in: .whitespacesAndNewlines)
            if !trimmed.isEmpty {
                let customURL = URL(fileURLWithPath: trimmed, isDirectory: true)
                let manifest = EngineManifest.load(from: customURL)
                let entryURL = customURL.appendingPathComponent(manifest.entry)
                if FileManager.default.fileExists(atPath: entryURL.path) {
                    return (customURL, true)
                }
            }
        }
        if let bundled = resolveBundledEngineDirectory() {
            return (bundled, false)
        }
        return (URL(fileURLWithPath: FileManager.default.currentDirectoryPath, isDirectory: true), false)
    }

    private func resolveNodeBinary() -> URL? {
        if let bundledNode = Bundle.main.resourceURL?.appendingPathComponent("engine/bin/node"),
           FileManager.default.isExecutableFile(atPath: bundledNode.path) {
            return bundledNode
        }
        let candidates = [
            "/usr/local/bin/node",
            "/opt/homebrew/bin/node",
            "/usr/bin/node"
        ]
        for path in candidates where FileManager.default.isExecutableFile(atPath: path) {
            return URL(fileURLWithPath: path)
        }
        return nil
    }

    func startServer() {
        guard !phase.isRunning && !phase.isBusy else { return }

        guard (1024...65535).contains(config.port) else {
            phase = .failed("พอร์ต \(config.port) ไม่ถูกต้อง (ต้องอยู่ระหว่าง 1024–65535)")
            return
        }

        let engineRes = resolveEngineDirectory()
        isUsingCustomEngine = engineRes.isCustom
        activeManifest = EngineManifest.load(from: engineRes.directory)
        activeEngineVersion = activeManifest.appVersion

        if config.engineSourceMode == .custom && !engineRes.isCustom {
            phase = .failed("ไม่พบไฟล์ \(activeManifest.entry) ในโฟลเดอร์ Custom Engine ที่เลือก")
            return
        }

        guard let nodeURL = resolveNodeBinary() else {
            phase = .failed("ไม่พบ Node.js runtime สำหรับเริ่มเซิร์ฟเวอร์")
            return
        }

        let entryURL = engineRes.directory.appendingPathComponent(activeManifest.entry)
        guard FileManager.default.fileExists(atPath: entryURL.path) else {
            phase = .failed("ไม่พบไฟล์เซิร์ฟเวอร์ที่ \(entryURL.path)")
            return
        }

        do {
            try FileManager.default.createDirectory(at: dataDir, withIntermediateDirectories: true)
        } catch {
            phase = .failed("ไม่สามารถสร้างโฟลเดอร์ข้อมูลได้: \(error.localizedDescription)")
            return
        }

        phase = .starting
        preservingFailureOnStop = false
        status = nil
        appendLog("[Controller] กำลังเริ่ม Engine v\(activeManifest.appVersion) บนพอร์ต \(config.port)...")

        let proc = Process()
        proc.executableURL = nodeURL
        proc.arguments = [entryURL.path]
        proc.currentDirectoryURL = engineRes.directory

        var env = ProcessInfo.processInfo.environment
        env["NODE_ENV"] = "production"
        for (k, v) in ControllerConfig.parsedEnvVars(from: config.customEnvVars) {
            env[k] = v
        }
        // Always enforce controller-managed port and data directory
        env["PORT"] = String(config.port)
        env["KARAOKE_DATA_DIR"] = dataDir.path
        let trimmedKey = config.youtubeApiKey.trimmingCharacters(in: .whitespacesAndNewlines)
        if !trimmedKey.isEmpty {
            env["YOUTUBE_API_KEY"] = trimmedKey
        }
        proc.environment = env

        let outPipe = Pipe()
        let errPipe = Pipe()
        proc.standardOutput = outPipe
        proc.standardError = errPipe
        let runState = ProcessRunState()

        outPipe.fileHandleForReading.readabilityHandler = { [weak self] handle in
            let data = handle.availableData
            if data.isEmpty {
                handle.readabilityHandler = nil
                return
            }
            if let text = String(data: data, encoding: .utf8) {
                Task { @MainActor [weak self] in
                    self?.appendOutputChunk(text)
                }
            }
        }

        errPipe.fileHandleForReading.readabilityHandler = { [weak self] handle in
            let data = handle.availableData
            if data.isEmpty {
                handle.readabilityHandler = nil
                return
            }
            if let text = String(data: data, encoding: .utf8) {
                if text.contains("EADDRINUSE") {
                    runState.markAddressInUse()
                }
                Task { @MainActor [weak self] in
                    self?.appendOutputChunk(text)
                }
            }
        }

        proc.terminationHandler = { [weak self] finishedProc in
            outPipe.fileHandleForReading.readabilityHandler = nil
            errPipe.fileHandleForReading.readabilityHandler = nil

            var drainedErr = ""
            if let rest = try? errPipe.fileHandleForReading.readToEnd(),
               let text = String(data: rest, encoding: .utf8), !text.isEmpty {
                drainedErr = text
                if text.contains("EADDRINUSE") {
                    runState.markAddressInUse()
                }
            }

            Task { @MainActor [weak self] in
                guard let self, self.process === finishedProc else { return }
                if !drainedErr.isEmpty {
                    self.appendOutputChunk(drainedErr)
                }
                self.cleanupPipes()
                self.healthTask?.cancel()
                self.pollTask?.cancel()
                self.releaseSleepAssertion()
                self.process = nil

                if self.preservingFailureOnStop {
                    self.preservingFailureOnStop = false
                    self.status = nil
                    return
                }

                let wasStopping = (self.phase == .stopping)
                if wasStopping {
                    self.phase = .stopped
                    self.status = nil
                    self.appendLog("[Controller] หยุดเซิร์ฟเวอร์เรียบร้อยแล้ว")
                    return
                }

                if finishedProc.terminationStatus != 0 {
                    let recentLogs = self.logs.suffix(12).map(\.text).joined(separator: "\n")
                    if runState.didSeeAddressInUse() || recentLogs.contains("EADDRINUSE") {
                        self.phase = .failed("พอร์ต \(self.config.port) ถูกใช้งานอยู่แล้ว — ลองเปลี่ยนพอร์ตในหน้าตั้งค่าหรือปิดเซิร์ฟเวอร์เดิมก่อน")
                    } else if case .failed = self.phase {
                        // keep existing error
                    } else {
                        self.phase = .failed("เซิร์ฟเวอร์ปิดตัวกะทันหัน (Exit code \(finishedProc.terminationStatus)) — เปิดดู Log เพื่อตรวจสอบ")
                    }
                } else {
                    self.phase = .stopped
                    self.status = nil
                }
            }
        }

        do {
            try proc.run()
            self.process = proc
            self.stdoutPipe = outPipe
            self.stderrPipe = errPipe
            startHealthCheck(port: config.port, manifest: activeManifest)
        } catch {
            outPipe.fileHandleForReading.readabilityHandler = nil
            errPipe.fileHandleForReading.readabilityHandler = nil
            phase = .failed("ไม่สามารถเปิด Engine ได้: \(error.localizedDescription)")
        }
    }

    func stopServer(preservingFailure: Bool = false) {
        guard let proc = process, proc.isRunning else {
            healthTask?.cancel()
            pollTask?.cancel()
            releaseSleepAssertion()
            if !preservingFailure {
                phase = .stopped
            }
            status = nil
            return
        }

        let targetProc = proc
        preservingFailureOnStop = preservingFailure
        if !preservingFailure {
            phase = .stopping
        }
        healthTask?.cancel()
        pollTask?.cancel()
        releaseSleepAssertion()
        appendLog("[Controller] กำลังสั่งหยุดเซิร์ฟเวอร์...")
        targetProc.terminate()

        Task { @MainActor [weak self] in
            try? await Task.sleep(nanoseconds: 2_000_000_000)
            guard let self else { return }
            if self.process === targetProc && targetProc.isRunning {
                kill(targetProc.processIdentifier, SIGKILL)
            }
        }
    }

    func stopServerSyncForQuit() {
        healthTask?.cancel()
        pollTask?.cancel()
        releaseSleepAssertion()
        cleanupPipes()

        guard let proc = process, proc.isRunning else {
            process = nil
            return
        }

        proc.terminate()
        let deadline = Date().addingTimeInterval(2.0)
        while proc.isRunning && Date() < deadline {
            Thread.sleep(forTimeInterval: 0.05)
        }
        if proc.isRunning {
            kill(proc.processIdentifier, SIGKILL)
        }
        process = nil
    }

    func restartIfRunning() {
        if phase.isRunning || phase.isBusy {
            stopServer()
            Task { @MainActor [weak self] in
                for _ in 0..<30 {
                    if self?.phase == .stopped { break }
                    try? await Task.sleep(nanoseconds: 100_000_000)
                }
                self?.startServer()
            }
        } else {
            refreshEngineMetadata()
        }
    }

    func updateConfig(_ newConfig: ControllerConfig, restartIfNeeded: Bool) {
        let needsRestart =
            newConfig.port != config.port ||
            newConfig.youtubeApiKey != config.youtubeApiKey ||
            newConfig.engineSourceMode != config.engineSourceMode ||
            newConfig.customEnginePath != config.customEnginePath ||
            newConfig.customEnvVars != config.customEnvVars

        config = newConfig
        do {
            try config.save(to: configFileURL)
        } catch {
            appendLog("[Controller] บันทึกตั้งค่าไม่สำเร็จ: \(error.localizedDescription)")
        }

        refreshEngineMetadata()
        updateSleepAssertionForCurrentState()

        if needsRestart {
            if restartIfNeeded && phase.isRunning {
                restartIfRunning()
            } else if case .failed = phase {
                phase = .stopped
            }
        }
    }

    func setPreventSleep(_ enabled: Bool) {
        config.preventSleep = enabled
        try? config.save(to: configFileURL)
        updateSleepAssertionForCurrentState()
    }

    func openTvInBrowser() {
        let target = status?.tvUrl ?? "http://localhost:\(config.port)\(activeManifest.tvPath)"
        guard let url = URL(string: target) else { return }
        NSWorkspace.shared.open(url)
    }

    func openRemoteInBrowser() {
        let target = status?.remoteUrl ?? "http://localhost:\(config.port)\(activeManifest.remotePath)"
        guard let url = URL(string: target) else { return }
        NSWorkspace.shared.open(url)
    }

    func openDataFolderInFinder() {
        try? FileManager.default.createDirectory(at: dataDir, withIntermediateDirectories: true)
        NSWorkspace.shared.activateFileViewerSelecting([dataDir])
    }

    func copyJoinUrl() {
        let pasteboard = NSPasteboard.general
        pasteboard.clearContents()
        pasteboard.setString(currentDisplayUrl, forType: .string)
        copiedFeedback = true
        Task { @MainActor [weak self] in
            try? await Task.sleep(nanoseconds: 2_000_000_000)
            self?.copiedFeedback = false
        }
    }

    func copyLogs() {
        let pasteboard = NSPasteboard.general
        pasteboard.clearContents()
        pasteboard.setString(logs.map(\.text).joined(separator: "\n"), forType: .string)
    }

    func resetPartyData() async throws {
        await stopServerAndWait()
        try trashOrRemove(dataDir)
        try FileManager.default.createDirectory(at: dataDir, withIntermediateDirectories: true)
        appendLog("[Controller] ล้างข้อมูลปาร์ตี้เรียบร้อยแล้ว (ย้ายไฟล์เดิมไปไว้ในถังขยะ)")
    }

    func factoryResetAll() async throws {
        await stopServerAndWait()
        try trashOrRemove(dataDir)
        try trashOrRemove(configFileURL)
        try FileManager.default.createDirectory(at: dataDir, withIntermediateDirectories: true)
        config = ControllerConfig()
        selectedNetworkTab = .lan
        refreshEngineMetadata()
        appendLog("[Controller] รีเซ็ตข้อมูลและการตั้งค่าทั้งหมดกลับเป็นค่าเริ่มต้นแล้ว (ย้ายไฟล์เดิมไปไว้ในถังขยะ)")
    }

    // MARK: - Private Helpers

    private func stopServerAndWait() async {
        if process != nil || phase.isRunning || phase.isBusy {
            stopServer()
            for _ in 0..<25 {
                if process == nil { break }
                try? await Task.sleep(nanoseconds: 100_000_000)
            }
            if let p = process, p.isRunning {
                kill(p.processIdentifier, SIGKILL)
                try? await Task.sleep(nanoseconds: 200_000_000)
            }
        }
        cleanupPipes()
        healthTask?.cancel()
        pollTask?.cancel()
        releaseSleepAssertion()
        process = nil
        status = nil
        phase = .stopped
    }

    private func trashOrRemove(_ url: URL) throws {
        guard FileManager.default.fileExists(atPath: url.path) else { return }
        do {
            try FileManager.default.trashItem(at: url, resultingItemURL: nil)
        } catch {
            try FileManager.default.removeItem(at: url)
        }
    }

    private func cleanupPipes() {
        stdoutPipe?.fileHandleForReading.readabilityHandler = nil
        stderrPipe?.fileHandleForReading.readabilityHandler = nil
        stdoutPipe = nil
        stderrPipe = nil
    }

    private func appendOutputChunk(_ chunk: String) {
        let lines = chunk
            .replacingOccurrences(of: "\r\n", with: "\n")
            .components(separatedBy: "\n")
        for line in lines where !line.isEmpty {
            appendLog(line)
        }
    }

    private func appendLog(_ line: String) {
        logs.append(LogEntry(id: nextLogID, text: line))
        nextLogID += 1
        if logs.count > maxLogLines {
            logs.removeFirst(logs.count - maxLogLines)
        }
    }

    private func startHealthCheck(port: Int, manifest: EngineManifest) {
        healthTask?.cancel()
        healthTask = Task { @MainActor [weak self] in
            guard let self else { return }
            let deadline = Date().addingTimeInterval(15.0)
            while !Task.isCancelled && Date() < deadline {
                if let snapshot = await self.fetchStatus(port: port, manifest: manifest) {
                    self.status = snapshot
                    if let ver = snapshot.appVersion, !ver.isEmpty {
                        self.activeEngineVersion = ver
                    }
                    if snapshot.tailscaleUrl == nil && self.selectedNetworkTab == .tailscale {
                        self.selectedNetworkTab = .lan
                    }
                    self.phase = .running
                    self.updateSleepAssertionForCurrentState()
                    if self.config.autoOpenTv {
                        self.openTvInBrowser()
                    }
                    self.startLivePolling(port: port, manifest: manifest)
                    return
                }
                try? await Task.sleep(nanoseconds: 300_000_000)
            }

            if !Task.isCancelled && self.phase == .starting {
                self.phase = .failed("เซิร์ฟเวอร์ใช้เวลาเริ่มนานเกินกำหนด (Timeout 15 วินาที)")
                self.stopServer(preservingFailure: true)
            }
        }
    }

    private func startLivePolling(port: Int, manifest: EngineManifest) {
        pollTask?.cancel()
        pollTask = Task { @MainActor [weak self] in
            while !Task.isCancelled {
                try? await Task.sleep(nanoseconds: 2_500_000_000)
                guard let self, self.phase.isRunning else { return }
                if let snapshot = await self.fetchStatus(port: port, manifest: manifest) {
                    self.status = snapshot
                    if snapshot.tailscaleUrl == nil && self.selectedNetworkTab == .tailscale {
                        self.selectedNetworkTab = .lan
                    }
                }
            }
        }
    }

    private func fetchStatus(port: Int, manifest: EngineManifest) async -> ControllerStatusSnapshot? {
        let primaryPath = manifest.statusPath.hasPrefix("/") ? manifest.statusPath : "/\(manifest.statusPath)"
        if let primaryURL = URL(string: "http://127.0.0.1:\(port)\(primaryPath)") {
            var req = URLRequest(url: primaryURL)
            req.timeoutInterval = 1.5
            if let (data, resp) = try? await URLSession.shared.data(for: req),
               let http = resp as? HTTPURLResponse {
                if http.statusCode == 200,
                   let snap = ControllerStatusSnapshot.decodeControllerStatus(from: data, fallbackPort: port, manifest: manifest) {
                    return snap
                }
                if http.statusCode != 404 {
                    return nil
                }
            } else {
                return nil
            }
        }

        // Fallback to /api/state if running against an older engine
        let fallbackPath = manifest.fallbackStatusPath.hasPrefix("/") ? manifest.fallbackStatusPath : "/\(manifest.fallbackStatusPath)"
        if let fallbackURL = URL(string: "http://127.0.0.1:\(port)\(fallbackPath)") {
            var req = URLRequest(url: fallbackURL)
            req.timeoutInterval = 1.5
            if let (data, resp) = try? await URLSession.shared.data(for: req),
               let http = resp as? HTTPURLResponse,
               http.statusCode == 200 {
                return ControllerStatusSnapshot.decodeLegacyState(from: data, fallbackPort: port, manifest: manifest)
            }
        }
        return nil
    }

    private func updateSleepAssertionForCurrentState() {
        if phase.isRunning && config.preventSleep {
            acquireSleepAssertion()
        } else {
            releaseSleepAssertion()
        }
    }

    private func acquireSleepAssertion() {
        guard !hasSleepAssertion else { return }
        var assertionID: IOPMAssertionID = 0
        let reason = "Party Karaoke server is running" as CFString
        let status = IOPMAssertionCreateWithName(
            kIOPMAssertionTypePreventUserIdleDisplaySleep as CFString,
            IOPMAssertionLevel(kIOPMAssertionLevelOn),
            reason,
            &assertionID
        )
        if status == kIOReturnSuccess {
            self.sleepAssertionID = assertionID
            self.hasSleepAssertion = true
            self.isSleepPrevented = true
        }
    }

    private func releaseSleepAssertion() {
        guard hasSleepAssertion else {
            isSleepPrevented = false
            return
        }
        IOPMAssertionRelease(sleepAssertionID)
        sleepAssertionID = 0
        hasSleepAssertion = false
        isSleepPrevented = false
    }
}
