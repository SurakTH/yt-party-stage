import AppKit
import SwiftUI

@MainActor
final class ContentUIState: ObservableObject {
    @Published var activeSettings: SettingsUIState? = nil
    @Published var showLogs = false
    @Published var copiedLogs = false
}

struct ContentView: View {
    @ObservedObject var manager: ServerManager
    @ObservedObject var ui: ContentUIState

    var body: some View {
        ScrollView {
            VStack(spacing: 14) {
                headerSection
                heroControlCard

                if manager.phase.isRunning {
                    quickLaunchRow
                    qrConnectionCard
                    liveStatusStrip
                } else {
                    quickGuideCard
                }

                preventSleepBar
                footerLogSection
            }
            .padding(18)
            .frame(minWidth: 470, maxWidth: 580)
        }
        .frame(minWidth: 480, minHeight: 500)
        .sheet(item: $ui.activeSettings) { settingsUI in
            SettingsView(manager: manager, ui: settingsUI, onClose: { ui.activeSettings = nil })
        }
    }

    private var headerSection: some View {
        HStack(spacing: 12) {
            if let icon = NSApp.applicationIconImage {
                Image(nsImage: icon)
                    .resizable()
                    .interpolation(.high)
                    .frame(width: 42, height: 42)
                    .clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
            }

            VStack(alignment: .leading, spacing: 3) {
                HStack(spacing: 8) {
                    Text("Party Karaoke")
                        .font(.title2.weight(.bold))
                    Text("v\(manager.bundleAppVersion)")
                        .font(.caption.monospaced())
                        .padding(.horizontal, 7)
                        .padding(.vertical, 2)
                        .background(Color.secondary.opacity(0.14))
                        .clipShape(Capsule())
                }
                if manager.isUsingCustomEngine {
                    Text("โหมด Custom Engine (v\(manager.activeEngineVersion))")
                        .font(.caption2.weight(.semibold))
                        .foregroundStyle(.orange)
                } else {
                    Text("ตัวควบคุมเซิร์ฟเวอร์คาราโอเกะบน Mac")
                        .font(.caption)
                        .foregroundStyle(.secondary)
                }
            }

            Spacer()

            Button {
                ui.activeSettings = SettingsUIState(config: manager.config)
            } label: {
                Label("ตั้งค่า", systemImage: "gearshape.fill")
            }
            .buttonStyle(.bordered)
            .controlSize(.regular)
        }
    }

    private var heroControlCard: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack(spacing: 10) {
                Circle()
                    .fill(statusColor)
                    .frame(width: 11, height: 11)
                    .shadow(color: statusColor.opacity(0.5), radius: manager.phase.isRunning ? 4 : 0)

                Text(manager.phase.titleText)
                    .font(.headline)

                Spacer()

                Text("พอร์ต \(manager.config.port)")
                    .font(.caption.monospaced())
                    .foregroundStyle(.secondary)
            }

            if case .failed(let message) = manager.phase {
                HStack(alignment: .top, spacing: 8) {
                    Image(systemName: "exclamationmark.triangle.fill")
                        .foregroundStyle(.red)
                    Text(message)
                        .font(.callout)
                        .foregroundStyle(.primary)
                        .fixedSize(horizontal: false, vertical: true)
                }
                .padding(10)
                .frame(maxWidth: .infinity, alignment: .leading)
                .background(Color.red.opacity(0.1))
                .clipShape(RoundedRectangle(cornerRadius: 8, style: .continuous))
            }

