import AppKit
import PartyKaraokeCore
import SwiftUI

enum SettingsTab: String, CaseIterable, Identifiable {
    case general
    case advanced

    var id: String { rawValue }

    var label: String {
        switch self {
        case .general: return "ทั่วไป"
        case .advanced: return "ขั้นสูง"
        }
    }
}

@MainActor
final class SettingsUIState: ObservableObject, Identifiable {
    let id = UUID()
    @Published var selectedTab: SettingsTab = .general
    @Published var draft: ControllerConfig
    @Published var portText: String
    @Published var revealApiKey = false
    @Published var validationError: String?
    @Published var isResetting = false
    @Published var resetFeedback: String?
    @Published var isCheckingUpdate = false
    @Published var updateResult: UpdateCheckResult? = nil
    var autoCheckUpdates: Bool

    init(
        config: ControllerConfig,
        initialTab: SettingsTab = .general,
        autoCheckUpdates: Bool = false
    ) {
        self.selectedTab = initialTab
        self.draft = config
        self.portText = String(config.port)
        self.autoCheckUpdates = autoCheckUpdates
    }

    func checkForUpdates(currentVersion: String) {
        guard !isCheckingUpdate else { return }
        isCheckingUpdate = true
        updateResult = nil
        Task { @MainActor [weak self] in
            guard let self else { return }
            let result = await UpdateChecker.checkLatestRelease(currentVersion: currentVersion)
            self.updateResult = result
            self.isCheckingUpdate = false
        }
    }
}

struct SettingsView: View {
    @ObservedObject var manager: ServerManager
    @ObservedObject var ui: SettingsUIState
    let onClose: () -> Void

    var body: some View {
        VStack(spacing: 0) {
            HStack {
                Text("ตั้งค่า Party Karaoke")
                    .font(.title3.weight(.bold))
                Spacer()
            }
            .padding(.horizontal, 20)
            .padding(.top, 18)
            .padding(.bottom, 10)

            Picker("", selection: $ui.selectedTab) {
                ForEach(SettingsTab.allCases) { tab in
                    Text(tab.label).tag(tab)
                }
            }
            .pickerStyle(.segmented)
            .labelsHidden()
            .frame(width: 240)
            .padding(.bottom, 8)

            Group {
                switch ui.selectedTab {
                case .general:
                    generalTab
                case .advanced:
                    advancedTab
                }
            }
            .padding(.horizontal, 16)

            if let validationError = ui.validationError {
                Text(validationError)
                    .font(.caption)
                    .foregroundStyle(.red)
                    .padding(.horizontal, 20)
                    .padding(.top, 6)
            }

            Divider()
                .padding(.top, 10)

            HStack {
                Spacer()
                Button("ยกเลิก") {
                    onClose()
                }
                .keyboardShortcut(.cancelAction)

                Button("บันทึก") {
                    saveAndClose()
                }
                .buttonStyle(.borderedProminent)
                .keyboardShortcut(.defaultAction)
            }
            .padding(16)
        }
        .frame(width: 500, height: 560)
        .task {
            if ui.autoCheckUpdates {
                ui.autoCheckUpdates = false
                ui.checkForUpdates(currentVersion: manager.bundleAppVersion)
            }
        }
    }

    private var generalTab: some View {
        Form {
            Section("การเชื่อมต่อ & หน้าจอ") {
                HStack {
                    Text("พอร์ตเซิร์ฟเวอร์")
                    Spacer()
                    TextField("", text: $ui.portText, prompt: Text("3456"))
                        .labelsHidden()
                        .textFieldStyle(.roundedBorder)
                        .frame(width: 96)
                        .multilineTextAlignment(.trailing)
                }

                Toggle("เปิดหน้าจอทีวี (/tv) อัตโนมัติเมื่อกดเริ่ม", isOn: $ui.draft.autoOpenTv)
                Toggle("เริ่มเซิร์ฟเวอร์อัตโนมัติเมื่อเปิดแอป", isOn: $ui.draft.autoStartOnLaunch)
                Toggle("กัน Mac หลับขณะเซิร์ฟเวอร์ทำงาน", isOn: $ui.draft.preventSleep)
            }

            Section("YouTube Data API v3 (ตัวเลือกเสริม)") {
                let hasApiKey = !ui.draft.youtubeApiKey.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
                HStack {
                    Text("โหมดการค้นหาปัจจุบัน")
                        .font(.callout)
                    Spacer()
                    Text(hasApiKey ? "โหมด Official API" : "โหมด Scrape Guard")
                        .font(.caption.weight(.semibold))
                        .foregroundStyle(hasApiKey ? .green : .orange)
                        .padding(.horizontal, 9)
                        .padding(.vertical, 3)
                        .background((hasApiKey ? Color.green : Color.orange).opacity(0.15))
                        .clipShape(Capsule())
                }

                HStack(spacing: 6) {
                    if ui.revealApiKey {
                        TextField("", text: $ui.draft.youtubeApiKey, prompt: Text("ใส่ YOUTUBE_API_KEY (เว้นว่างได้)"))
                            .labelsHidden()
                            .textFieldStyle(.roundedBorder)
                    } else {
                        SecureField("", text: $ui.draft.youtubeApiKey, prompt: Text("ใส่ YOUTUBE_API_KEY (เว้นว่างได้)"))
                            .labelsHidden()
                            .textFieldStyle(.roundedBorder)
                    }
                    Button {
                        ui.revealApiKey.toggle()
                    } label: {
                        Image(systemName: ui.revealApiKey ? "eye.slash" : "eye")
                    }
                    .buttonStyle(.bordered)
                    .help(ui.revealApiKey ? "ซ่อนคีย์" : "แสดงคีย์")
                }

                Text("ช่วยลดโอกาสถูก YouTube จำกัดเวลาเปิดปาร์ตี้ต่อเนื่องหลายชั่วโมง")
                    .font(.caption)
                    .foregroundStyle(.secondary)
            }

            Section("ข้อมูลปาร์ตี้") {
                HStack {
                    VStack(alignment: .leading, spacing: 2) {
                        Text("โฟลเดอร์เก็บคิว ตาราง และรูปพื้นหลัง")
                            .font(.callout)
                        Text(manager.dataDir.path)
                            .font(.caption2.monospaced())
                            .foregroundStyle(.secondary)
                            .lineLimit(1)
                            .truncationMode(.middle)
                    }
                    Spacer()
                    Button("เปิดใน Finder") {
                        manager.openDataFolderInFinder()
                    }
                }
            }
        }
        .formStyle(.grouped)
    }

