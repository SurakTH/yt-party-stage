using System.IO;
using PartyKaraokeController.Models;
using Xunit;

namespace PartyKaraokeController.Tests;

public sealed class EngineManifestTests : IDisposable
{
    private readonly string _tempDir = Path.Combine(Path.GetTempPath(), $"pk-manifest-{Guid.NewGuid():N}");

    public EngineManifestTests()
    {
        Directory.CreateDirectory(_tempDir);
    }

    [Fact]
    public void Load_ReadsEngineJson_WhenPresent()
    {
        File.WriteAllText(
            Path.Combine(_tempDir, "engine.json"),
            """
            {
              "schemaVersion": 1,
              "appVersion": "2.1.0",
              "entry": "server/index.js",
              "statusPath": "/api/controller/status",
              "fallbackStatusPath": "/api/state",
              "tvPath": "/tv",
              "remotePath": "/"
            }
            """
        );

        var manifest = EngineManifest.Load(_tempDir);

        Assert.Equal(1, manifest.SchemaVersion);
        Assert.Equal("2.1.0", manifest.AppVersion);
        Assert.Equal("server/index.js", manifest.Entry);
        Assert.Equal("/api/controller/status", manifest.StatusPath);
    }

    [Fact]
    public void Load_FallsBackToPackageJsonVersion_WhenEngineJsonMissing()
    {
        File.WriteAllText(
            Path.Combine(_tempDir, "package.json"),
            """{ "name": "party-karaoke", "version": "2.4.5" }"""
        );

        var manifest = EngineManifest.Load(_tempDir);

        Assert.Equal("2.4.5", manifest.AppVersion);
        Assert.Equal("server/index.js", manifest.Entry);
    }

    [Fact]
    public void Load_ReturnsDefault_WhenBothFilesMissing()
    {
        var manifest = EngineManifest.Load(_tempDir);
        Assert.Equal("0.0.0", manifest.AppVersion);
        Assert.Equal("/api/controller/status", manifest.StatusPath);
    }

    public void Dispose()
    {
        if (Directory.Exists(_tempDir))
        {
            Directory.Delete(_tempDir, recursive: true);
        }
    }
}