            Button {
                if manager.phase.isRunning {
                    manager.stopServer()
                } else {
                    manager.startServer()
                }
            } label: {
                HStack(spacing: 8) {
                    if manager.phase.isBusy {
                        ProgressView()
                            .controlSize(.small)
                    } else {
                        Image(systemName: manager.phase.isRunning ? "stop.fill" : "play.fill")
                    }
                    Text(primaryButtonTitle)
                        .font(.headline)
                }
                .frame(maxWidth: .infinity)
                .padding(.vertical, 6)
            }
            .buttonStyle(.borderedProminent)
            .tint(manager.phase.isRunning ? .red : .green)
            .controlSize(.large)
            .disabled(manager.phase.isBusy)
        }
        .padding(14)
        .background(Color(nsColor: .controlBackgroundColor))
        .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
        .overlay(
            RoundedRectangle(cornerRadius: 12, style: .continuous)
                .stroke(Color.primary.opacity(0.08), lineWidth: 1)
        )
    }

    private var quickGuideCard: some View {
        VStack(alignment: .leading, spacing: 10) {
            Label("วิธีใช้งานด่วน (3 ขั้นตอน)", systemImage: "sparkles")
                .font(.subheadline.weight(.semibold))

            VStack(alignment: .leading, spacing: 6) {
                guideStepRow(number: "1", text: "กดปุ่ม \"เริ่มเซิร์ฟเวอร์\" ด้านบนเพื่อเปิดระบบคาราโอเกะ")
                guideStepRow(number: "2", text: "หน้าจอทีวี (/tv) จะเปิดใน Browser หลักอัตโนมัติ (รองรับ YouTube Premium)")
                guideStepRow(number: "3", text: "ให้เพื่อนสแกน QR Code จากมือถือเพื่อค้นหาและจองคิวเพลง")
            }

            Text("ปิดหน้าต่าง (✕) ขณะเซิร์ฟเวอร์ทำงานได้ — แอปจะยังวิ่งต่อบนแถบเมนูด้านบนขวา")
                .font(.caption)
                .foregroundStyle(.secondary)
                .padding(.top, 2)
        }
        .padding(14)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Color(nsColor: .controlBackgroundColor))
        .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
        .overlay(
            RoundedRectangle(cornerRadius: 12, style: .continuous)
                .stroke(Color.primary.opacity(0.08), lineWidth: 1)
        )
    }

    private func guideStepRow(number: String, text: String) -> some View {
        HStack(alignment: .top, spacing: 8) {
            Text(number)
                .font(.caption2.weight(.bold))
                .foregroundStyle(.white)
                .frame(width: 18, height: 18)
                .background(Color.accentColor)
                .clipShape(Circle())
            Text(text)
                .font(.callout)
                .fixedSize(horizontal: false, vertical: true)
        }
    }

    private var quickLaunchRow: some View {
        HStack(spacing: 10) {
            Button {
                manager.openTvInBrowser()
            } label: {
                Label("เปิดหน้าจอทีวี (/tv)", systemImage: "tv.fill")
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, 4)
            }
            .buttonStyle(.borderedProminent)
            .controlSize(.large)

            Button {
                manager.openRemoteInBrowser()
            } label: {
                Label("เปิดรีโมต Host (/)", systemImage: "slider.horizontal.3")
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, 4)
            }
            .buttonStyle(.bordered)
            .controlSize(.large)
        }
    }

    private var qrConnectionCard: some View {
        HStack(spacing: 14) {
            Group {
                if let qrImage = QRCodeHelper.generate(from: manager.currentDisplayUrl, size: 280) {
                    Image(nsImage: qrImage)
                        .interpolation(.none)
                        .resizable()
                        .scaledToFit()
                } else {
                    Image(systemName: "qrcode")
                        .font(.system(size: 48))
                        .foregroundStyle(.secondary)
                }
            }
            .frame(width: 138, height: 138)
            .padding(8)
            .background(Color.white)
            .clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
            .overlay(
                RoundedRectangle(cornerRadius: 10, style: .continuous)
                    .stroke(Color.black.opacity(0.08), lineWidth: 1)
            )

            VStack(alignment: .leading, spacing: 8) {
                if manager.status?.tailscaleUrl != nil {
                    Picker("", selection: $manager.selectedNetworkTab) {
                        ForEach(NetworkTab.allCases) { tab in
                            Text(tab.label).tag(tab)
                        }
                    }
                    .pickerStyle(.segmented)
                    .labelsHidden()
                } else {
                    Text("ลิงก์ Wi-Fi ในบ้าน (LAN)")
                        .font(.caption.weight(.semibold))
                        .foregroundStyle(.secondary)
                }

                Text(manager.currentDisplayUrl)
                    .font(.system(.callout, design: .monospaced))
                    .textSelection(.enabled)
                    .lineLimit(2)
                    .fixedSize(horizontal: false, vertical: true)

                Button {
                    manager.copyJoinUrl()
                } label: {
                    Label(
                        manager.copiedFeedback ? "คัดลอกแล้ว!" : "คัดลอกลิงก์",
                        systemImage: manager.copiedFeedback ? "checkmark.circle.fill" : "doc.on.doc"
                    )
                }
                .buttonStyle(.bordered)
                .controlSize(.small)

                Text("ให้เพื่อนสแกน QR นี้จากมือถือเพื่อเลือกเพลงลงคิว")
                    .font(.caption)
                    .foregroundStyle(.secondary)
                    .fixedSize(horizontal: false, vertical: true)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
        .padding(14)
        .background(Color(nsColor: .controlBackgroundColor))
        .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
        .overlay(
            RoundedRectangle(cornerRadius: 12, style: .continuous)
                .stroke(Color.primary.opacity(0.08), lineWidth: 1)
        )
    }

    private var liveStatusStrip: some View {
        let tvOk = manager.status?.tvConnected ?? false
        let queueCount = manager.status?.queueCount ?? 0
        let nowTitle = manager.status?.nowPlayingTitle
        let slotTitle = manager.status?.activeSlotTitle

        return HStack(spacing: 8) {
            statusPill(
                icon: tvOk ? "tv.fill" : "tv",
                text: tvOk ? "จอ TV เชื่อมต่อแล้ว" : "รอเปิดจอ TV",
                tint: tvOk ? .green : .orange
            )

            statusPill(
                icon: "music.note.list",
                text: "คิวเพลง: \(queueCount)",
                tint: .blue
            )

            statusPill(
                icon: "sparkles",
                text: nowTitle ?? slotTitle ?? "ว่างอยู่",
                tint: .purple
            )
        }
    }

    private func statusPill(icon: String, text: String, tint: Color) -> some View {
        HStack(spacing: 5) {
            Image(systemName: icon)
                .foregroundStyle(tint)
            Text(text)
                .lineLimit(1)
                .truncationMode(.tail)
        }
        .font(.caption)
        .padding(.horizontal, 9)
        .padding(.vertical, 5)
        .frame(maxWidth: .infinity)
        .background(Color(nsColor: .controlBackgroundColor))
        .clipShape(RoundedRectangle(cornerRadius: 8, style: .continuous))
        .overlay(
            RoundedRectangle(cornerRadius: 8, style: .continuous)
                .stroke(Color.primary.opacity(0.08), lineWidth: 1)
        )
    }

    private var preventSleepBar: some View {
        HStack {
            Toggle(isOn: Binding(
                get: { manager.config.preventSleep },
                set: { manager.setPreventSleep($0) }
            )) {
                HStack(spacing: 6) {
                    Image(systemName: manager.isSleepPrevented ? "sun.max.fill" : "moon.zzz")
                        .foregroundStyle(manager.isSleepPrevented ? .yellow : .secondary)
                    Text("กัน Mac หลับระหว่างปาร์ตี้")
                        .font(.callout)
                }
            }
            .toggleStyle(.switch)

            Spacer()

            if manager.isSleepPrevented {
                Text("กำลังป้องกัน")
                    .font(.caption2.weight(.semibold))
                    .foregroundStyle(.green)
            }
        }
        .padding(.horizontal, 12)
        .padding(.vertical, 8)
        .background(Color(nsColor: .controlBackgroundColor))
        .clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
    }

    private var footerLogSection: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack {
                Button {
                    withAnimation(.easeInOut(duration: 0.15)) {
                        ui.showLogs.toggle()
                    }
                } label: {
                    Label(
                        ui.showLogs ? "ซ่อน Log เซิร์ฟเวอร์" : "ดู Log เซิร์ฟเวอร์",
                        systemImage: ui.showLogs ? "chevron.up" : "terminal"
                    )
                    .font(.caption)
                }
                .buttonStyle(.plain)
                .foregroundStyle(.secondary)

                Spacer()

                if ui.showLogs {
                    Button {
                        manager.copyLogs()
                        ui.copiedLogs = true
                        Task { @MainActor in
                            try? await Task.sleep(nanoseconds: 1_800_000_000)
                            ui.copiedLogs = false
                        }
                    } label: {
                        Label(ui.copiedLogs ? "คัดลอกแล้ว" : "คัดลอก Log", systemImage: "doc.on.doc")
                            .font(.caption)
                    }
                    .buttonStyle(.bordered)
                    .controlSize(.mini)
                }
            }

            if ui.showLogs {
                ScrollViewReader { proxy in
                    ScrollView {
                        LazyVStack(alignment: .leading, spacing: 2) {
                            ForEach(Array(manager.logs.enumerated()), id: \.offset) { idx, line in
                                Text(line)
                                    .font(.system(size: 11, design: .monospaced))
                                    .textSelection(.enabled)
                                    .frame(maxWidth: .infinity, alignment: .leading)
                                    .id(idx)
                            }
                        }
                        .padding(8)
                    }
                    .frame(height: 150)
                    .background(Color.black.opacity(0.85))
                    .foregroundStyle(Color.green.opacity(0.92))
                    .clipShape(RoundedRectangle(cornerRadius: 8, style: .continuous))
                    .onChange(of: manager.logs.count) { count in
                        if count > 0 {
                            proxy.scrollTo(count - 1, anchor: .bottom)
                        }
                    }
                }
            }
        }
    }

    private var statusColor: Color {
        switch manager.phase {
        case .stopped: return .secondary
        case .starting, .stopping: return .orange
        case .running: return .green
        case .failed: return .red
        }
    }

    private var primaryButtonTitle: String {
        switch manager.phase {
        case .stopped, .failed: return "เริ่มเซิร์ฟเวอร์"
        case .starting: return "กำลังเริ่มเซิร์ฟเวอร์..."
        case .running: return "หยุดเซิร์ฟเวอร์"
        case .stopping: return "กำลังหยุด..."
        }
    }
}
