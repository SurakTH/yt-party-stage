using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using Drawing = System.Drawing;
using FileIO = Microsoft.VisualBasic.FileIO;

namespace PartyKaraokeController.Services;

public static class NativeInterop
{
    private const int DWMWA_USE_IMMERSIVE_DARK_MODE_BEFORE_20H1 = 19;
    private const int DWMWA_USE_IMMERSIVE_DARK_MODE = 20;
    private const int DWMWA_SYSTEMBACKDROP_TYPE = 38;
    private const int DWMSBT_MAINWINDOW = 2; // Mica

    [Flags]
    private enum ExecutionState : uint
    {
        EsContinuous = 0x80000000,
        EsDisplayRequired = 0x00000002,
        EsSystemRequired = 0x00000001
    }

    [DllImport("dwmapi.dll", PreserveSig = true)]
    private static extern int DwmSetWindowAttribute(
        IntPtr hwnd,
        int attr,
        ref int attrValue,
        int attrSize
    );

    [DllImport("kernel32.dll", CharSet = CharSet.Auto, SetLastError = true)]
    private static extern uint SetThreadExecutionState(ExecutionState esFlags);

    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    private static extern IntPtr CreateJobObjectW(IntPtr lpJobAttributes, string? lpName);

    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern bool SetInformationJobObject(
        IntPtr hJob,
        int jobObjectInfoClass,
        ref JOBOBJECT_EXTENDED_LIMIT_INFORMATION lpJobObjectInfo,
        uint cbJobObjectInfoLength
    );

    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern bool AssignProcessToJobObject(IntPtr hJob, IntPtr hProcess);

    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern bool CloseHandle(IntPtr hObject);

    private const int JobObjectExtendedLimitInformationClass = 9;
    private const uint JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE = 0x00002000;

    [StructLayout(LayoutKind.Sequential)]
    private struct JOBOBJECT_BASIC_LIMIT_INFORMATION
    {
        public long PerProcessUserTimeLimit;
        public long PerJobUserTimeLimit;
        public uint LimitFlags;
        public UIntPtr MinimumWorkingSetSize;
        public UIntPtr MaximumWorkingSetSize;
        public uint ActiveProcessLimit;
        public UIntPtr Affinity;
        public uint PriorityClass;
        public uint SchedulingClass;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct IO_COUNTERS
    {
        public ulong ReadOperationCount;
        public ulong WriteOperationCount;
        public ulong OtherOperationCount;
        public ulong ReadTransferCount;
        public ulong WriteTransferCount;
        public ulong OtherTransferCount;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct JOBOBJECT_EXTENDED_LIMIT_INFORMATION
    {
        public JOBOBJECT_BASIC_LIMIT_INFORMATION BasicLimitInformation;
        public IO_COUNTERS IoInfo;
        public UIntPtr ProcessMemoryLimit;
        public UIntPtr JobMemoryLimit;
        public UIntPtr PeakProcessMemoryUsed;
        public UIntPtr PeakJobMemoryUsed;
    }

    public static void EnableDarkTitleBarAndBackdrop(IntPtr hwnd)
    {
        if (hwnd == IntPtr.Zero) return;

        try
        {
            var dark = 1;
            if (DwmSetWindowAttribute(hwnd, DWMWA_USE_IMMERSIVE_DARK_MODE, ref dark, sizeof(int)) != 0)
            {
                DwmSetWindowAttribute(hwnd, DWMWA_USE_IMMERSIVE_DARK_MODE_BEFORE_20H1, ref dark, sizeof(int));
            }
        }
        catch
        {
            // Ignore on unsupported Windows builds
        }

        try
        {
            // Windows 11 22H2+ Mica backdrop (best-effort)
            var mica = DWMSBT_MAINWINDOW;
            DwmSetWindowAttribute(hwnd, DWMWA_SYSTEMBACKDROP_TYPE, ref mica, sizeof(int));
        }
        catch
        {
            // Ignore on Windows 10 or older builds
        }
    }

    public static bool SetPreventSleep(bool enable)
    {
        try
        {
            var flags = enable
                ? ExecutionState.EsContinuous | ExecutionState.EsSystemRequired | ExecutionState.EsDisplayRequired
                : ExecutionState.EsContinuous;
            return SetThreadExecutionState(flags) != 0;
        }
        catch
        {
            return false;
        }
    }

    public static void MoveToRecycleBinOrDelete(string path)
    {
        if (string.IsNullOrWhiteSpace(path)) return;

        if (Directory.Exists(path))
        {
            try
            {
                FileIO.FileSystem.DeleteDirectory(
                    path,
                    FileIO.UIOption.OnlyErrorDialogs,
                    FileIO.RecycleOption.SendToRecycleBin
                );
            }
            catch
            {
                Directory.Delete(path, recursive: true);
            }
            return;
        }

        if (File.Exists(path))
        {
            try
            {
                FileIO.FileSystem.DeleteFile(
                    path,
                    FileIO.UIOption.OnlyErrorDialogs,
                    FileIO.RecycleOption.SendToRecycleBin
                );
            }
            catch
            {
                File.Delete(path);
            }
        }
    }

    public sealed class ChildProcessJob : IDisposable
    {
        private IntPtr _handle;

        public ChildProcessJob()
        {
            _handle = CreateJobObjectW(IntPtr.Zero, null);
            if (_handle == IntPtr.Zero)
            {
                return;
            }

            var info = new JOBOBJECT_EXTENDED_LIMIT_INFORMATION();
            info.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
            var length = (uint)Marshal.SizeOf<JOBOBJECT_EXTENDED_LIMIT_INFORMATION>();

            if (!SetInformationJobObject(_handle, JobObjectExtendedLimitInformationClass, ref info, length))
            {
                CloseHandle(_handle);
                _handle = IntPtr.Zero;
            }
        }

        public void AssignProcess(Process process)
        {
            if (_handle == IntPtr.Zero) return;
            try
            {
                AssignProcessToJobObject(_handle, process.Handle);
            }
            catch
            {
                // Best effort
            }
        }

        public void Dispose()
        {
            if (_handle != IntPtr.Zero)
            {
                CloseHandle(_handle);
                _handle = IntPtr.Zero;
            }
        }
    }

    private delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);

