using System.Collections.ObjectModel;
using System.ComponentModel;
using System.Diagnostics;
using System.Net.Http;
using System.Reflection;
using System.Runtime.CompilerServices;
using System.Text;
using Avalonia.Threading;
using PartyKaraokeController.Models;

namespace PartyKaraokeController.Services;

public sealed class ServerManager : INotifyPropertyChanged, IDisposable
{
    private const int MaxLogLines = 300;

    private sealed class ProcessRunState
    {
        private int _sawAddressInUse;

        public void MarkAddressInUse() => Interlocked.Exchange(ref _sawAddressInUse, 1);
        public bool DidSeeAddressInUse() => Interlocked.CompareExchange(ref _sawAddressInUse, 0, 0) == 1;
    }

    private readonly HttpClient _httpClient = new()
    {
        Timeout = TimeSpan.FromMilliseconds(1500)
    };

    private readonly LinuxSleepInhibitor _sleepInhibitor = new();

    private ServerPhase _phase = ServerPhase.Stopped;
    private ControllerConfig _config;
    private ControllerStatusSnapshot? _status;
    private bool _isSleepPrevented;
    private string _activeEngineVersion = "0.0.0";
    private bool _isUsingCustomEngine;
    private string _nodeRuntimeLabel = "ไม่พบ Node.js";
    private NetworkTab _selectedNetworkTab = NetworkTab.Lan;
    private bool _copiedFeedback;

    private Process? _process;
    private CancellationTokenSource? _healthCts;
    private CancellationTokenSource? _pollCts;
    private CancellationTokenSource? _copyFeedbackCts;
    private EngineManifest _activeManifest = EngineManifest.Default;
    private bool _preservingFailureOnStop;
    private int _nextLogId = 1;

    public event PropertyChangedEventHandler? PropertyChanged;

    public string ConfigDir { get; }
    public string ConfigFilePath { get; }
    public string DataDir { get; }
    public ObservableCollection<LogEntry> Logs { get; } = new();

    public ServerManager()
    {
        var paths = XdgPaths.ResolveCurrent();
        ConfigDir = paths.ConfigDir;
        ConfigFilePath = paths.ConfigFilePath;
        DataDir = paths.DataDir;
        _config = ControllerConfig.Load(ConfigFilePath);
        RefreshEngineMetadata();
    }

    public ServerPhase Phase
    {
        get => _phase;
        private set
        {
            if (!Equals(_phase, value))
            {
                _phase = value;
                OnPropertyChanged();
            }
        }
    }

    public ControllerConfig Config
    {
        get => _config;
        private set
        {
            _config = value;
            OnPropertyChanged();
        }
    }

    public ControllerStatusSnapshot? Status
    {
        get => _status;
        private set
        {
            if (!Equals(_status, value))
            {
                _status = value;
                OnPropertyChanged();
                OnPropertyChanged(nameof(CurrentDisplayUrl));
            }
        }
    }

    public bool IsSleepPrevented
    {
        get => _isSleepPrevented;
        private set
        {
            if (_isSleepPrevented != value)
            {
                _isSleepPrevented = value;
                OnPropertyChanged();
            }
        }
    }

    public string BundleAppVersion
    {
        get
        {
            var ver = Assembly.GetEntryAssembly()?
                .GetCustomAttribute<AssemblyInformationalVersionAttribute>()?
                .InformationalVersion;
            if (!string.IsNullOrWhiteSpace(ver))
            {
                var plusIdx = ver.IndexOf('+');
                return plusIdx > 0 ? ver[..plusIdx] : ver;
            }
            var asmVer = Assembly.GetEntryAssembly()?.GetName().Version;
            return asmVer != null ? $"{asmVer.Major}.{asmVer.Minor}.{asmVer.Build}" : "2.3.2";
        }
    }

    public string ActiveEngineVersion
    {
        get => _activeEngineVersion;
        private set
        {
            if (_activeEngineVersion != value)
            {
                _activeEngineVersion = value;
                OnPropertyChanged();
            }
        }
    }

