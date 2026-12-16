using System.IO;
using System.Text.Json;
using System.Text.Json.Serialization;

namespace PartyKaraokeController.Models;

public sealed class EngineManifest
{
    [JsonPropertyName("schemaVersion")]
    public int SchemaVersion { get; set; } = 1;

    [JsonPropertyName("appVersion")]
    public string AppVersion { get; set; } = "0.0.0";

    [JsonPropertyName("entry")]
    public string Entry { get; set; } = "server/index.js";

    [JsonPropertyName("statusPath")]
    public string StatusPath { get; set; } = "/api/controller/status";

    [JsonPropertyName("fallbackStatusPath")]
    public string FallbackStatusPath { get; set; } = "/api/state";

    [JsonPropertyName("tvPath")]
    public string TvPath { get; set; } = "/tv";

    [JsonPropertyName("remotePath")]
    public string RemotePath { get; set; } = "/";

    public static EngineManifest Default => new();

    private static readonly JsonSerializerOptions JsonOptions = new()
    {
        PropertyNameCaseInsensitive = true
    };

    public static EngineManifest Load(string engineDir)
    {
        if (string.IsNullOrWhiteSpace(engineDir))
        {
            return Default;
        }

        var manifestPath = Path.Combine(engineDir, "engine.json");
        if (File.Exists(manifestPath))
        {
            try
            {
                var raw = File.ReadAllText(manifestPath);
                var decoded = JsonSerializer.Deserialize<EngineManifest>(raw, JsonOptions);
                if (decoded != null)
                {
                    if (string.IsNullOrWhiteSpace(decoded.Entry)) decoded.Entry = "server/index.js";
                    if (string.IsNullOrWhiteSpace(decoded.StatusPath)) decoded.StatusPath = "/api/controller/status";
                    if (string.IsNullOrWhiteSpace(decoded.FallbackStatusPath)) decoded.FallbackStatusPath = "/api/state";
                    if (string.IsNullOrWhiteSpace(decoded.TvPath)) decoded.TvPath = "/tv";
                    if (string.IsNullOrWhiteSpace(decoded.RemotePath)) decoded.RemotePath = "/";
                    if (string.IsNullOrWhiteSpace(decoded.AppVersion)) decoded.AppVersion = "0.0.0";
                    return decoded;
                }
            }
            catch
            {
                // Fall through to package.json fallback
            }
        }

        // Fallback: read version from package.json when pointing at a raw dev repo
        var manifest = Default;
        var pkgPath = Path.Combine(engineDir, "package.json");
        if (File.Exists(pkgPath))
        {
            try
            {
                using var doc = JsonDocument.Parse(File.ReadAllText(pkgPath));
                if (doc.RootElement.TryGetProperty("version", out var verEl) &&
                    verEl.ValueKind == JsonValueKind.String)
                {
                    var ver = verEl.GetString();
                    if (!string.IsNullOrWhiteSpace(ver))
                    {
                        manifest.AppVersion = ver.Trim();
                    }
                }
            }
            catch
            {
                // Keep default
            }
        }

        return manifest;
    }
}
