import XCTest
@testable import PartyKaraokeCore

final class ControllerStatusSnapshotTests: XCTestCase {
    func testDecodeControllerStatusParsesSchemaV1Payload() throws {
        let json = """
        {
          "ok": true,
          "schemaVersion": 1,
          "appVersion": "2.2.1",
          "port": 3456,
          "urls": {
            "tv": "http://localhost:3456/tv",
            "remote": "http://localhost:3456/",
            "lan": "http://192.168.1.50:3456",
            "tailscale": "http://100.88.1.12:3456",
            "active": "http://192.168.1.50:3456"
          },
          "summary": {
            "tvConnected": true,
            "queueCount": 5,
            "nowPlayingTitle": "ซ่อนกลิ่น",
            "activeSlotTitle": "คาราโอเกะ",
            "effectiveMode": "karaoke"
          }
        }
        """
        let data = try XCTUnwrap(json.data(using: .utf8))
        let snap = ControllerStatusSnapshot.decodeControllerStatus(
            from: data,
            fallbackPort: 3456,
            manifest: .default
        )

        XCTAssertNotNil(snap)
        XCTAssertEqual(snap?.appVersion, "2.2.1")
        XCTAssertEqual(snap?.port, 3456)
        XCTAssertEqual(snap?.tvUrl, "http://localhost:3456/tv")
        XCTAssertEqual(snap?.remoteUrl, "http://localhost:3456/")
        XCTAssertEqual(snap?.lanUrl, "http://192.168.1.50:3456")
        XCTAssertEqual(snap?.tailscaleUrl, "http://100.88.1.12:3456")
        XCTAssertEqual(snap?.tvConnected, true)
        XCTAssertEqual(snap?.queueCount, 5)
        XCTAssertEqual(snap?.nowPlayingTitle, "ซ่อนกลิ่น")
        XCTAssertEqual(snap?.activeSlotTitle, "คาราโอเกะ")
        XCTAssertEqual(snap?.effectiveMode, "karaoke")
    }

    func testDecodeControllerStatusReturnsNilWhenOkIsFalse() throws {
        let data = try XCTUnwrap(#"{ "ok": false }"#.data(using: .utf8))
        let snap = ControllerStatusSnapshot.decodeControllerStatus(
            from: data,
            fallbackPort: 3456,
            manifest: .default
        )
        XCTAssertNil(snap)
    }

    func testDecodeLegacyStateParsesApiStateFallback() throws {
        let json = """
        {
          "network": {
            "lanUrl": "http://192.168.1.88:3456",
            "tailscaleUrl": "",
            "activeUrl": "http://192.168.1.88:3456"
          },
          "playerState": { "tvConnected": false },
          "nowPlaying": null,
          "queue": [{ "id": "1" }, { "id": "2" }],
          "scheduleState": {
            "effectiveMode": "youtube_live",
            "activeSlot": { "title": "Countdown Live" }
          }
        }
        """
        let data = try XCTUnwrap(json.data(using: .utf8))
        let snap = ControllerStatusSnapshot.decodeLegacyState(
            from: data,
            fallbackPort: 3456,
            manifest: .default
        )

        XCTAssertNotNil(snap)
        XCTAssertNil(snap?.appVersion)
        XCTAssertNil(snap?.tailscaleUrl)
        XCTAssertEqual(snap?.lanUrl, "http://192.168.1.88:3456")
        XCTAssertEqual(snap?.tvConnected, false)
        XCTAssertEqual(snap?.queueCount, 2)
        XCTAssertEqual(snap?.activeSlotTitle, "Countdown Live")
        XCTAssertEqual(snap?.effectiveMode, "youtube_live")
    }
}
