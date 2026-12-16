using Drawing = System.Drawing;
using Forms = System.Windows.Forms;

namespace PartyKaraokeController.Services;

public sealed record MonitorOption(
    string Key,
    string Label,
    Drawing.Rectangle? Bounds,
    bool IsPrimary
);

public static class MonitorHelper
{
    public const string AutoMonitorKey = "auto";

    public static IReadOnlyList<MonitorOption> GetMonitorOptions()
    {
        var screens = Forms.Screen.AllScreens;
        var list = new List<MonitorOption>
        {
            new(
                Key: AutoMonitorKey,
                Label: screens.Length > 1
                    ? "อัตโนมัติ (จอที่ 2 HDMI ถ้ามี)"
                    : "อัตโนมัติ (จอหลัก)",
                Bounds: null,
                IsPrimary: false
            )
        };

        for (var i = 0; i < screens.Length; i++)
        {
            var s = screens[i];
            var primarySuffix = s.Primary ? " (หลัก)" : "";
            var label = $"จอที่ {i + 1} — {s.Bounds.Width}×{s.Bounds.Height}{primarySuffix}";
            list.Add(new MonitorOption(s.DeviceName, label, s.Bounds, s.Primary));
        }

        return list;
    }

    public static int GetMonitorCount() => Forms.Screen.AllScreens.Length;

    public static Drawing.Rectangle? ResolveTargetBounds(string? monitorKey)
    {
        var screens = Forms.Screen.AllScreens;
        if (screens.Length == 0)
        {
            return null;
        }

        if (string.IsNullOrWhiteSpace(monitorKey) ||
            string.Equals(monitorKey, AutoMonitorKey, StringComparison.OrdinalIgnoreCase))
        {
            var secondary = screens.FirstOrDefault(s => !s.Primary);
            return (secondary ?? screens[0]).Bounds;
        }

        var matched = screens.FirstOrDefault(s =>
            string.Equals(s.DeviceName, monitorKey, StringComparison.OrdinalIgnoreCase));
        return (matched ?? screens.FirstOrDefault(s => s.Primary) ?? screens[0]).Bounds;
    }

    public static string GetTargetSummaryLabel(string? monitorKey)
    {
        var screens = Forms.Screen.AllScreens;
        if (screens.Length == 0)
        {
            return "จอหลัก";
        }

        if (string.IsNullOrWhiteSpace(monitorKey) ||
            string.Equals(monitorKey, AutoMonitorKey, StringComparison.OrdinalIgnoreCase))
        {
            for (var i = 0; i < screens.Length; i++)
            {
                if (!screens[i].Primary)
                {
                    return $"อัตโนมัติ → จอที่ {i + 1} ({screens[i].Bounds.Width}×{screens[i].Bounds.Height})";
                }
            }
            return $"จอหลัก ({screens[0].Bounds.Width}×{screens[0].Bounds.Height})";
        }

        for (var i = 0; i < screens.Length; i++)
        {
            if (string.Equals(screens[i].DeviceName, monitorKey, StringComparison.OrdinalIgnoreCase))
            {
                var suffix = screens[i].Primary ? " (หลัก)" : "";
                return $"จอที่ {i + 1} ({screens[i].Bounds.Width}×{screens[i].Bounds.Height}){suffix}";
            }
        }

        return $"จอหลัก ({screens[0].Bounds.Width}×{screens[0].Bounds.Height})";
    }
}
