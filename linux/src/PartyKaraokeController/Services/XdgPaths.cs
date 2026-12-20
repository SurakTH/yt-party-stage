namespace PartyKaraokeController.Services;

public sealed record XdgAppPaths(
    string ConfigDir,
    string ConfigFilePath,
    string DataDir
);

public static class XdgPaths
{
    public const string AppFolderName = "party-karaoke";

    public static XdgAppPaths ResolveCurrent() => Resolve(
        Environment.GetEnvironmentVariable("XDG_CONFIG_HOME"),
        Environment.GetEnvironmentVariable("XDG_DATA_HOME"),
        Environment.GetFolderPath(Environment.SpecialFolder.UserProfile)
    );

    public static XdgAppPaths Resolve(
        string? xdgConfigHome,
        string? xdgDataHome,
        string? homeDir
    )
    {
        var safeHome = string.IsNullOrWhiteSpace(homeDir) ? Path.GetTempPath() : homeDir;

        var configBase = !string.IsNullOrWhiteSpace(xdgConfigHome) && Path.IsPathRooted(xdgConfigHome)
            ? xdgConfigHome
            : Path.Combine(safeHome, ".config");

        var dataBase = !string.IsNullOrWhiteSpace(xdgDataHome) && Path.IsPathRooted(xdgDataHome)
            ? xdgDataHome
            : Path.Combine(safeHome, ".local", "share");

        var configDir = Path.Combine(configBase, AppFolderName);
        var configFilePath = Path.Combine(configDir, "controller-config.json");
        var dataDir = Path.Combine(dataBase, AppFolderName, "data");

        return new XdgAppPaths(configDir, configFilePath, dataDir);
    }
}