    [DllImport("user32.dll")]
    private static extern bool EnumWindows(EnumWindowsProc lpEnumFunc, IntPtr lParam);

    [DllImport("user32.dll")]
    private static extern bool IsWindowVisible(IntPtr hWnd);

    [DllImport("user32.dll")]
    private static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint lpdwProcessId);

    [DllImport("user32.dll")]
    private static extern bool GetWindowRect(IntPtr hWnd, out RECT lpRect);

    [DllImport("user32.dll", SetLastError = true)]
    private static extern bool SetWindowPos(
        IntPtr hWnd,
        IntPtr hWndInsertAfter,
        int x,
        int y,
        int cx,
        int cy,
        uint uFlags
    );

    [StructLayout(LayoutKind.Sequential)]
    private struct RECT
    {
        public int Left;
        public int Top;
        public int Right;
        public int Bottom;
    }

    private const uint SWP_NOZORDER = 0x0004;
    private const uint SWP_SHOWWINDOW = 0x0040;

    public static HashSet<IntPtr> SnapshotVisibleTopLevelWindows(string processName)
    {
        var pids = new HashSet<uint>(
            Process.GetProcessesByName(processName).Select(p =>
            {
                using (p) return (uint)p.Id;
            })
        );

        var handles = new HashSet<IntPtr>();
        if (pids.Count == 0) return handles;

        EnumWindows((hwnd, _) =>
        {
            if (!IsWindowVisible(hwnd)) return true;
            GetWindowThreadProcessId(hwnd, out var pid);
            if (pids.Contains(pid))
            {
                handles.Add(hwnd);
            }
            return true;
        }, IntPtr.Zero);

        return handles;
    }

    public static async Task MoveNewBrowserWindowToBoundsAsync(
        string processName,
        Drawing.Rectangle targetBounds,
        HashSet<IntPtr> beforeHandles
    )
    {
        for (var attempt = 0; attempt < 24; attempt++)
        {
            await Task.Delay(150).ConfigureAwait(false);
            var current = SnapshotVisibleTopLevelWindows(processName);
            foreach (var hwnd in current)
            {
                if (beforeHandles.Contains(hwnd)) continue;
                if (!GetWindowRect(hwnd, out var rect)) continue;

                var cx = (rect.Left + rect.Right) / 2;
                var cy = (rect.Top + rect.Bottom) / 2;
                if (!targetBounds.Contains(cx, cy))
                {
                    SetWindowPos(
                        hwnd,
                        IntPtr.Zero,
                        targetBounds.X,
                        targetBounds.Y,
                        targetBounds.Width,
                        targetBounds.Height,
                        SWP_NOZORDER | SWP_SHOWWINDOW
                    );
                }
                return;
            }
        }
    }
}
