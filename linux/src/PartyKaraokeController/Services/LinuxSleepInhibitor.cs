using System.Diagnostics;

namespace PartyKaraokeController.Services;

public sealed class LinuxSleepInhibitor : IDisposable
{
    private Process? _inhibitProcess;
    private readonly object _gate = new();

    public bool IsActive
    {
        get
        {
            lock (_gate)
            {
                return _inhibitProcess is { HasExited: false };
            }
        }
    }

    public bool Acquire(Action<string>? log = null)
    {
        lock (_gate)
        {
            if (_inhibitProcess is { HasExited: false })
            {
                return true;
            }

            CleanupLocked();

            var inhibitPath = FindExecutable("systemd-inhibit");
            if (string.IsNullOrEmpty(inhibitPath))
            {
                log?.Invoke("[Controller] ไม่พบ systemd-inhibit — ข้ามระบบกันเครื่องหลับอัตโนมัติ");
                return false;
            }

            try
            {
                var psi = new ProcessStartInfo
                {
                    FileName = inhibitPath,
                    UseShellExecute = false,
                    CreateNoWindow = true,
                    RedirectStandardOutput = true,
                    RedirectStandardError = true
                };
                psi.ArgumentList.Add("--what=idle:sleep");
                psi.ArgumentList.Add("--who=Party Karaoke");
                psi.ArgumentList.Add("--why=Party Karaoke session active");
                psi.ArgumentList.Add("--mode=block");
                psi.ArgumentList.Add("sleep");
                psi.ArgumentList.Add("infinity");

                var proc = Process.Start(psi);
                if (proc == null || proc.HasExited)
                {
                    proc?.Dispose();
                    log?.Invoke("[Controller] เปิด systemd-inhibit ไม่สำเร็จ — ระบบกันเครื่องหลับยังไม่ทำงาน");
                    return false;
                }

                _inhibitProcess = proc;
                log?.Invoke("[Controller] เปิดระบบกันเครื่องหลับแล้ว (systemd-inhibit)");
                return true;
            }
            catch (Exception ex)
            {
                log?.Invoke($"[Controller] เปิดระบบกันเครื่องหลับไม่สำเร็จ: {ex.Message}");
                return false;
            }
        }
    }

    public void Release(Action<string>? log = null)
    {
        lock (_gate)
        {
            var wasActive = _inhibitProcess is { HasExited: false };
            CleanupLocked();
            if (wasActive)
            {
                log?.Invoke("[Controller] ปิดระบบกันเครื่องหลับแล้ว");
            }
        }
    }

    public void Dispose()
    {
        Release();
    }

    private void CleanupLocked()
    {
        var proc = _inhibitProcess;
        _inhibitProcess = null;
        if (proc == null) return;

        try
        {
            if (!proc.HasExited)
            {
                proc.Kill(entireProcessTree: true);
                proc.WaitForExit(1000);
            }
        }
        catch
        {
            // Ignore shutdown errors
        }
        finally
        {
            proc.Dispose();
        }
    }

    private static string? FindExecutable(string name)
    {
        var pathEnv = Environment.GetEnvironmentVariable("PATH") ?? string.Empty;
        foreach (var dir in pathEnv.Split(':', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries))
        {
            var candidate = Path.Combine(dir, name);
            if (File.Exists(candidate))
            {
                return candidate;
            }
        }

        foreach (var fallbackDir in new[] { "/usr/bin", "/bin" })
        {
            var candidate = Path.Combine(fallbackDir, name);
            if (File.Exists(candidate))
            {
                return candidate;
            }
        }

        return null;
    }
}