    public bool IsUsingCustomEngine
    {
        get => _isUsingCustomEngine;
        private set
        {
            if (_isUsingCustomEngine != value)
            {
                _isUsingCustomEngine = value;
                OnPropertyChanged();
            }
        }
    }

    public string NodeRuntimeLabel
    {
        get => _nodeRuntimeLabel;
        private set
        {
            if (_nodeRuntimeLabel != value)
            {
                _nodeRuntimeLabel = value;
                OnPropertyChanged();
            }
        }
    }

    public NetworkTab SelectedNetworkTab
    {
        get => _selectedNetworkTab;
        set
        {
            if (_selectedNetworkTab != value)
            {
                _selectedNetworkTab = value;
                OnPropertyChanged();
                OnPropertyChanged(nameof(CurrentDisplayUrl));
            }
        }
    }

    public bool CopiedFeedback
    {
        get => _copiedFeedback;
        private set
        {
            if (_copiedFeedback != value)
            {
                _copiedFeedback = value;
                OnPropertyChanged();
            }
        }
    }

    public string CurrentDisplayUrl
    {
        get
        {
            if (Status == null)
            {
                return $"http://localhost:{Config.Port}";
            }

            if (SelectedNetworkTab == NetworkTab.Tailscale && !string.IsNullOrWhiteSpace(Status.TailscaleUrl))
            {
                return Status.TailscaleUrl!;
            }

            return !string.IsNullOrWhiteSpace(Status.LanUrl)
                ? Status.LanUrl
                : $"http://localhost:{Config.Port}";
        }
    }

    public bool IsUsingOfficialApi => !string.IsNullOrWhiteSpace(Config.YoutubeApiKey);

    public string BundledEngineDir => Path.Combine(AppContext.BaseDirectory, "engine");

    public string ResolveActiveEngineDir()
    {
        if (Config.EngineSourceMode == EngineSourceMode.Custom &&
            !string.IsNullOrWhiteSpace(Config.CustomEnginePath))
        {
            return Config.CustomEnginePath.Trim();
        }
        return BundledEngineDir;
    }

    public string? ResolveNodeBinaryPath(out string label)
    {
        var bundledNode = Path.Combine(BundledEngineDir, "bin", "node");
        if (File.Exists(bundledNode))
        {
            label = "Bundled Node.js (in app)";
            return bundledNode;
        }

        if (Config.EngineSourceMode == EngineSourceMode.Custom)
        {
            var customNode = Path.Combine(ResolveActiveEngineDir(), "bin", "node");
            if (File.Exists(customNode))
            {
                label = "Custom Engine Node.js";
                return customNode;
            }
        }

        var pathEnv = Environment.GetEnvironmentVariable("PATH") ?? string.Empty;
        foreach (var dir in pathEnv.Split(':', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries))
        {
            var candidate = Path.Combine(dir, "node");
            if (File.Exists(candidate))
            {
                label = $"System Node.js ({candidate})";
                return candidate;
            }
        }

        label = "ไม่พบ Node.js";
        return null;
    }

    public void RefreshEngineMetadata()
    {
        var engineDir = ResolveActiveEngineDir();
        _activeManifest = EngineManifest.Load(engineDir);
        ActiveEngineVersion = _activeManifest.AppVersion != "0.0.0"
            ? _activeManifest.AppVersion
            : BundleAppVersion;
        IsUsingCustomEngine = Config.EngineSourceMode == EngineSourceMode.Custom &&
                              !string.IsNullOrWhiteSpace(Config.CustomEnginePath);

        ResolveNodeBinaryPath(out var nodeLabel);
        NodeRuntimeLabel = nodeLabel;
        OnPropertyChanged(nameof(IsUsingOfficialApi));
    }

    public void SaveConfig(ControllerConfig updated)
    {
        Config = updated.Clone();
        Config.Save(ConfigFilePath);
        RefreshEngineMetadata();
        UpdateSleepInhibitor();
        OnPropertyChanged(nameof(CurrentDisplayUrl));
        AppendLog($"[Controller] บันทึกการตั้งค่าแล้ว (พอร์ต {Config.Port})");
    }

