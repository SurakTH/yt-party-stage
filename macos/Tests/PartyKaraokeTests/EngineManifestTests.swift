import XCTest
@testable import PartyKaraokeCore

final class EngineManifestTests: XCTestCase {
    private var tempDir: URL!

    override func setUpWithError() throws {
        tempDir = FileManager.default.temporaryDirectory
            .appendingPathComponent("pk-manifest-\(UUID().uuidString)", isDirectory: true)
        try FileManager.default.createDirectory(at: tempDir, withIntermediateDirectories: true)
    }

    override func tearDownWithError() throws {
        if let tempDir, FileManager.default.fileExists(atPath: tempDir.path) {
            try? FileManager.default.removeItem(at: tempDir)
        }
    }

    func testLoadReadsEngineJsonWhenPresent() throws {
        let json = """
        {
          "schemaVersion": 1,
          "appVersion": "2.2.1",
          "entry": "server/index.js",
          "statusPath": "/api/controller/status",
          "fallbackStatusPath": "/api/state",
          "tvPath": "/tv",
          "remotePath": "/"
        }
        """
        try json.write(
            to: tempDir.appendingPathComponent("engine.json"),
            atomically: true,
            encoding: .utf8
        )

        let manifest = EngineManifest.load(from: tempDir)
        XCTAssertEqual(manifest.schemaVersion, 1)
        XCTAssertEqual(manifest.appVersion, "2.2.1")
        XCTAssertEqual(manifest.entry, "server/index.js")
        XCTAssertEqual(manifest.statusPath, "/api/controller/status")
    }

    func testLoadFallsBackToPackageJsonVersionWhenEngineJsonMissing() throws {
        let pkgJson = #"{ "name": "party-karaoke", "version": "2.4.5" }"#
        try pkgJson.write(
            to: tempDir.appendingPathComponent("package.json"),
            atomically: true,
            encoding: .utf8
        )

        let manifest = EngineManifest.load(from: tempDir)
        XCTAssertEqual(manifest.appVersion, "2.4.5")
        XCTAssertEqual(manifest.entry, "server/index.js")
    }

    func testLoadReturnsDefaultWhenBothFilesMissing() {
        let manifest = EngineManifest.load(from: tempDir)
        XCTAssertEqual(manifest.appVersion, "0.0.0")
        XCTAssertEqual(manifest.statusPath, "/api/controller/status")
    }
}
