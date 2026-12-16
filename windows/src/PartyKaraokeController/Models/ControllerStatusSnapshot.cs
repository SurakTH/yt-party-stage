using System.Text.Json;

namespace PartyKaraokeController.Models;

public sealed record ControllerStatusSnapshot(
    string? AppVersion,
    int Port,
    string TvUrl,
    string RemoteUrl,
    string LanUrl,
    string? TailscaleUrl,
    string ActiveUrl,
    bool TvConnected,
    int QueueCount,
    string? NowPlayingTitle,
    string? ActiveSlotTitle,
    string EffectiveMode
)
{
    public static ControllerStatusSnapshot? DecodeControllerStatus(
        string json,
        int fallbackPort,
        EngineManifest manifest
    )
    {
        if (string.IsNullOrWhiteSpace(json))
        {
            return null;
        }

        try
        {
            using var doc = JsonDocument.Parse(json);
            var root = doc.RootElement;
            if (root.ValueKind != JsonValueKind.Object)
            {
                return null;
            }

            if (!root.TryGetProperty("ok", out var okEl) ||
                okEl.ValueKind != JsonValueKind.True)
            {
                return null;
            }

            var port = TryGetInt(root, "port") ?? fallbackPort;
            var defaultTv = $"http://localhost:{port}{NormalizePath(manifest.TvPath)}";
            var defaultRemote = $"http://localhost:{port}{NormalizePath(manifest.RemotePath)}";

            root.TryGetProperty("urls", out var urls);
            root.TryGetProperty("summary", out var summary);

            var lan = TryGetString(urls, "lan") ?? defaultRemote;
            var tailscale = NullIfEmpty(TryGetString(urls, "tailscale"));
            var active = TryGetString(urls, "active") ?? lan;

            return new ControllerStatusSnapshot(
                AppVersion: NullIfEmpty(TryGetString(root, "appVersion")),
                Port: port,
                TvUrl: TryGetString(urls, "tv") ?? defaultTv,
                RemoteUrl: TryGetString(urls, "remote") ?? defaultRemote,
                LanUrl: lan,
                TailscaleUrl: tailscale,
                ActiveUrl: active,
                TvConnected: TryGetBool(summary, "tvConnected") ?? false,
                QueueCount: TryGetInt(summary, "queueCount") ?? 0,
                NowPlayingTitle: NullIfEmpty(TryGetString(summary, "nowPlayingTitle")),
                ActiveSlotTitle: NullIfEmpty(TryGetString(summary, "activeSlotTitle")),
                EffectiveMode: NullIfEmpty(TryGetString(summary, "effectiveMode")) ?? "karaoke"
            );
        }
        catch
        {
            return null;
        }
    }

    public static ControllerStatusSnapshot? DecodeLegacyState(
        string json,
        int fallbackPort,
        EngineManifest manifest
    )
    {
        if (string.IsNullOrWhiteSpace(json))
        {
            return null;
        }

        try
        {
            using var doc = JsonDocument.Parse(json);
            var root = doc.RootElement;
            if (root.ValueKind != JsonValueKind.Object)
            {
                return null;
            }

            root.TryGetProperty("network", out var network);
            root.TryGetProperty("playerState", out var playerState);
            root.TryGetProperty("nowPlaying", out var nowPlaying);
            root.TryGetProperty("scheduleState", out var scheduleState);

            var queueCount = 0;
            if (root.TryGetProperty("queue", out var queueEl) && queueEl.ValueKind == JsonValueKind.Array)
            {
                queueCount = queueEl.GetArrayLength();
            }

            JsonElement activeSlot = default;
            if (scheduleState.ValueKind == JsonValueKind.Object)
            {
                scheduleState.TryGetProperty("activeSlot", out activeSlot);
            }

            var defaultTv = $"http://localhost:{fallbackPort}{NormalizePath(manifest.TvPath)}";
            var defaultRemote = $"http://localhost:{fallbackPort}{NormalizePath(manifest.RemotePath)}";
            var lan = TryGetString(network, "lanUrl") ?? defaultRemote;
            var tailscale = NullIfEmpty(TryGetString(network, "tailscaleUrl"));
            var active = TryGetString(network, "activeUrl") ?? lan;

            return new ControllerStatusSnapshot(
                AppVersion: null,
                Port: fallbackPort,
                TvUrl: defaultTv,
                RemoteUrl: defaultRemote,
                LanUrl: lan,
                TailscaleUrl: tailscale,
                ActiveUrl: active,
                TvConnected: TryGetBool(playerState, "tvConnected") ?? false,
                QueueCount: queueCount,
                NowPlayingTitle: NullIfEmpty(TryGetString(nowPlaying, "title")),
                ActiveSlotTitle: NullIfEmpty(TryGetString(activeSlot, "title")),
                EffectiveMode: NullIfEmpty(TryGetString(scheduleState, "effectiveMode")) ?? "karaoke"
            );
        }
        catch
        {
            return null;
        }
    }

    private static string NormalizePath(string path) =>
        string.IsNullOrWhiteSpace(path) ? "/" : (path.StartsWith('/') ? path : "/" + path);

    private static string? NullIfEmpty(string? value) =>
        string.IsNullOrWhiteSpace(value) ? null : value;

    private static string? TryGetString(JsonElement obj, string prop)
    {
        if (obj.ValueKind != JsonValueKind.Object) return null;
        if (!obj.TryGetProperty(prop, out var el)) return null;
        return el.ValueKind == JsonValueKind.String ? el.GetString() : null;
    }

    private static int? TryGetInt(JsonElement obj, string prop)
    {
        if (obj.ValueKind != JsonValueKind.Object) return null;
        if (!obj.TryGetProperty(prop, out var el)) return null;
        return el.ValueKind == JsonValueKind.Number && el.TryGetInt32(out var val) ? val : null;
    }

    private static bool? TryGetBool(JsonElement obj, string prop)
    {
        if (obj.ValueKind != JsonValueKind.Object) return null;
        if (!obj.TryGetProperty(prop, out var el)) return null;
        return el.ValueKind switch
        {
            JsonValueKind.True => true,
            JsonValueKind.False => false,
            _ => null
        };
    }
}
