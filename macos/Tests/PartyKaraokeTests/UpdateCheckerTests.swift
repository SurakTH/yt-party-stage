import XCTest
@testable import PartyKaraokeCore

final class UpdateCheckerTests: XCTestCase {
    func testCompareSemVerOrdersVersionsAccurately() {
        XCTAssertEqual(UpdateChecker.compareSemVer("2.1.0", "2.2.0"), -1)
        XCTAssertEqual(UpdateChecker.compareSemVer("v2.2.0", "2.2.0"), 0)
        XCTAssertEqual(UpdateChecker.compareSemVer("V2.2.0", "v2.2.0"), 0)
        XCTAssertEqual(UpdateChecker.compareSemVer("2.3.0", "2.2.0"), 1)
        XCTAssertEqual(UpdateChecker.compareSemVer("2.2.0-beta.1", "2.2.0"), 0)
        XCTAssertEqual(UpdateChecker.compareSemVer("2.2.0+build.12", "2.2.0"), 0)
        XCTAssertEqual(UpdateChecker.compareSemVer("1.9.9", "1.10.0"), -1)
        XCTAssertEqual(UpdateChecker.compareSemVer(nil, "1.0.0"), -1)
        XCTAssertEqual(UpdateChecker.compareSemVer("", ""), 0)
    }

    func testParseReleasePayloadDetectsNewerVersion() throws {
        let json = """
        {
          "tag_name": "v2.3.0",
          "html_url": "https://github.com/SurakTH/yt-party-stage/releases/tag/v2.3.0"
        }
        """
        let data = try XCTUnwrap(json.data(using: .utf8))
        let result = UpdateChecker.parseReleasePayload(data, currentVersion: "2.2.1")

        XCTAssertTrue(result.success)
        XCTAssertTrue(result.hasUpdate)
        XCTAssertEqual(result.currentVersion, "2.2.1")
        XCTAssertEqual(result.latestVersion, "2.3.0")
        XCTAssertEqual(result.releaseUrl.absoluteString, "https://github.com/SurakTH/yt-party-stage/releases/tag/v2.3.0")
        XCTAssertTrue(result.message.contains("v2.3.0"))
    }

    func testParseReleasePayloadDetectsUpToDate() throws {
        let json = """
        {
          "tag_name": "v2.2.1",
          "html_url": "https://github.com/SurakTH/yt-party-stage/releases/tag/v2.2.1"
        }
        """
        let data = try XCTUnwrap(json.data(using: .utf8))
        let result = UpdateChecker.parseReleasePayload(data, currentVersion: "2.2.1")

        XCTAssertTrue(result.success)
        XCTAssertFalse(result.hasUpdate)
        XCTAssertEqual(result.latestVersion, "2.2.1")
        XCTAssertTrue(result.message.contains("ล่าสุดแล้ว"))
    }

    func testParseReleasePayloadFallsBackOnInvalidUrlAndMissingTag() throws {
        let missingTagData = try XCTUnwrap("""
        { "html_url": "javascript:alert(1)" }
        """.data(using: .utf8))

        let missingResult = UpdateChecker.parseReleasePayload(missingTagData, currentVersion: "2.2.1")
        XCTAssertFalse(missingResult.success)
        XCTAssertFalse(missingResult.hasUpdate)
        XCTAssertNil(missingResult.latestVersion)
        XCTAssertEqual(missingResult.releaseUrl, UpdateChecker.fallbackReleasePageUrl)

        let invalidJsonData = try XCTUnwrap("not-json".data(using: .utf8))
        let invalidResult = UpdateChecker.parseReleasePayload(invalidJsonData, currentVersion: "2.2.1")
        XCTAssertFalse(invalidResult.success)
        XCTAssertEqual(invalidResult.releaseUrl, UpdateChecker.fallbackReleasePageUrl)
    }
}