    private var advancedTab: some View {
        Form {
            Section("แหล่งของ Engine (สำหรับนักพัฒนา / ทดสอบ)") {
                Picker("แหล่ง Engine", selection: $ui.draft.engineSourceMode) {
                    ForEach(EngineSourceMode.allCases) { mode in
                        Text(mode.label).tag(mode)
                    }
                }

                if ui.draft.engineSourceMode == .custom {
                    VStack(alignment: .leading, spacing: 6) {
                        Text(ui.draft.customEnginePath.isEmpty ? "ยังไม่ได้เลือกโฟลเดอร์โปรเจกต์" : ui.draft.customEnginePath)
                            .font(.caption.monospaced())
                            .foregroundStyle(ui.draft.customEnginePath.isEmpty ? .secondary : .primary)
                            .lineLimit(2)
                            .truncationMode(.middle)

                        HStack {
                            Button("เลือกโฟลเดอร์...") {
                                pickCustomEngineFolder()
                            }
                            Button("กลับไปใช้ในตัวแอป") {
                                ui.draft.engineSourceMode = .bundled
                                ui.draft.customEnginePath = ""
                            }
                        }
                    }
                }
            }

            Section("Custom Environment Variables (1 บรรทัดต่อ 1 ค่า: KEY=VALUE)") {
                TextEditor(text: $ui.draft.customEnvVars)
                    .font(.system(size: 11, design: .monospaced))
                    .frame(height: 82)
                    .overlay(
                        RoundedRectangle(cornerRadius: 6)
                            .stroke(Color.primary.opacity(0.15), lineWidth: 1)
                    )
                Text("เช่น # COMMENT หรือ SCRAPE_COOLDOWN_MS=1500")
                    .font(.caption2)
                    .foregroundStyle(.secondary)
            }

            Section("ข้อมูลเวอร์ชัน & การดีบัก") {
                HStack {
                    Text("Controller App")
                    Spacer()
                    Text("v\(manager.bundleAppVersion)")
                        .font(.caption.monospaced())
                        .foregroundStyle(.secondary)
                }
                HStack {
                    Text("Engine ที่ใช้งาน")
                    Spacer()
                    Text("v\(manager.activeEngineVersion)")
                        .font(.caption.monospaced())
                        .foregroundStyle(.secondary)
                }
                HStack {
                    Button {
                        ui.checkForUpdates(currentVersion: manager.bundleAppVersion)
                    } label: {
                        HStack(spacing: 6) {
                            if ui.isCheckingUpdate {
                                ProgressView()
                                    .controlSize(.small)
                            }
                            Text(ui.isCheckingUpdate ? "กำลังตรวจสอบ..." : "ตรวจสอบเวอร์ชันใหม่")
                        }
                    }
                    .disabled(ui.isCheckingUpdate)

                    if let result = ui.updateResult, result.hasUpdate {
                        Button("เปิดหน้าดาวน์โหลด") {
                            NSWorkspace.shared.open(result.releaseUrl)
                        }
                        .buttonStyle(.borderedProminent)
                    }
                }

                if let result = ui.updateResult {
                    Text(result.message)
                        .font(.caption)
                        .foregroundStyle(result.hasUpdate ? .orange : (result.success ? .green : .red))
                        .fixedSize(horizontal: false, vertical: true)
                }

                Button("คัดลอก Log เซิร์ฟเวอร์") {
                    manager.copyLogs()
                }
            }

            Section("รีเซ็ตข้อมูล (ย้ายไฟล์เดิมไปไว้ในถังขยะ)") {
                Button("ล้างข้อมูลปาร์ตี้ (คิว / ตาราง / รูป / รีเซ็ต PIN เป็น 1234)", role: .destructive) {
                    confirmResetPartyData()
                }
                .disabled(ui.isResetting)

                Button("รีเซ็ตทั้งหมดเป็นค่าเริ่มต้น (Factory Reset)", role: .destructive) {
                    confirmFactoryReset()
                }
                .disabled(ui.isResetting)

                if let resetFeedback = ui.resetFeedback {
                    Text(resetFeedback)
                        .font(.caption)
                        .foregroundStyle(.green)
                }
            }
        }
        .formStyle(.grouped)
    }

