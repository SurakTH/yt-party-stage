using System.ComponentModel;
using System.Diagnostics;

namespace PartyKaraokeController.Services;

public enum FirewallRuleStatus
{
    Unknown,
    Allowed,
    NotConfigured
}

public static class FirewallHelper
{
    public static string GetRuleName(int port) => $"Party Karaoke (Port {port})";

    public static async Task<FirewallRuleStatus> CheckRuleStatusAsync(int port)
    {
        var ruleName = GetRuleName(port);
        try
        {
            using var proc = new Process
            {
                StartInfo = new ProcessStartInfo
                {
                    FileName = "netsh",
                    Arguments = $"advfirewall firewall show rule name=\"{ruleName}\"",
                    CreateNoWindow = true,
                    UseShellExecute = false,
                    RedirectStandardOutput = true,
                    RedirectStandardError = true
                }
            };

            if (!proc.Start())
            {
                return FirewallRuleStatus.Unknown;
            }

            var output = await proc.StandardOutput.ReadToEndAsync();
            await proc.WaitForExitAsync();

            if (proc.ExitCode == 0 && output.Contains(ruleName, StringComparison.OrdinalIgnoreCase))
            {
                return FirewallRuleStatus.Allowed;
            }

            return FirewallRuleStatus.NotConfigured;
        }
        catch
        {
            return FirewallRuleStatus.Unknown;
        }
    }

    public static async Task<(bool Success, string Message)> AddInboundRuleElevatedAsync(int port)
    {
        var ruleName = GetRuleName(port);
        try
        {
            using var proc = Process.Start(new ProcessStartInfo
            {
                FileName = "cmd.exe",
                Arguments = $"/c netsh advfirewall firewall delete rule name=\"{ruleName}\" >nul 2>&1 & netsh advfirewall firewall add rule name=\"{ruleName}\" dir=in action=allow protocol=TCP localport={port} profile=private",
                UseShellExecute = true,
                Verb = "runas",
                WindowStyle = ProcessWindowStyle.Hidden
            });

            if (proc == null)
            {
                return (false, "ไม่สามารถเปิดคำสั่ง Windows Firewall ได้");
            }

            await proc.WaitForExitAsync();
            if (proc.ExitCode == 0)
            {
                return (true, $"เปิดกฎ Windows Firewall สำหรับพอร์ต {port} (Private/LAN) เรียบร้อยแล้ว");
            }

            return (false, $"ตั้งค่า Windows Firewall ไม่สำเร็จ (รหัส {proc.ExitCode})");
        }
        catch (Win32Exception ex) when (ex.NativeErrorCode == 1223)
        {
            return (false, "ผู้ใช้ยกเลิกหน้าต่างขอสิทธิ์ผู้ดูแลระบบ (UAC)");
        }
        catch (Exception ex)
        {
            return (false, $"ตั้งค่า Windows Firewall ไม่สำเร็จ: {ex.Message}");
        }
    }
}
