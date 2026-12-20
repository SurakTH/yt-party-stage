using System.Diagnostics;

namespace PartyKaraokeController.Services;

public static class BrowserLauncher
{
    private static readonly string[] ChromiumCandidates =
    [
        "google-chrome",
        "google-chrome-stable",
        "chromium",
        "chromium-browser",
        "microsoft-edge",
        "brave-browser"
    ];

    private static readonly string[] FallbackSearchDirs =
    [
        "/usr/bin",
        "/usr/local/bin",
        "/snap/bin"
    ];

    public static string[] BuildKioskArguments(string url) =>
    [
        $"--app={url}",
        "--new-window",
        "--start-fullscreen"
    ];

    public static string? FindChromiumBrowserExecutable(
        string? pathEnv = null,
        Func<string, bool>? fileExists = null
    )
    {
        var exists = fileExists ?? File.Exists;
        var dirs = new List<string>();
        var rawPath = pathEnv ?? Environment.GetEnvironmentVariable("PATH") ?? string.Empty;

        foreach (var dir in rawPath.Split(':', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries))
        {
            if (!dirs.Contains(dir, StringComparer.Ordinal))
            {
                dirs.Add(dir);
            }
        }

        foreach (var fallback in FallbackSearchDirs)
        {
            if (!dirs.Contains(fallback, StringComparer.Ordinal))
            {
                dirs.Add(fallback);
            }
        }

        foreach (var name in ChromiumCandidates)
        {
            foreach (var dir in dirs)
            {
                var candidate = Path.Combine(dir, name);
                if (exists(candidate))
                {
                    return candidate;
                }
            }
        }

        return null;
    }

    public static void OpenTv(
        string url,
        bool kioskMode,
        Action<string>? log = null
    )
    {
        if (string.IsNullOrWhiteSpace(url)) return;

        if (kioskMode)
        {
            var browserPath = FindChromiumBrowserExecutable();
            if (!string.IsNullOrEmpty(browserPath))
            {
                try
                {
                    var psi = new ProcessStartInfo
                    {
                        FileName = browserPath,
                        UseShellExecute = false,
                        CreateNoWindow = true
                    };
                    foreach (var arg in BuildKioskArguments(url))
                    {
                        psi.ArgumentList.Add(arg);
                    }

                    Process.Start(psi);
                    log?.Invoke($"[Controller] เปิดหน้าจอ TV โหมดเต็มจอ (Kiosk): {url}");
                    return;
                }
                catch (Exception ex)
                {
                    log?.Invoke($"[Controller] เปิด Kiosk ไม่สำเร็จ ({ex.Message}) — สลับไปใช้ Browser หลัก");
                }
            }
            else
            {
                log?.Invoke("[Controller] ไม่พบ Chrome / Chromium / Edge / Brave สำหรับ Kiosk — สลับไปใช้ Browser หลัก");
            }
        }

        OpenUrl(url, log);
    }

    public static void OpenUrl(string url, Action<string>? log = null)
    {
        if (string.IsNullOrWhiteSpace(url)) return;
        TryRunXdgOpen(url, log);
    }

    public static void OpenFolder(string dirPath, Action<string>? log = null)
    {
        if (string.IsNullOrWhiteSpace(dirPath)) return;
        Directory.CreateDirectory(dirPath);
        TryRunXdgOpen(dirPath, log);
    }

    private static void TryRunXdgOpen(string target, Action<string>? log)
    {
        try
        {
            var psi = new ProcessStartInfo
            {
                FileName = "xdg-open",
                UseShellExecute = false,
                CreateNoWindow = true
            };
            psi.ArgumentList.Add(target);
            Process.Start(psi);
        }
        catch (Exception ex)
        {
            log?.Invoke($"[Controller] เปิดด้วย xdg-open ไม่สำเร็จ: {ex.Message}");
        }
    }
}