    private func confirmResetPartyData() {
        let alert = NSAlert()
        alert.alertStyle = .warning
        alert.messageText = "ยืนยันล้างข้อมูลปาร์ตี้?"
        alert.informativeText = "ระบบจะหยุดเซิร์ฟเวอร์ (ถ้ากำลังทำงาน) และล้างคิวเพลง ประวัติ ตารางกิจกรรม รูปพื้นหลัง รวมถึงรีเซ็ต Host PIN กลับเป็น 1234\n\nการตั้งค่าแอป Mac และ YouTube API Key จะยังคงอยู่ และไฟล์เดิมจะถูกย้ายไปไว้ในถังขยะ (Trash)"
        alert.addButton(withTitle: "ล้างข้อมูลปาร์ตี้")
        let cancelBtn = alert.addButton(withTitle: "ยกเลิก")
        cancelBtn.keyEquivalent = "\u{1b}"

        guard alert.runModal() == .alertFirstButtonReturn else { return }

        ui.isResetting = true
        ui.validationError = nil
        ui.resetFeedback = nil
        Task { @MainActor in
            do {
                try await manager.resetPartyData()
                ui.resetFeedback = "ล้างข้อมูลปาร์ตี้เรียบร้อยแล้ว (ไฟล์เดิมอยู่ในถังขยะ)"
            } catch {
                ui.validationError = "ล้างข้อมูลไม่สำเร็จ: \(error.localizedDescription)"
            }
            ui.isResetting = false
        }
    }

    private func confirmFactoryReset() {
        let alert = NSAlert()
        alert.alertStyle = .critical
        alert.messageText = "ยืนยันรีเซ็ตทั้งหมดเป็นค่าเริ่มต้น?"
        alert.informativeText = "ระบบจะหยุดเซิร์ฟเวอร์ ล้างข้อมูลปาร์ตี้ทั้งหมด และรีเซ็ตการตั้งค่าแอป Mac (พอร์ต 3456, ล้าง YouTube API Key, กลับไปใช้ Engine ในตัวแอป และล้าง Custom Env Vars)\n\nไฟล์เดิมจะถูกย้ายไปไว้ในถังขยะ (Trash)"
        alert.addButton(withTitle: "รีเซ็ตทั้งหมด")
        let cancelBtn = alert.addButton(withTitle: "ยกเลิก")
        cancelBtn.keyEquivalent = "\u{1b}"

        guard alert.runModal() == .alertFirstButtonReturn else { return }

        ui.isResetting = true
        ui.validationError = nil
        ui.resetFeedback = nil
        Task { @MainActor in
            do {
                try await manager.factoryResetAll()
                ui.draft = manager.config
                ui.portText = String(manager.config.port)
                ui.resetFeedback = "รีเซ็ตข้อมูลและตั้งค่าทั้งหมดเรียบร้อยแล้ว (ไฟล์เดิมอยู่ในถังขยะ)"
            } catch {
                ui.validationError = "รีเซ็ตทั้งหมดไม่สำเร็จ: \(error.localizedDescription)"
            }
            ui.isResetting = false
        }
    }

    private func pickCustomEngineFolder() {
        let panel = NSOpenPanel()
        panel.canChooseFiles = false
        panel.canChooseDirectories = true
        panel.allowsMultipleSelection = false
        panel.message = "เลือกโฟลเดอร์ yt-party-stage ที่มี server/index.js"
        if panel.runModal() == .OK, let url = panel.url {
            ui.draft.customEnginePath = url.path
        }
    }

    private func saveAndClose() {
        guard let port = Int(ui.portText.trimmingCharacters(in: .whitespacesAndNewlines)),
              (1024...65535).contains(port) else {
            ui.validationError = "กรุณากรอกพอร์ตระหว่าง 1024–65535"
            return
        }
        if ui.draft.engineSourceMode == .custom &&
            ui.draft.customEnginePath.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
            ui.validationError = "กรุณาเลือกโฟลเดอร์สำหรับโหมด Custom Engine"
            return
        }

        ui.validationError = nil
        ui.draft.port = port
        manager.updateConfig(ui.draft, restartIfNeeded: true)
        onClose()
    }
}
