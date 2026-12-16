import AppKit
import Combine
import PartyKaraokeCore
import SwiftUI

@main
struct PartyKaraokeApp {
    static func main() {
        let app = NSApplication.shared
        let delegate = AppDelegate()
        app.delegate = delegate
        app.run()
    }
}

@MainActor
final class AppDelegate: NSObject, NSApplicationDelegate, NSWindowDelegate {
    private let manager = ServerManager()
    private let uiState = ContentUIState()
    private var mainWindow: NSWindow?
    private var statusItem: NSStatusItem?
    private var cancellables: Set<AnyCancellable> = []

    func applicationDidFinishLaunching(_ notification: Notification) {
        NSApp.setActivationPolicy(.regular)
        setupMainMenu()
        setupStatusItem()
        setupMainWindow()
        bindMenuUpdates()

        if manager.config.autoStartOnLaunch {
            manager.startServer()
        }
    }

    func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows flag: Bool) -> Bool {
        showMainWindow()
        return true
    }

    func applicationShouldTerminate(_ sender: NSApplication) -> NSApplication.TerminateReply {
        guard manager.phase.isRunning else {
            return .terminateNow
        }

        NSApp.activate(ignoringOtherApps: true)
        let alert = NSAlert()
        alert.alertStyle = .warning
        alert.messageText = "เซิร์ฟเวอร์คาราโอเกะกำลังทำงานอยู่"
        alert.informativeText = "หากออกจากแอปตอนนี้ หน้าจอทีวีและมือถือของเพื่อนจะหลุดการเชื่อมต่อ ต้องการหยุดเซิร์ฟเวอร์และออกจาก Party Karaoke ใช่ไหม?"
        alert.addButton(withTitle: "หยุดและออกจากแอป")
        let cancelBtn = alert.addButton(withTitle: "ยกเลิก")
        cancelBtn.keyEquivalent = "\u{1b}"

        return alert.runModal() == .alertFirstButtonReturn ? .terminateNow : .terminateCancel
    }

    func applicationWillTerminate(_ notification: Notification) {
        manager.stopServerSyncForQuit()
    }

    func windowShouldClose(_ sender: NSWindow) -> Bool {
        if manager.phase.isRunning || manager.phase == .starting {
            // Hide window instead of quitting so the karaoke server stays alive in the Menu Bar
            sender.orderOut(nil)
            return false
        }
        NSApp.terminate(nil)
        return false
    }

    // MARK: - Window & Menu Bar Setup

    private func setupMainWindow() {
        let contentView = ContentView(manager: manager, ui: uiState)
        let hostingController = NSHostingController(rootView: contentView)
        let window = NSWindow(contentViewController: hostingController)
        window.title = "Party Karaoke"
        window.styleMask = [.titled, .closable, .miniaturizable, .resizable]
        window.setContentSize(NSSize(width: 490, height: 610))
        window.center()
        window.isReleasedWhenClosed = false
        window.delegate = self
        self.mainWindow = window
        showMainWindow()
    }

    @objc private func showMainWindow() {
        guard let window = mainWindow else { return }
        window.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps: true)
    }

    private func setupStatusItem() {
        let item = NSStatusBar.system.statusItem(withLength: NSStatusItem.variableLength)
        self.statusItem = item
        rebuildStatusMenu()
    }

    private func bindMenuUpdates() {
        Publishers.CombineLatest3(manager.$phase, manager.$status, manager.$selectedNetworkTab)
            .receive(on: RunLoop.main)
            .sink { [weak self] _, _, _ in
                self?.rebuildStatusMenu()
            }
            .store(in: &cancellables)
    }

    private func rebuildStatusMenu() {
        guard let item = statusItem else { return }

        if let button = item.button {
            let symbolName = manager.phase.isRunning ? "music.mic.circle.fill" : "music.mic"
            let img = NSImage(systemSymbolName: symbolName, accessibilityDescription: "Party Karaoke")
            img?.isTemplate = true
            button.image = img
            button.toolTip = "Party Karaoke — \(manager.phase.titleText)"
        }

        let menu = NSMenu()

        let header = NSMenuItem(
            title: "Party Karaoke — \(manager.phase.titleText)",
            action: nil,
            keyEquivalent: ""
        )
        header.isEnabled = false
        menu.addItem(header)
        menu.addItem(.separator())

        let toggleTitle: String
        if manager.phase.isRunning {
            toggleTitle = "หยุดเซิร์ฟเวอร์"
        } else if manager.phase.isBusy {
            toggleTitle = manager.phase.titleText
        } else {
            toggleTitle = "เริ่มเซิร์ฟเวอร์"
        }
        let toggleItem = NSMenuItem(title: toggleTitle, action: #selector(toggleServerAction), keyEquivalent: "")
        toggleItem.target = self
        toggleItem.isEnabled = !manager.phase.isBusy
        menu.addItem(toggleItem)

        let tvItem = NSMenuItem(title: "เปิดหน้าจอทีวี (/tv)", action: #selector(openTvAction), keyEquivalent: "")
        tvItem.target = self
        tvItem.isEnabled = manager.phase.isRunning
        menu.addItem(tvItem)

        let remoteItem = NSMenuItem(title: "เปิดรีโมต Host (/)", action: #selector(openRemoteAction), keyEquivalent: "")
        remoteItem.target = self
        remoteItem.isEnabled = manager.phase.isRunning
        menu.addItem(remoteItem)

        let copyTitle = (manager.selectedNetworkTab == .tailscale && manager.status?.tailscaleUrl != nil)
            ? "คัดลอกลิงก์ Tailscale"
            : "คัดลอกลิงก์ Wi-Fi"
        let copyItem = NSMenuItem(title: copyTitle, action: #selector(copyUrlAction), keyEquivalent: "")
        copyItem.target = self
        copyItem.isEnabled = manager.phase.isRunning
        menu.addItem(copyItem)

        menu.addItem(.separator())

        let openWinItem = NSMenuItem(title: "เปิดหน้าต่างควบคุม", action: #selector(showMainWindow), keyEquivalent: "")
        openWinItem.target = self
        menu.addItem(openWinItem)

        let quitItem = NSMenuItem(title: "ออกจาก Party Karaoke", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
        menu.addItem(quitItem)

        item.menu = menu
    }

    private func setupMainMenu() {
        let mainMenu = NSMenu()

        // App Menu
        let appMenuItem = NSMenuItem()
        mainMenu.addItem(appMenuItem)
        let appMenu = NSMenu()
        let openAppMenuItem = NSMenuItem(title: "เปิดหน้าต่างควบคุม", action: #selector(showMainWindow), keyEquivalent: "0")
        openAppMenuItem.target = self
        appMenu.addItem(openAppMenuItem)
        let settingsMenuItem = NSMenuItem(title: "ตั้งค่า...", action: #selector(openSettingsAction), keyEquivalent: ",")
        settingsMenuItem.target = self
        appMenu.addItem(settingsMenuItem)
        let updateMenuItem = NSMenuItem(title: "ตรวจสอบเวอร์ชันใหม่...", action: #selector(checkForUpdatesAction), keyEquivalent: "")
        updateMenuItem.target = self
        appMenu.addItem(updateMenuItem)
        appMenu.addItem(.separator())
        appMenu.addItem(NSMenuItem(title: "ซ่อน Party Karaoke", action: #selector(NSApplication.hide(_:)), keyEquivalent: "h"))
        appMenu.addItem(.separator())
        appMenu.addItem(NSMenuItem(title: "ออกจาก Party Karaoke", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q"))
        appMenuItem.submenu = appMenu

        // Edit Menu (ensures Cmd+C / Cmd+V / Cmd+A work inside TextFields and SecureFields)
        let editMenuItem = NSMenuItem()
        mainMenu.addItem(editMenuItem)
        let editMenu = NSMenu(title: "Edit")
        editMenu.addItem(NSMenuItem(title: "Cut", action: #selector(NSText.cut(_:)), keyEquivalent: "x"))
        editMenu.addItem(NSMenuItem(title: "Copy", action: #selector(NSText.copy(_:)), keyEquivalent: "c"))
        editMenu.addItem(NSMenuItem(title: "Paste", action: #selector(NSText.paste(_:)), keyEquivalent: "v"))
        editMenu.addItem(NSMenuItem(title: "Select All", action: #selector(NSText.selectAll(_:)), keyEquivalent: "a"))
        editMenuItem.submenu = editMenu

        NSApp.mainMenu = mainMenu
    }

    // MARK: - Actions

    @objc private func openSettingsAction() {
        showMainWindow()
        if uiState.activeSettings == nil {
            uiState.activeSettings = SettingsUIState(config: manager.config)
        }
    }

    @objc private func checkForUpdatesAction() {
        showMainWindow()
        if let existing = uiState.activeSettings {
            existing.selectedTab = .advanced
            existing.checkForUpdates(currentVersion: manager.bundleAppVersion)
        } else {
            uiState.activeSettings = SettingsUIState(
                config: manager.config,
                initialTab: .advanced,
                autoCheckUpdates: true
            )
        }
    }

    @objc private func toggleServerAction() {
        if manager.phase.isRunning {
            manager.stopServer()
        } else {
            manager.startServer()
        }
    }

    @objc private func openTvAction() {
        manager.openTvInBrowser()
    }

    @objc private func openRemoteAction() {
        manager.openRemoteInBrowser()
    }

    @objc private func copyUrlAction() {
        manager.copyJoinUrl()
    }
}