    public void StartServer()
    {
        if (Phase.IsRunning || Phase.IsBusy)
        {
            return;
        }

        RefreshEngineMetadata();
        _preservingFailureOnStop = false;
        Phase = ServerPhase.Starting;
        Status = null;

        var engineDir = ResolveActiveEngineDir();
        var entryPath = Path.Combine(engineDir, _activeManifest.Entry.Replace('/', Path.DirectorySeparatorChar));
        if (!File.Exists(entryPath))
        {
            Phase = ServerPhase.Failed($"ไม่พบไฟล์ Engine: {entryPath}");
            AppendLog($"[Controller] เริ่มเซิร์ฟเวอร์ไม่สำเร็จ: ไม่พบ {entryPath}");
            return;
        }

        var nodePath = ResolveNodeBinaryPath(out _);
        if (string.IsNullOrEmpty(nodePath))
        {
            Phase = ServerPhase.Failed("ไม่พบ Node.js runtime สำหรับเปิดเซิร์ฟเวอร์");
            AppendLog("[Controller] ไม่พบไฟล์ Node.js (engine/bin/node หรือ node ใน PATH)");
            return;
        }

        try
        {
            Directory.CreateDirectory(DataDir);

            var psi = new ProcessStartInfo
            {
                FileName = nodePath,
                WorkingDirectory = engineDir,
                UseShellExecute = false,
                CreateNoWindow = true,
                RedirectStandardOutput = true,
                RedirectStandardError = true,
                StandardOutputEncoding = Encoding.UTF8,
                StandardErrorEncoding = Encoding.UTF8
            };
            psi.ArgumentList.Add(_activeManifest.Entry);

            psi.Environment["PORT"] = Config.Port.ToString();
            psi.Environment["KARAOKE_DATA_DIR"] = DataDir;
            psi.Environment["DATA_FILE_PATH"] = Path.Combine(DataDir, "state.json");

            if (!string.IsNullOrWhiteSpace(Config.YoutubeApiKey))
            {
                psi.Environment["YOUTUBE_API_KEY"] = Config.YoutubeApiKey.Trim();
            }

            foreach (var kvp in ControllerConfig.ParseEnvVars(Config.CustomEnvVars))
            {
                psi.Environment[kvp.Key] = kvp.Value;
            }

            var runState = new ProcessRunState();
            var proc = new Process
            {
                StartInfo = psi,
                EnableRaisingEvents = true
            };

            proc.OutputDataReceived += (_, e) =>
            {
                if (!string.IsNullOrEmpty(e.Data))
                {
                    if (e.Data.Contains("EADDRINUSE", StringComparison.OrdinalIgnoreCase))
                    {
                        runState.MarkAddressInUse();
                    }
                    AppendLog(e.Data);
                }
            };
            proc.ErrorDataReceived += (_, e) =>
            {
                if (!string.IsNullOrEmpty(e.Data))
                {
                    if (e.Data.Contains("EADDRINUSE", StringComparison.OrdinalIgnoreCase))
                    {
                        runState.MarkAddressInUse();
                    }
                    AppendLog(e.Data);
                }
            };
            proc.Exited += (_, _) => HandleProcessExited(proc, runState);

            if (!proc.Start())
            {
                proc.Dispose();
                Phase = ServerPhase.Failed("ไม่สามารถสร้างโปรเซส Node.js ได้");
                return;
            }

            proc.BeginOutputReadLine();
            proc.BeginErrorReadLine();
            _process = proc;

            AppendLog($"[Controller] กำลังเปิดเซิร์ฟเวอร์ (PID {proc.Id}) บนพอร์ต {Config.Port}...");
            AppendLog($"[Controller] โฟลเดอร์ข้อมูล: {DataDir}");

            _healthCts?.Cancel();
            _healthCts = new CancellationTokenSource();
            var port = Config.Port;
            var manifest = _activeManifest;
            _ = WaitForServerReadyAsync(port, manifest, _healthCts.Token);
        }
        catch (Exception ex)
        {
            Phase = ServerPhase.Failed($"เปิดเซิร์ฟเวอร์ไม่สำเร็จ: {ex.Message}");
            AppendLog($"[Controller] ข้อผิดพลาดขณะเริ่มเซิร์ฟเวอร์: {ex.Message}");
        }
    }

