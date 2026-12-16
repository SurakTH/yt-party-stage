using PartyKaraokeController.Models;
using Xunit;

namespace PartyKaraokeController.Tests;

public sealed class ControllerStatusSnapshotTests
{
    [Fact]
    public void DecodeControllerStatus_ParsesSchemaV1Payload()
    {
        var json = """
            {
              "ok": true,
              "schemaVersion": 1,
              "appVersion": "2.1.0",
              "port": 3456,
              "urls": {
                "tv": "http://localhost:3456/tv",
                "remote": "http://localhost:3456/",
                "lan": "http://192.168.1.50:3456",
                "tailscale": "http://100.88.1.12:3456",
                "active": "http://192.168.1.50:3456"
              },
              "summary": {
                "tvConnected": true,
                "queueCount": 5,
                "nowPlayingTitle": "ซ่อนกลิ่น",
                "activeSlotTitle": "คาราโอเกะ",
                "effectiveMode": "karaoke"
              }
            }
            """;

        var snap = ControllerStatusSnapshot.DecodeControllerStatus(json, 3456, EngineManifest.Default);

        Assert.NotNull(snap);
        Assert.Equal("2.1.0", snap.AppVersion);
        Assert.Equal(3456, snap.Port);
        Assert.Equal("http://192.168.1.50:3456", snap.LanUrl);
        Assert.Equal("http://100.88.1.12:3456", snap.TailscaleUrl);
        Assert.True(snap.TvConnected);
        Assert.Equal(5, snap.QueueCount);
        Assert.Equal("ซ่อนกลิ่น", snap.NowPlayingTitle);
        Assert.Equal("คาราโอเกะ", snap.ActiveSlotTitle);
        Assert.Equal("karaoke", snap.EffectiveMode);
    }

    [Fact]
    public void DecodeControllerStatus_ReturnsNull_WhenOkIsFalse()
    {
        var json = """{ "ok": false }""";
        var snap = ControllerStatusSnapshot.DecodeControllerStatus(json, 3456, EngineManifest.Default);
        Assert.Null(snap);
    }

    [Fact]
    public void DecodeLegacyState_ParsesApiStateFallback()
    {
        var json = """
            {
              "network": {
                "lanUrl": "http://192.168.1.88:3456",
                "tailscaleUrl": "",
                "activeUrl": "http://192.168.1.88:3456"
              },
              "playerState": { "tvConnected": false },
              "nowPlaying": null,
              "queue": [{ "id": "1" }, { "id": "2" }],
              "scheduleState": {
                "effectiveMode": "youtube_live",
                "activeSlot": { "title": "Countdown Live" }
              }
            }
            """;

        var snap = ControllerStatusSnapshot.DecodeLegacyState(json, 3456, EngineManifest.Default);

        Assert.NotNull(snap);
        Assert.Null(snap.AppVersion);
        Assert.Null(snap.TailscaleUrl);
        Assert.Equal("http://192.168.1.88:3456", snap.LanUrl);
        Assert.False(snap.TvConnected);
        Assert.Equal(2, snap.QueueCount);
        Assert.Equal("Countdown Live", snap.ActiveSlotTitle);
        Assert.Equal("youtube_live", snap.EffectiveMode);
    }
}
