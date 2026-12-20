using PartyKaraokeController.Services;
using Xunit;

namespace PartyKaraokeController.Tests;

public class BrowserLauncherTests
{
    [Fact]
    public void BuildKioskArguments_ContainsAppNewWindowAndFullscreen()
    {
        var args = BrowserLauncher.BuildKioskArguments("http://localhost:3456/tv");
        Assert.Equal(
            ["--app=http://localhost:3456/tv", "--new-window", "--start-fullscreen"],
            args
        );
    }

    [Fact]
    public void FindChromiumBrowserExecutable_PrefersChromeThenChromium()
    {
        var foundChrome = BrowserLauncher.FindChromiumBrowserExecutable(
            pathEnv: "/opt/custom/bin",
            fileExists: p => p is "/opt/custom/bin/chromium" or "/usr/bin/google-chrome"
        );
        Assert.Equal("/usr/bin/google-chrome", foundChrome);

        var foundSnap = BrowserLauncher.FindChromiumBrowserExecutable(
            pathEnv: "",
            fileExists: p => p == "/snap/bin/chromium"
        );
        Assert.Equal("/snap/bin/chromium", foundSnap);

        var none = BrowserLauncher.FindChromiumBrowserExecutable(
            pathEnv: "/usr/bin",
            fileExists: _ => false
        );
        Assert.Null(none);
    }
}