    public async Task StopServerAsync()
    {
        if (Phase.Kind == ServerPhaseKind.Stopped || Phase.Kind == ServerPhaseKind.Stopping)
        {
            return;
        }

        _healthCts?.Cancel();
        _pollCts?.Cancel();
        _preservingFailureOnStop = false;
        Phase = ServerPhase.Stopping;

        var proc = _process;
        _process = null;

        if (proc != null)
        {
            try
            {
                if (!proc.HasExited)
                {
                    AppendLog($"[Controller] กำลังส่งสัญญาณปิดเซิร์ฟเวอร์อย่างปลอดภัย (PID {proc.Id})...");
                    TrySendSignal(proc.Id, "INT");

                    using var waitCts = new CancellationTokenSource(TimeSpan.FromMilliseconds(2500));
                    try
                    {
                        await proc.WaitForExitAsync(waitCts.Token);
                    }
                    catch (OperationCanceledException)
                    {
                        if (!proc.HasExited)
                        {
                            AppendLog("[Controller] บังคับปิดโปรเซสที่ยังค้างอยู่...");
                            proc.Kill(entireProcessTree: true);
                        }
                    }
                }
            }
            catch (Exception ex)
            {
                AppendLog($"[Controller] ข้อผิดพลาดขณะปิดเซิร์ฟเวอร์: {ex.Message}");
            }
            finally
            {
                proc.Dispose();
            }
        }

        _sleepInhibitor.Release(AppendLog);
        IsSleepPrevented = false;
        Status = null;
        Phase = ServerPhase.Stopped;
        AppendLog("[Controller] เซิร์ฟเวอร์หยุดทำงานแล้ว");
    }

    public void StopServerSyncForExit()
    {
        _healthCts?.Cancel();
        _pollCts?.Cancel();

        var proc = _process;
        _process = null;
        if (proc != null)
        {
            try
            {
                if (!proc.HasExited)
                {
                    TrySendSignal(proc.Id, "TERM");
                    if (!proc.WaitForExit(1200) && !proc.HasExited)
                    {
                        proc.Kill(entireProcessTree: true);
                    }
                }
            }
            catch
            {
                // Best effort on exit
            }
            finally
            {
                proc.Dispose();
            }
        }

        _sleepInhibitor.Release();
        IsSleepPrevented = false;
    }

    public void TriggerCopyFeedback()
    {
        _copyFeedbackCts?.Cancel();
        var cts = new CancellationTokenSource();
        _copyFeedbackCts = cts;
        CopiedFeedback = true;

        _ = Task.Run(async () =>
        {
            try
            {
                await Task.Delay(1800, cts.Token);
                PostToUi(() => CopiedFeedback = false);
            }
            catch (OperationCanceledException)
            {
                // Replaced by newer copy
            }
        });
    }

    public void ClearLogs()
    {
        PostToUi(() => Logs.Clear());
    }

    public string GetLogsText()
    {
        return string.Join(Environment.NewLine, Logs.Select(l => l.Text));
    }

    public void OpenTv(bool kioskMode)
    {
        var url = Status?.TvUrl ?? $"http://localhost:{Config.Port}{NormalizePath(_activeManifest.TvPath)}";
        BrowserLauncher.OpenTv(url, kioskMode, AppendLog);
    }

    public void OpenRemote()
    {
        var url = Status?.RemoteUrl ?? $"http://localhost:{Config.Port}{NormalizePath(_activeManifest.RemotePath)}";
        BrowserLauncher.OpenUrl(url, AppendLog);
    }

