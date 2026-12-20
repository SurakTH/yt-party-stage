using PartyKaraokeController.Models;
using Xunit;

namespace PartyKaraokeController.Tests;

public class ControllerConfigTests
{
    [Fact]
    public void Defaults_AreSafeForLinuxDesktop()
    {
        var cfg = new ControllerConfig();
        Assert.Equal(3456, cfg.Port);
        Assert.True(cfg.AutoOpenTv);
        Assert.False(cfg.AutoStartOnLaunch);
        Assert.True(cfg.PreventSleep);
        Assert.False(cfg.MinimizeToTrayOnClose);
        Assert.Equal(EngineSourceMode.Bundled, cfg.EngineSourceMode);
        Assert.Equal(string.Empty, cfg.YoutubeApiKey);
    }

    [Fact]
    public void SaveAndLoad_RoundTripsAndSetsMode0600()
    {
        var tempDir = Path.Combine(Path.GetTempPath(), $"pk-cfg-{Guid.NewGuid():N}");
        var cfgPath = Path.Combine(tempDir, "controller-config.json");
        try
        {
            var original = new ControllerConfig
            {
                Port = 4567,
                AutoOpenTv = false,
                AutoStartOnLaunch = true,
                PreventSleep = false,
                MinimizeToTrayOnClose = true,
                YoutubeApiKey = "AIzaSyTEST123",
                EngineSourceMode = EngineSourceMode.Custom,
                CustomEnginePath = "/tmp/my-engine",
                CustomEnvVars = "HOST_PIN=9999"
            };

            original.Save(cfgPath);
            Assert.True(File.Exists(cfgPath));

            if (!OperatingSystem.IsWindows())
            {
                var mode = File.GetUnixFileMode(cfgPath);
                Assert.Equal(UnixFileMode.UserRead | UnixFileMode.UserWrite, mode);
            }

            var loaded = ControllerConfig.Load(cfgPath);
            Assert.Equal(original.Port, loaded.Port);
            Assert.Equal(original.AutoOpenTv, loaded.AutoOpenTv);
            Assert.Equal(original.AutoStartOnLaunch, loaded.AutoStartOnLaunch);
            Assert.Equal(original.PreventSleep, loaded.PreventSleep);
            Assert.Equal(original.MinimizeToTrayOnClose, loaded.MinimizeToTrayOnClose);
            Assert.Equal(original.YoutubeApiKey, loaded.YoutubeApiKey);
            Assert.Equal(original.EngineSourceMode, loaded.EngineSourceMode);
            Assert.Equal(original.CustomEnginePath, loaded.CustomEnginePath);
            Assert.Equal(original.CustomEnvVars, loaded.CustomEnvVars);
        }
        finally
        {
            if (Directory.Exists(tempDir))
            {
                Directory.Delete(tempDir, recursive: true);
            }
        }
    }

    [Fact]
    public void ParseEnvVars_IgnoresCommentsBlanksAndInvalidLines()
    {
        var raw = """
            # comment line
            HOST_PIN=5678
            CUSTOM_FLAG = true
            INVALID LINE
            BAD KEY=value
            =missingkey
            EMPTY_VAL=
            """;

        var parsed = ControllerConfig.ParseEnvVars(raw);
        Assert.Equal("5678", parsed["HOST_PIN"]);
        Assert.Equal("true", parsed["CUSTOM_FLAG"]);
        Assert.Equal("", parsed["EMPTY_VAL"]);
        Assert.Equal(3, parsed.Count);
    }
}
