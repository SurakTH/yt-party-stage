using PartyKaraokeController.Services;
using Xunit;
using Drawing = System.Drawing;

namespace PartyKaraokeController.Tests;

public sealed class BrowserLauncherTests
{
    [Fact]
    public void BuildKioskArguments_FormatsAppAndFullscreenFlags()
    {
        var args = BrowserLauncher.BuildKioskArguments("http://localhost:3456/tv");
        Assert.Equal("--app=\"http://localhost:3456/tv\" --new-window --start-fullscreen", args);
    }

    [Fact]
    public void BuildKioskArguments_IncludesMonitorPositionAndSize_WhenBoundsProvided()
    {
        var bounds = new Drawing.Rectangle(1920, 0, 1920, 1080);
        var args = BrowserLauncher.BuildKioskArguments("http://localhost:3456/tv", bounds);
        Assert.Equal(
            "--app=\"http://localhost:3456/tv\" --new-window --window-position=1920,0 --window-size=1920,1080 --start-fullscreen",
            args
        );
    }
}