    public void OpenDataFolder()
    {
        BrowserLauncher.OpenFolder(DataDir, AppendLog);
    }

    public void ResetUserData()
    {
        try
        {
            if (Directory.Exists(DataDir))
            {
                Directory.Delete(DataDir, recursive: true);
            }
            Directory.CreateDirectory(DataDir);
            AppendLog("[Controller] ล้างข้อมูลคิว/ตารางกิจกรรมและไฟล์อัปโหลดเรียบร้อยแล้ว");
        }
        catch (Exception ex)
        {
            AppendLog($"[Controller] ล้างข้อมูลไม่สำเร็จ: {ex.Message}");
        }
    }

    public void AppendLog(string message)
    {
        PostToUi(() =>
        {
            Logs.Add(new LogEntry(_nextLogId++, message));
            while (Logs.Count > MaxLogLines)
            {
                Logs.RemoveAt(0);
            }
        });
    }

    // Used by headless visual tests to render realistic Running states without spawning Node.js
    public void ApplyPreviewState(
        ServerPhase phase,
        ControllerStatusSnapshot? status,
        bool isSleepPrevented,
        IEnumerable<string>? sampleLogs = null
    )
    {
        Phase = phase;
        Status = status;
        IsSleepPrevented = isSleepPrevented;
        if (sampleLogs != null)
        {
            Logs.Clear();
            foreach (var line in sampleLogs)
            {
                Logs.Add(new LogEntry(_nextLogId++, line));
            }
        }
    }

    private void HandleProcessExited(Process proc, ProcessRunState runState)
    {
        PostToUi(() =>
        {
            if (!ReferenceEquals(_process, proc))
            {
                return;
            }

            _healthCts?.Cancel();
            _pollCts?.Cancel();
            _process = null;
            _sleepInhibitor.Release(AppendLog);
            IsSleepPrevented = false;
            Status = null;

            var exitCode = 0;
            try { exitCode = proc.ExitCode; } catch { }
            proc.Dispose();

            if (runState.DidSeeAddressInUse())
            {
                _preservingFailureOnStop = true;
                Phase = ServerPhase.Failed($"พอร์ต {Config.Port} ถูกใช้งานอยู่แล้ว กรุณาเปลี่ยนพอร์ตในหน้าตั้งค่าหรือปิดโปรแกรมอื่นที่ใช้พอร์ตนี้");
                return;
            }

            if (Phase.Kind == ServerPhaseKind.Stopping)
            {
                Phase = ServerPhase.Stopped;
                return;
            }

            if (!_preservingFailureOnStop && (Phase.IsRunning || Phase.Kind == ServerPhaseKind.Starting))
            {
                Phase = exitCode == 0
                    ? ServerPhase.Stopped
                    : ServerPhase.Failed($"เซิร์ฟเวอร์หยุดทำงานกะทันหัน (exit code {exitCode})");
            }
        });
    }

    private async Task WaitForServerReadyAsync(int port, EngineManifest manifest, CancellationToken ct)
    {
        var deadline = DateTime.UtcNow.AddSeconds(20);
        while (!ct.IsCancellationRequested && DateTime.UtcNow < deadline)
        {
            var snap = await FetchStatusAsync(port, manifest, ct);
            if (snap != null)
            {
                PostToUi(() =>
                {
                    if (ct.IsCancellationRequested || Phase.Kind != ServerPhaseKind.Starting)
                    {
                        return;
                    }

                    Status = snap;
                    Phase = ServerPhase.Running;
                    UpdateSleepInhibitor();
                    AppendLog($"[Controller] เซิร์ฟเวอร์พร้อมใช้งานแล้ว: {snap.TvUrl}");

                    if (Config.AutoOpenTv)
                    {
                        BrowserLauncher.OpenTv(snap.TvUrl, kioskMode: false, AppendLog);
                    }

                    StartPollingLoop(port, manifest);
                });
                return;
            }

            try
            {
                await Task.Delay(400, ct);
            }
            catch (OperationCanceledException)
            {
                return;
            }
        }

        if (!ct.IsCancellationRequested)
        {
            PostToUi(() =>
            {
                if (Phase.Kind == ServerPhaseKind.Starting)
                {
                    Phase = ServerPhase.Failed($"เซิร์ฟเวอร์ไม่ตอบสนองบนพอร์ต {port} ภายใน 20 วินาที กรุณาตรวจสอบแท็บบันทึกระบบ");
                }
            });
        }
    }

