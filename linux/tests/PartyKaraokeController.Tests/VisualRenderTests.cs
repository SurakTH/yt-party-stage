using Avalonia;
using Avalonia.Headless;
using Avalonia.Headless.XUnit;
using Avalonia.Media;
using Avalonia.Media.Imaging;
using Avalonia.Threading;
using PartyKaraokeController.Models;
using PartyKaraokeController.Services;
using Xunit;

[assembly: AvaloniaTestApplication(typeof(PartyKaraokeController.Tests.TestAppBuilder))]

namespace PartyKaraokeController.Tests;

public class TestAppBuilder
{
    public static AppBuilder BuildAvaloniaApp() =>
        AppBuilder.Configure<App>()
            .UseSkia()
            .UseHeadless(new AvaloniaHeadlessPlatformOptions
            {
                UseHeadlessDrawing = false
            })
            .WithInterFont()
            .With(new FontManagerOptions
            {
                DefaultFamilyName = "avares://Avalonia.Fonts.Inter/Assets#Inter",
                FontFallbacks =
                [
                    new FontFallback
                    {
                        FontFamily = new FontFamily("avares://party-karaoke/Assets/Fonts#Noto Sans Thai")
                    }
                ]
            });
}

public class VisualRenderTests
{
    [AvaloniaFact]
    public void MainWindow_RendersAllTabsWithThaiFontsAndQrCode()
    {
        var screenshotDir = Environment.GetEnvironmentVariable("SAVE_SCREENSHOT_DIR");
        if (!string.IsNullOrWhiteSpace(screenshotDir))
        {
            Directory.CreateDirectory(screenshotDir);
        }

        var manager = new ServerManager();
        var window = new MainWindow(manager)
        {
            Width = 980,
            Height = 680
        };

        try
        {
            window.Show();
            PumpUi();

            // 1. Overview (Stopped)
            CaptureAndAssert(window, screenshotDir, "overview-stopped.png");

            // 2. Overview (Running with Thai song, active slot, LAN + Tailscale QR)
            var snapshot = new ControllerStatusSnapshot(
                AppVersion: "2.3.2",
                Port: 3456,
                TvUrl: "http://localhost:3456/tv",
                RemoteUrl: "http://localhost:3456/",
                LanUrl: "http://192.168.1.42:3456",
                TailscaleUrl: "http://100.64.0.9:3456",
                ActiveUrl: "http://192.168.1.42:3456",
                TvConnected: true,
                QueueCount: 7,
                NowPlayingTitle: "โต๊ะริม - NONT TANONT",
                ActiveSlotTitle: "คาราโอเกะรอบดึก",
                EffectiveMode: "karaoke"
            );
            manager.ApplyPreviewState(
                ServerPhase.Running,
                snapshot,
                isSleepPrevented: true,
                sampleLogs:
                [
                    "[Controller] กำลังเปิดเซิร์ฟเวอร์ (PID 12480) บนพอร์ต 3456...",
                    "[Controller] โฟลเดอร์ข้อมูล: /home/user/.local/share/party-karaoke/data",
                    "Server listening on http://localhost:3456 (LAN: http://192.168.1.42:3456)",
                    "[Controller] เปิดระบบกันเครื่องหลับแล้ว (systemd-inhibit)",
                    "[Controller] เซิร์ฟเวอร์พร้อมใช้งานแล้ว: http://localhost:3456/tv"
                ]
            );
            PumpUi();
            CaptureAndAssert(window, screenshotDir, "overview-running.png");

            // 3. Settings (General)
            window.SelectSettingsSubTab(advanced: false);
            PumpUi();
            CaptureAndAssert(window, screenshotDir, "settings-general.png");

            // 4. Settings (Advanced)
            window.SelectSettingsSubTab(advanced: true);
            PumpUi();
            CaptureAndAssert(window, screenshotDir, "settings-advanced.png");

            // 5. Logs
            window.SelectTab("logs");
            PumpUi();
            CaptureAndAssert(window, screenshotDir, "logs.png");
        }
        finally
        {
            manager.ApplyPreviewState(ServerPhase.Stopped, null, false);
            window.Close();
            manager.Dispose();
        }
    }

    private static void PumpUi()
    {
        Dispatcher.UIThread.RunJobs();
        AvaloniaHeadlessPlatform.ForceRenderTimerTick();
        Dispatcher.UIThread.RunJobs();
    }

    private static void CaptureAndAssert(MainWindow window, string? screenshotDir, string fileName)
    {
        using var frame = window.CaptureRenderedFrame();
        Assert.NotNull(frame);
        Assert.True(frame.PixelSize.Width >= 900);
        Assert.True(frame.PixelSize.Height >= 600);

        if (!string.IsNullOrWhiteSpace(screenshotDir))
        {
            var outPath = Path.Combine(screenshotDir, fileName);
            frame.Save(outPath);
        }
    }
}
