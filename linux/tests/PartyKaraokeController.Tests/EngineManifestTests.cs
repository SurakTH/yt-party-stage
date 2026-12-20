using PartyKaraokeController.Models;
using Xunit;

namespace PartyKaraokeController.Tests;

public class EngineManifestTests
{
    [Fact]
    public void Load_ReadsEngineJsonWhenPresent()
    {
        var dir = Path.Combine(Path.GetTempPath(), $"pk-man-{Guid.NewGuid():N}");
        Directory.CreateDirectory(dir);
        try
        {
            File.WriteAllText(Path.Combine(dir, "engine.json"), """
                {
                  "schemaVersion": 1,
                  "appVersion": "2.3.2",
                  "entry": "server/index.js",
                  "statusPath": "/api/controller/status",
                  "fallbackStatusPath": "/api/state",
                  "tvPath": "/tv",
                  "remotePath": "/"
                }
                """);

            var manifest = EngineManifest.Load(dir);
            Assert.Equal(1, manifest.SchemaVersion);
            Assert.Equal("2.3.2", manifest.AppVersion);
            Assert.Equal("server/index.js", manifest.Entry);
        }
        finally
        {
            Directory.Delete(dir, recursive: true);
        }
    }

    [Fact]
    public void Load_FallsBackToPackageJsonVersion()
    {
        var dir = Path.Combine(Path.GetTempPath(), $"pk-pkg-{Guid.NewGuid():N}");
        Directory.CreateDirectory(dir);
        try
        {
            File.WriteAllText(Path.Combine(dir, "package.json"), "{\"name\":\"party-karaoke\",\"version\":\"2.9.0\"}");
            var manifest = EngineManifest.Load(dir);
            Assert.Equal("2.9.0", manifest.AppVersion);
            Assert.Equal("/api/controller/status", manifest.StatusPath);
        }
        finally
        {
            Directory.Delete(dir, recursive: true);
        }
    }
}