    private void StartPollingLoop(int port, EngineManifest manifest)
    {
        _pollCts?.Cancel();
        var cts = new CancellationTokenSource();
        _pollCts = cts;

        _ = Task.Run(async () =>
        {
            while (!cts.Token.IsCancellationRequested)
            {
                try
                {
                    await Task.Delay(2000, cts.Token);
                }
                catch (OperationCanceledException)
                {
                    break;
                }

                var snap = await FetchStatusAsync(port, manifest, cts.Token);
                if (snap != null)
                {
                    PostToUi(() =>
                    {
                        if (!cts.Token.IsCancellationRequested && Phase.IsRunning)
                        {
                            Status = snap;
                        }
                    });
                }
            }
        }, cts.Token);
    }

    private async Task<ControllerStatusSnapshot?> FetchStatusAsync(int port, EngineManifest manifest, CancellationToken ct)
    {
        try
        {
            var primaryUrl = $"http://127.0.0.1:{port}{NormalizePath(manifest.StatusPath)}";
            using var resp = await _httpClient.GetAsync(primaryUrl, ct);
            if (resp.IsSuccessStatusCode)
            {
                var body = await resp.Content.ReadAsStringAsync(ct);
                var decoded = ControllerStatusSnapshot.DecodeControllerStatus(body, port, manifest);
                if (decoded != null)
                {
                    return decoded;
                }
            }
        }
        catch
        {
            // Fall through to legacy endpoint
        }

        try
        {
            var fallbackUrl = $"http://127.0.0.1:{port}{NormalizePath(manifest.FallbackStatusPath)}";
            using var resp = await _httpClient.GetAsync(fallbackUrl, ct);
            if (resp.IsSuccessStatusCode)
            {
                var body = await resp.Content.ReadAsStringAsync(ct);
                return ControllerStatusSnapshot.DecodeLegacyState(body, port, manifest);
            }
        }
        catch
        {
            // Server not ready yet
        }

        return null;
    }

    private void UpdateSleepInhibitor()
    {
        if (Phase.IsRunning && Config.PreventSleep)
        {
            IsSleepPrevented = _sleepInhibitor.Acquire(AppendLog);
        }
        else
        {
            _sleepInhibitor.Release(AppendLog);
            IsSleepPrevented = false;
        }
    }

    private static void TrySendSignal(int pid, string signal)
    {
        try
        {
            var psi = new ProcessStartInfo
            {
                FileName = "kill",
                UseShellExecute = false,
                CreateNoWindow = true
            };
            psi.ArgumentList.Add($"-{signal}");
            psi.ArgumentList.Add(pid.ToString());
            using var p = Process.Start(psi);
            p?.WaitForExit(1000);
        }
        catch
        {
            // Ignore signal failure; fallback kill will handle it
        }
    }

    private static string NormalizePath(string? path)
    {
        if (string.IsNullOrWhiteSpace(path)) return "/";
        return path.StartsWith('/') ? path : $"/{path}";
    }

    private static void PostToUi(Action action)
    {
        if (Dispatcher.UIThread.CheckAccess())
        {
            action();
        }
        else
        {
            Dispatcher.UIThread.Post(action);
        }
    }

    private void OnPropertyChanged([CallerMemberName] string? name = null)
    {
        PropertyChanged?.Invoke(this, new PropertyChangedEventArgs(name));
    }

    public void Dispose()
    {
        StopServerSyncForExit();
        _copyFeedbackCts?.Cancel();
        _httpClient.Dispose();
        _sleepInhibitor.Dispose();
    }
}
