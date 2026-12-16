import Foundation

public struct UpdateCheckResult: Equatable, Sendable {
    public let success: Bool
    public let hasUpdate: Bool
    public let currentVersion: String
    public let latestVersion: String?
    public let releaseUrl: URL
    public let message: String

    public init(
        success: Bool,
        hasUpdate: Bool,
        currentVersion: String,
        latestVersion: String?,
        releaseUrl: URL,
        message: String
    ) {
        self.success = success
        self.hasUpdate = hasUpdate
        self.currentVersion = currentVersion
        self.latestVersion = latestVersion
        self.releaseUrl = releaseUrl
        self.message = message
    }
}

public enum UpdateChecker {
    public static let latestReleaseApiUrl = URL(string: "https://api.github.com/repos/SurakTH/yt-party-stage/releases/latest")!
    public static let fallbackReleasePageUrl = URL(string: "https://github.com/SurakTH/yt-party-stage/releases/latest")!

    public static func compareSemVer(_ current: String?, _ latest: String?) -> Int {
        let cur = parseParts(current)
        let lat = parseParts(latest)
        for i in 0..<3 {
            if cur[i] != lat[i] {
                return cur[i] < lat[i] ? -1 : 1
            }
        }
        return 0
    }

    private static func parseParts(_ version: String?) -> [Int] {
        guard let raw = version?.trimmingCharacters(in: .whitespacesAndNewlines),
              !raw.isEmpty else {
            return [0, 0, 0]
        }

        var cleaned = raw
        if cleaned.hasPrefix("v") || cleaned.hasPrefix("V") {
            cleaned.removeFirst()
        }
        if let dashIdx = cleaned.firstIndex(of: "-") {
            cleaned = String(cleaned[..<dashIdx])
        }
        if let plusIdx = cleaned.firstIndex(of: "+") {
            cleaned = String(cleaned[..<plusIdx])
        }

        let tokens = cleaned.split(separator: ".", omittingEmptySubsequences: false)
        var parts = [0, 0, 0]
        for i in 0..<min(3, tokens.count) {
            if let num = Int(tokens[i]), num >= 0 {
                parts[i] = num
            }
        }
        return parts
    }

    public static func parseReleasePayload(_ data: Data, currentVersion: String) -> UpdateCheckResult {
        guard let json = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else {
            return UpdateCheckResult(
                success: false,
                hasUpdate: false,
                currentVersion: currentVersion,
                latestVersion: nil,
                releaseUrl: fallbackReleasePageUrl,
                message: "ไม่สามารถอ่านข้อมูลเวอร์ชันจาก GitHub ได้"
            )
        }

        let releaseUrl = validatedHttpUrl(from: json["html_url"] as? String) ?? fallbackReleasePageUrl
        guard let rawTag = (json["tag_name"] as? String)?.trimmingCharacters(in: .whitespacesAndNewlines),
              !rawTag.isEmpty else {
            return UpdateCheckResult(
                success: false,
                hasUpdate: false,
                currentVersion: currentVersion,
                latestVersion: nil,
                releaseUrl: releaseUrl,
                message: "ไม่พบข้อมูลเวอร์ชันล่าสุดจาก GitHub"
            )
        }

        var latestClean = rawTag
        if latestClean.hasPrefix("v") || latestClean.hasPrefix("V") {
            latestClean.removeFirst()
        }

        let hasUpdate = compareSemVer(currentVersion, latestClean) < 0
        let message = hasUpdate
            ? "พบเวอร์ชันใหม่ v\(latestClean) (ปัจจุบัน v\(currentVersion))"
            : "คุณใช้งานเวอร์ชันล่าสุดแล้ว (v\(currentVersion))"

        return UpdateCheckResult(
            success: true,
            hasUpdate: hasUpdate,
            currentVersion: currentVersion,
            latestVersion: latestClean,
            releaseUrl: releaseUrl,
            message: message
        )
    }

    public static func checkLatestRelease(
        currentVersion: String,
        session: URLSession = .shared
    ) async -> UpdateCheckResult {
        var req = URLRequest(url: latestReleaseApiUrl)
        req.timeoutInterval = 6
        req.setValue("PartyKaraokeController/\(currentVersion)", forHTTPHeaderField: "User-Agent")
        req.setValue("application/vnd.github+json", forHTTPHeaderField: "Accept")

        do {
            let (data, resp) = try await session.data(for: req)
            guard let http = resp as? HTTPURLResponse else {
                return UpdateCheckResult(
                    success: false,
                    hasUpdate: false,
                    currentVersion: currentVersion,
                    latestVersion: nil,
                    releaseUrl: fallbackReleasePageUrl,
                    message: "ไม่ได้รับการตอบกลับจาก GitHub"
                )
            }

            guard (200...299).contains(http.statusCode) else {
                return UpdateCheckResult(
                    success: false,
                    hasUpdate: false,
                    currentVersion: currentVersion,
                    latestVersion: nil,
                    releaseUrl: fallbackReleasePageUrl,
                    message: "ไม่สามารถตรวจสอบเวอร์ชันได้ (HTTP \(http.statusCode))"
                )
            }

            return parseReleasePayload(data, currentVersion: currentVersion)
        } catch is CancellationError {
            return UpdateCheckResult(
                success: false,
                hasUpdate: false,
                currentVersion: currentVersion,
                latestVersion: nil,
                releaseUrl: fallbackReleasePageUrl,
                message: "หมดเวลาเชื่อมต่อ GitHub (Timeout)"
            )
        } catch let urlErr as URLError where urlErr.code == .timedOut {
            return UpdateCheckResult(
                success: false,
                hasUpdate: false,
                currentVersion: currentVersion,
                latestVersion: nil,
                releaseUrl: fallbackReleasePageUrl,
                message: "หมดเวลาเชื่อมต่อ GitHub (Timeout)"
            )
        } catch {
            return UpdateCheckResult(
                success: false,
                hasUpdate: false,
                currentVersion: currentVersion,
                latestVersion: nil,
                releaseUrl: fallbackReleasePageUrl,
                message: "ไม่สามารถเชื่อมต่อ GitHub ได้: \(error.localizedDescription)"
            )
        }
    }

    private static func validatedHttpUrl(from raw: String?) -> URL? {
        guard let raw = raw?.trimmingCharacters(in: .whitespacesAndNewlines),
              !raw.isEmpty,
              let url = URL(string: raw),
              let scheme = url.scheme?.lowercased(),
              scheme == "https" || scheme == "http" else {
            return nil
        }
        return url
    }
}
