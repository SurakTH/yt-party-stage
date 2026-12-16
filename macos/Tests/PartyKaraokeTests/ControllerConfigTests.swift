import XCTest
@testable import PartyKaraokeCore

final class ControllerConfigTests: XCTestCase {
    private var tempDir: URL!

    override func setUpWithError() throws {
        tempDir = FileManager.default.temporaryDirectory
            .appendingPathComponent("pk-config-\(UUID().uuidString)", isDirectory: true)
        try FileManager.default.createDirectory(at: tempDir, withIntermediateDirectories: true)
    }

    override func tearDownWithError() throws {
        if let tempDir, FileManager.default.fileExists(atPath: tempDir.path) {
            try? FileManager.default.removeItem(at: tempDir)
        }
    }

    func testParsedEnvVarsParsesValidLinesAndSkipsCommentsAndInvalidKeys() {
        let raw = """
        # comment line
        SCRAPE_COOLDOWN_MS=1500

        CUSTOM_TOKEN=abc=123=xyz
        INVALID KEY=should-skip
        =missing-key
          TRIMMED_KEY = trimmed_value
        """

        let parsed = ControllerConfig.parsedEnvVars(from: raw)
        XCTAssertEqual(parsed.count, 3)
        XCTAssertEqual(parsed["SCRAPE_COOLDOWN_MS"], "1500")
        XCTAssertEqual(parsed["CUSTOM_TOKEN"], "abc=123=xyz")
        XCTAssertEqual(parsed["TRIMMED_KEY"], "trimmed_value")
    }

    func testSaveAndLoadRoundTripsAllPropertiesAndSetsSecurePermissions() throws {
        let fileURL = tempDir.appendingPathComponent("controller-config.json")
        let cfg = ControllerConfig(
            port: 4567,
            autoOpenTv: false,
            autoStartOnLaunch: true,
            preventSleep: false,
            youtubeApiKey: "AIzaTestKey",
            engineSourceMode: .custom,
            customEnginePath: "/tmp/yt-party-stage",
            customEnvVars: "FOO=bar"
        )

        try cfg.save(to: fileURL)
        let loaded = ControllerConfig.load(from: fileURL)

        XCTAssertEqual(loaded, cfg)

        let attrs = try FileManager.default.attributesOfItem(atPath: fileURL.path)
        let perms = (attrs[.posixPermissions] as? NSNumber)?.intValue
        XCTAssertEqual(perms, 0o600)
    }
}
