using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;

namespace PartyKaraokeController.Models;

[JsonConverter(typeof(JsonStringEnumConverter))]
public enum EngineSourceMode
{
    Bundled,
    Custom
}

public static class EngineSourceModeExtensions
{
    public static string ToDisplayLabel(this EngineSourceMode mode) => mode switch
    {
        EngineSourceMode.Bundled => "ในตัวแอป (Bundled)",
        EngineSourceMode.Custom => "โฟลเดอร์ภายนอก (Custom)",
        _ => mode.ToString()
    };
}

public sealed class ControllerConfig
{
    public int Port { get; set; } = 3456;
    public bool AutoOpenTv { get; set; } = true;
    public bool AutoStartOnLaunch { get; set; } = false;
    public bool PreventSleep { get; set; } = true;
    public bool MinimizeToTrayOnClose { get; set; } = false;
    public string YoutubeApiKey { get; set; } = string.Empty;
    public EngineSourceMode EngineSourceMode { get; set; } = EngineSourceMode.Bundled;
    public string CustomEnginePath { get; set; } = string.Empty;
    public string CustomEnvVars { get; set; } = string.Empty;

    private static readonly JsonSerializerOptions JsonOptions = new()
    {
        WriteIndented = true,
        PropertyNameCaseInsensitive = true,
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase
    };

    public ControllerConfig Clone() => new()
    {
        Port = Port,
        AutoOpenTv = AutoOpenTv,
        AutoStartOnLaunch = AutoStartOnLaunch,
        PreventSleep = PreventSleep,
        MinimizeToTrayOnClose = MinimizeToTrayOnClose,
        YoutubeApiKey = YoutubeApiKey,
        EngineSourceMode = EngineSourceMode,
        CustomEnginePath = CustomEnginePath,
        CustomEnvVars = CustomEnvVars
    };

    public static Dictionary<string, string> ParseEnvVars(string? raw)
    {
        var result = new Dictionary<string, string>(StringComparer.Ordinal);
        if (string.IsNullOrWhiteSpace(raw))
        {
            return result;
        }

        var lines = raw.Replace("\r\n", "\n").Split('\n');
        foreach (var line in lines)
        {
            var trimmed = line.Trim();
            if (string.IsNullOrEmpty(trimmed) || trimmed.StartsWith('#'))
            {
                continue;
            }

            var eqIdx = trimmed.IndexOf('=');
            if (eqIdx <= 0)
            {
                continue;
            }

            var key = trimmed[..eqIdx].Trim();
            var value = trimmed[(eqIdx + 1)..].Trim();
            if (!string.IsNullOrEmpty(key) && !key.Contains(' '))
            {
                result[key] = value;
            }
        }

        return result;
    }

    public static ControllerConfig Load(string filePath)
    {
        if (string.IsNullOrWhiteSpace(filePath) || !File.Exists(filePath))
        {
            return new ControllerConfig();
        }

        try
        {
            var json = File.ReadAllText(filePath, Encoding.UTF8);
            var decoded = JsonSerializer.Deserialize<ControllerConfig>(json, JsonOptions);
            return decoded ?? new ControllerConfig();
        }
        catch
        {
            return new ControllerConfig();
        }
    }

    public void Save(string filePath)
    {
        var dir = Path.GetDirectoryName(filePath);
        if (!string.IsNullOrEmpty(dir))
        {
            Directory.CreateDirectory(dir);
        }

        var json = JsonSerializer.Serialize(this, JsonOptions);
        var tempPath = Path.Combine(
            dir ?? Path.GetTempPath(),
            $".{Path.GetFileName(filePath)}.{Guid.NewGuid():N}.tmp"
        );

        File.WriteAllText(tempPath, json, new UTF8Encoding(encoderShouldEmitUTF8Identifier: false));
        if (!OperatingSystem.IsWindows())
        {
            try
            {
                File.SetUnixFileMode(tempPath, UnixFileMode.UserRead | UnixFileMode.UserWrite);
            }
            catch
            {
                // Ignore if underlying filesystem does not support POSIX permissions
            }
        }

        File.Move(tempPath, filePath, overwrite: true);
    }
}
