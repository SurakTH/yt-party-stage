using PartyKaraokeController.Models;
using Xunit;

namespace PartyKaraokeController.Tests;

public class ControllerStatusSnapshotTests
{
    [Fact]
    public void DecodeControllerStatus_ParsesSchemaVersion1()
    {
        var json = """
            {
              "ok": true,
              "schemaVersion": 1,
              "appVersion": "2.3.2",
              "port": 3456,
              "urls": {
                "tv": "http://localhost:3456/tv",
                "remote": "http://localhost:3456/",
                "lan": "http://192.168.1.42:3456",
                "tailscale": "http://100.64.0.9:3456",
                "active": "http://192.168.1.42:3456"
              },
              "summary": {
                "tvConnected": true,
                "queueCount": 5,
                "nowPlayingTitle": "เพลงทดสอบภาษาไทย",
                "activeSlotTitle": "คาราโอเกะรอบดึก",
                "effectiveMode": "karaoke"
              }
            }
            """;

        var snap = ControllerStatusSnapshot.DecodeControllerStatus(json, 3456, EngineManifest.Default);
        Assert.NotNull(snap);
        Assert.Equal("2.3.2", snap.AppVersion);
        Assert.Equal("http://192.168.1.42:3456", snap.LanUrl);
        Assert.Equal("http://100.64.0.9:3456", snap.TailscaleUrl);
        Assert.True(snap.TvConnected);
        Assert.Equal(5, snap.QueueCount);
        Assert.Equal("เพลงทดสอบภาษาไทย", snap.NowPlayingTitle);
        Assert.Equal("คาราโอเกะรอบดึก", snap.ActiveSlotTitle);
    }

    [Fact]
    public void DecodeControllerStatus_ReturnsNullWhenOkIsFalseOrMalformed()
    {
        Assert.Null(ControllerStatusSnapshot.DecodeControllerStatus("{\"ok\":false}", 3456, EngineManifest.Default));
        Assert.Null(ControllerStatusSnapshot.DecodeControllerStatus("{invalid", 3456, EngineManifest.Default));
        Assert.Null(ControllerStatusSnapshot.DecodeControllerStatus("", 3456, EngineManifest.Default));
    }

    [Fact]
    public void DecodeLegacyState_FallbackWorks()
    {
        var json = """
            {
              "network": {
                "lanUrl": "http://192.168.1.10:3456",
                "tailscaleUrl": "",
                "activeUrl": "http://192.168.1.10:3456"
              },
              "playerState": { "tvConnected": true },
              "nowPlaying": { "title": "Legacy Song" },
              "queue": [{ "id": "1" }, { "id": "2" }],
              "scheduleState": {
                "effectiveMode": "live",
                "activeSlot": { "title": "Countdown 23:50" }
              }
            }
            """;

        var snap = ControllerStatusSnapshot.DecodeLegacyState(json, 3456, EngineManifest.Default);
        Assert.NotNull(snap);
        Assert.Equal("http://192.168.1.10:3456", snap.LanUrl);
        Assert.Null(snap.TailscaleUrl);
        Assert.True(snap.TvConnected);
        Assert.Equal(2, snap.QueueCount);
        Assert.Equal("Legacy Song", snap.NowPlayingTitle);
        Assert.Equal("Countdown 23:50", snap.ActiveSlotTitle);
        Assert.Equal("live", snap.EffectiveMode);
    }
}
