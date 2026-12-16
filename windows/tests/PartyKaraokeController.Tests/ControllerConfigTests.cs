using System.IO;
using PartyKaraokeController.Models;
using Xunit;

namespace PartyKaraokeController.Tests;

public sealed class ControllerConfigTests : IDisposable
{
    private readonly string _tempDir = Path.Combine(Path.GetTempPath(), $"pk-config-{Guid.NewGuid():N}");

    public ControllerConfigTests()
    {
        Directory.CreateDirectory(_tempDir);
    }

    [Fact]
    public void ParseEnvVars_ParsesValidLines_AndSkipsCommentsAndInvalidKeys()
    {
        var raw = """
            # comment line
            SCRAPE_COOLDOWN_MS=1500

            CUSTOM_TOKEN=abc=123=xyz
            INVALID KEY=should-skip
            =missing-key
              TRIMMED_KEY = trimmed_value
            """;

        var parsed = ControllerConfig.ParseEnvVars(raw);

        Assert.Equal(3, parsed.Count);
        Assert.Equal("1500", parsed["SCRAPE_COOLDOWN_MS"]);
        Assert.Equal("abc=123=xyz", parsed["CUSTOM_TOKEN"]);
        Assert.Equal("trimmed_value", parsed["TRIMMED_KEY"]);
    }

    [Fact]
    public void SaveAndLoad_RoundTripsAllProperties()
    {
        var path = Path.Combine(_tempDir, "controller-config.json");
        var cfg = new ControllerConfig
        {
            Port = 4567,
            AutoOpenTv = false,
            AutoStartOnLaunch = true,
            PreventSleep = false,
            MinimizeToTrayOnClose = false,
            TvMonitorDevice = @"\\.\DISPLAY2",
            YoutubeApiKey = "AIzaTestKey",
            EngineSourceMode = EngineSourceMode.Custom,
            CustomEnginePath = @"D:\dev\yt-party-stage",
            CustomEnvVars = "FOO=bar"
        };

        cfg.Save(path);
        var loaded = ControllerConfig.Load(path);

        Assert.Equal(4567, loaded.Port);
        Assert.False(loaded.AutoOpenTv);
        Assert.True(loaded.AutoStartOnLaunch);
        Assert.False(loaded.PreventSleep);
        Assert.False(loaded.MinimizeToTrayOnClose);
        Assert.Equal(@"\\.\DISPLAY2", loaded.TvMonitorDevice);
        Assert.Equal("AIzaTestKey", loaded.YoutubeApiKey);
        Assert.Equal(EngineSourceMode.Custom, loaded.EngineSourceMode);
        Assert.Equal(@"D:\dev\yt-party-stage", loaded.CustomEnginePath);
        Assert.Equal("FOO=bar", loaded.CustomEnvVars);
    }

    public void Dispose()
    {
        if (Directory.Exists(_tempDir))
        {
            Directory.Delete(_tempDir, recursive: true);
        }
    }
}
