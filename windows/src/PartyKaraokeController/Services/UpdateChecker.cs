using System.Net.Http;
using System.Text.Json;

namespace PartyKaraokeController.Services;

public sealed record UpdateCheckResult(
    bool Success,
    bool HasUpdate,
    string CurrentVersion,
    string? LatestVersion,
    string? ReleaseUrl,
    string Message
);

public static class UpdateChecker
{
    private const string LatestReleaseApiUrl = "https://api.github.com/repos/SurakTH/yt-party-stage/releases/latest";
    private const string FallbackReleasePageUrl = "https://github.com/SurakTH/yt-party-stage/releases/latest";

    public static int CompareSemVer(string? current, string? latest)
    {
        var cur = ParseParts(current);
        var lat = ParseParts(latest);
        for (var i = 0; i < 3; i++)
        {
            if (cur[i] != lat[i])
            {
                return cur[i].CompareTo(lat[i]);
            }
        }
        return 0;
    }

    private static int[] ParseParts(string? version)
    {
        if (string.IsNullOrWhiteSpace(version)) return [0, 0, 0];

        var cleaned = version.Trim().TrimStart('v', 'V');
        var dashIdx = cleaned.IndexOf('-');
        if (dashIdx >= 0) cleaned = cleaned[..dashIdx];
        var plusIdx = cleaned.IndexOf('+');
        if (plusIdx >= 0) cleaned = cleaned[..plusIdx];

        var tokens = cleaned.Split('.');
        var parts = new int[3];
        for (var i = 0; i < Math.Min(3, tokens.Length); i++)
        {
            if (int.TryParse(tokens[i], out var num) && num >= 0)
            {
                parts[i] = num;
            }
        }
        return parts;
    }

    public static async Task<UpdateCheckResult> CheckLatestReleaseAsync(
        string currentVersion,
        CancellationToken ct = default
    )
    {
        try
        {
            using var client = new HttpClient { Timeout = TimeSpan.FromSeconds(6) };
            client.DefaultRequestHeaders.UserAgent.ParseAdd($"PartyKaraokeController/{currentVersion}");
            client.DefaultRequestHeaders.Accept.ParseAdd("application/vnd.github+json");

            using var resp = await client.GetAsync(LatestReleaseApiUrl, ct);
            if (!resp.IsSuccessStatusCode)
            {
                return new UpdateCheckResult(
                    Success: false,
                    HasUpdate: false,
                    CurrentVersion: currentVersion,
                    LatestVersion: null,
                    ReleaseUrl: FallbackReleasePageUrl,
                    Message: $"ไม่สามารถตรวจสอบเวอร์ชันได้ (HTTP {(int)resp.StatusCode})"
                );
            }

            var json = await resp.Content.ReadAsStringAsync(ct);
            using var doc = JsonDocument.Parse(json);
            var root = doc.RootElement;

            var tagName = root.TryGetProperty("tag_name", out var tagEl) && tagEl.ValueKind == JsonValueKind.String
                ? tagEl.GetString()
                : null;
            var htmlUrl = root.TryGetProperty("html_url", out var urlEl) && urlEl.ValueKind == JsonValueKind.String
                ? urlEl.GetString()
                : FallbackReleasePageUrl;

            if (string.IsNullOrWhiteSpace(tagName))
            {
                return new UpdateCheckResult(
                    Success: false,
                    HasUpdate: false,
                    CurrentVersion: currentVersion,
                    LatestVersion: null,
                    ReleaseUrl: htmlUrl ?? FallbackReleasePageUrl,
                    Message: "ไม่พบข้อมูลเวอร์ชันล่าสุดจาก GitHub"
                );
            }

            var latestClean = tagName.Trim().TrimStart('v', 'V');
            var hasUpdate = CompareSemVer(currentVersion, latestClean) < 0;

            return new UpdateCheckResult(
                Success: true,
                HasUpdate: hasUpdate,
                CurrentVersion: currentVersion,
                LatestVersion: latestClean,
                ReleaseUrl: htmlUrl ?? FallbackReleasePageUrl,
                Message: hasUpdate
                    ? $"พบเวอร์ชันใหม่ v{latestClean} (ปัจจุบัน v{currentVersion})"
                    : $"คุณใช้งานเวอร์ชันล่าสุดแล้ว (v{currentVersion})"
            );
        }
        catch (OperationCanceledException)
        {
            return new UpdateCheckResult(
                Success: false,
                HasUpdate: false,
                CurrentVersion: currentVersion,
                LatestVersion: null,
                ReleaseUrl: FallbackReleasePageUrl,
                Message: "หมดเวลาเชื่อมต่อ GitHub (Timeout)"
            );
        }
        catch (Exception ex)
        {
            return new UpdateCheckResult(
                Success: false,
                HasUpdate: false,
                CurrentVersion: currentVersion,
                LatestVersion: null,
                ReleaseUrl: FallbackReleasePageUrl,
                Message: $"ไม่สามารถเชื่อมต่อ GitHub ได้: {ex.Message}"
            );
        }
    }
}
