using System.Diagnostics;
using System.IO;
using Drawing = System.Drawing;

namespace PartyKaraokeController.Services;

public static class BrowserLauncher
{
    public static string BuildKioskArguments(string url, Drawing.Rectangle? targetBounds = null)
    {
        if (targetBounds.HasValue)
        {
            var b = targetBounds.Value;
            return $"--app=\"{url}\" --new-window --window-position={b.X},{b.Y} --window-size={b.Width},{b.Height} --start-fullscreen";
        }
        return $"--app=\"{url}\" --new-window --start-fullscreen";
    }

    public static string? FindChromiumBrowserExecutable()
    {
        var programFilesX86 = Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86);
        var programFiles = Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles);
        var localAppData = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);

        var candidates = new[]
        {
            Path.Combine(programFilesX86, "Microsoft", "Edge", "Application", "msedge.exe"),
            Path.Combine(programFiles, "Microsoft", "Edge", "Application", "msedge.exe"),
            Path.Combine(programFiles, "Google", "Chrome", "Application", "chrome.exe"),
            Path.Combine(programFilesX86, "Google", "Chrome", "Application", "chrome.exe"),
            Path.Combine(localAppData, "Google", "Chrome", "Application", "chrome.exe")
        };

        return candidates.FirstOrDefault(path => !string.IsNullOrWhiteSpace(path) && File.Exists(path));
    }

    public static void OpenTv(
        string url,
        bool kioskMode,
        string? tvMonitorDevice = null,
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
                    var procName = Path.GetFileNameWithoutExtension(browserPath);
                    var targetBounds = MonitorHelper.ResolveTargetBounds(tvMonitorDevice);
                    var beforeHandles = NativeInterop.SnapshotVisibleTopLevelWindows(procName);

                    Process.Start(new ProcessStartInfo
                    {
                        FileName = browserPath,
                        Arguments = BuildKioskArguments(url, targetBounds),
                        UseShellExecute = true
                    });

                    if (targetBounds.HasValue)
                    {
                        _ = NativeInterop.MoveNewBrowserWindowToBoundsAsync(
                            procName,
                            targetBounds.Value,
                            beforeHandles
                        );
                    }

                    var monLabel = MonitorHelper.GetTargetSummaryLabel(tvMonitorDevice);
                    log?.Invoke($"[Controller] เปิดหน้าจอ TV โหมดเต็มจอ (Kiosk) บน {monLabel}: {url}");
                    return;
                }
                catch (Exception ex)
                {
                    log?.Invoke($"[Controller] เปิด Kiosk ไม่สำเร็จ ({ex.Message}) — สลับไปใช้ Browser หลัก");
                }
            }
            else
            {
                log?.Invoke("[Controller] ไม่พบ Microsoft Edge / Google Chrome สำหรับ Kiosk — สลับไปใช้ Browser หลัก");
            }
        }

        OpenUrl(url);
    }

    public static void OpenUrl(string url)
    {
        if (string.IsNullOrWhiteSpace(url)) return;
        Process.Start(new ProcessStartInfo
        {
            FileName = url,
            UseShellExecute = true
        });
    }

    public static void OpenFolderInExplorer(string dirPath)
    {
        if (string.IsNullOrWhiteSpace(dirPath)) return;
        Directory.CreateDirectory(dirPath);
        Process.Start(new ProcessStartInfo
        {
            FileName = "explorer.exe",
            Arguments = $"\"{dirPath}\"",
            UseShellExecute = true
        });
    }
}
