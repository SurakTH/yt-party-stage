using PartyKaraokeController.Services;
using Xunit;

namespace PartyKaraokeController.Tests;

public class XdgPathsTests
{
    [Fact]
    public void Resolve_UsesDefaultsWhenXdgVarsUnset()
    {
        var paths = XdgPaths.Resolve(null, null, "/home/tester");
        Assert.Equal("/home/tester/.config/party-karaoke", paths.ConfigDir);
        Assert.Equal("/home/tester/.config/party-karaoke/controller-config.json", paths.ConfigFilePath);
        Assert.Equal("/home/tester/.local/share/party-karaoke/data", paths.DataDir);
    }

    [Fact]
    public void Resolve_HonorsAbsoluteXdgOverrides()
    {
        var paths = XdgPaths.Resolve("/custom/cfg", "/custom/data", "/home/tester");
        Assert.Equal("/custom/cfg/party-karaoke", paths.ConfigDir);
        Assert.Equal("/custom/cfg/party-karaoke/controller-config.json", paths.ConfigFilePath);
        Assert.Equal("/custom/data/party-karaoke/data", paths.DataDir);
    }

    [Fact]
    public void Resolve_IgnoresRelativeXdgPaths()
    {
        var paths = XdgPaths.Resolve("relative/cfg", "relative/data", "/home/tester");
        Assert.Equal("/home/tester/.config/party-karaoke", paths.ConfigDir);
        Assert.Equal("/home/tester/.local/share/party-karaoke/data", paths.DataDir);
    }
}
