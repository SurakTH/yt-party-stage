using System.Collections.ObjectModel;
using System.ComponentModel;
using System.Diagnostics;
using System.IO;
using System.Net;
using System.Net.Http;
using System.Reflection;
using System.Runtime.CompilerServices;
using System.Text;
using System.Windows;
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
    private NativeInterop.ChildProcessJob? _processJob;
    private CancellationTokenSource? _healthCts;
    private CancellationTokenSource? _pollCts;
    private CancellationTokenSource? _copyFeedbackCts;
    private EngineManifest _activeManifest = EngineManifest.Default;
    private bool _preservingFailureOnStop;
    private int _nextLogId = 1;

    public event PropertyChangedEventHandler? PropertyChanged;

    public string AppSupportDir { get; }
    public string DataDir { get; }
    public string ConfigFilePath { get; }
    public ObservableCollection<LogEntry> Logs { get; } = new();

    public ServerManager()
    {
        var localAppData = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
        AppSupportDir = Path.Combine(localAppData, "Party Karaoke");
        DataDir = Path.Combine(AppSupportDir, "data");
        ConfigFilePath = Path.Combine(AppSupportDir, "controller-config.json");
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
            var infoVer = Assembly.GetExecutingAssembly()
                .GetCustomAttribute<AssemblyInformationalVersionAttribute>()?.InformationalVersion;
            if (!string.IsNullOrWhiteSpace(infoVer))
            {
                var plusIdx = infoVer.IndexOf('+');
                return plusIdx >= 0 ? infoVer[..plusIdx] : infoVer;
            }
            var asmVer = Assembly.GetExecutingAssembly().GetName().Version;
            return asmVer != null ? $"{asmVer.Major}.{asmVer.Minor}.{asmVer.Build}" : ActiveEngineVersion;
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
            if (Status != null)
            {
                if (SelectedNetworkTab == NetworkTab.Tailscale && !string.IsNullOrWhiteSpace(Status.TailscaleUrl))
                {
                    return Status.TailscaleUrl;
                }
                return Status.LanUrl;
            }
            return $"http://localhost:{Config.Port}";
        }
    }

    public void RefreshEngineMetadata()
    {
        var (directory, isCustom) = ResolveEngineDirectory();
        IsUsingCustomEngine = isCustom;
        _activeManifest = EngineManifest.Load(directory);
        ActiveEngineVersion = _activeManifest.AppVersion;

        var nodeRes = ResolveNodeBinary(directory);
        NodeRuntimeLabel = nodeRes.Label;
    }

    private static string? ResolveBundledEngineDirectory()
    {
        var baseEngine = Path.Combine(AppContext.BaseDirectory, "engine");
        if (Directory.Exists(baseEngine) && File.Exists(Path.Combine(baseEngine, "server", "index.js")))
        {
            return baseEngine;
        }

        // Dev fallback: walk up from bin/ or current working directory to find repo root
        foreach (var startDir in new[] { Directory.GetCurrentDirectory(), AppContext.BaseDirectory })
        {
            var dir = new DirectoryInfo(startDir);
            for (var i = 0; i < 6 && dir != null; i++)
            {
                if (File.Exists(Path.Combine(dir.FullName, "server", "index.js")))
                {
                    return dir.FullName;
                }
                dir = dir.Parent;
            }
        }

        return null;
    }

    private (string Directory, bool IsCustom) ResolveEngineDirectory()
    {
        if (Config.EngineSourceMode == EngineSourceMode.Custom)
        {
            var trimmed = (Config.CustomEnginePath ?? string.Empty).Trim();
            if (!string.IsNullOrEmpty(trimmed) && Directory.Exists(trimmed))
            {
                var manifest = EngineManifest.Load(trimmed);
                var entryPath = Path.Combine(trimmed, manifest.Entry.Replace('/', Path.DirectorySeparatorChar));
                if (File.Exists(entryPath))
                {
                    return (trimmed, true);
                }
            }
        }

        var bundled = ResolveBundledEngineDirectory();
        if (!string.IsNullOrEmpty(bundled))
        {
            return (bundled, false);
        }

        return (Directory.GetCurrentDirectory(), false);
    }

    private static (string? Path, string Label) ResolveNodeBinary(string engineDir)
    {
        var bundledNode = Path.Combine(AppContext.BaseDirectory, "engine", "bin", "node.exe");
        if (File.Exists(bundledNode))
        {
            return (bundledNode, "Bundled node.exe");
        }

        var engineLocalNode = Path.Combine(engineDir, "bin", "node.exe");
        if (File.Exists(engineLocalNode))
        {
            return (engineLocalNode, "Bundled node.exe");
        }

        var pathEnv = Environment.GetEnvironmentVariable("PATH") ?? string.Empty;
        foreach (var segment in pathEnv.Split(Path.PathSeparator, StringSplitOptions.RemoveEmptyEntries))
        {
            try
            {
                var candidate = Path.Combine(segment.Trim(), "node.exe");
                if (File.Exists(candidate))
                {
                    return (candidate, "System node.exe");
                }
            }
            catch
            {
                // Ignore invalid PATH segment
            }
        }

        var programFilesNode = Path.Combine(
            Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles),
            "nodejs",
            "node.exe"
        );
        if (File.Exists(programFilesNode))
        {
            return (programFilesNode, "System node.exe");
        }

        return (null, "ไม่พบ node.exe");
    }

    public void StartServer()
    {
        if (Phase.IsRunning || Phase.IsBusy) return;

        if (Config.Port < 1024 || Config.Port > 65535)
        {
            Phase = ServerPhase.Failed($"พอร์ต {Config.Port} ไม่ถูกต้อง (ต้องอยู่ระหว่าง 1024–65535)");
            return;
        }

        var (engineDir, isCustom) = ResolveEngineDirectory();
        IsUsingCustomEngine = isCustom;
        _activeManifest = EngineManifest.Load(engineDir);
        ActiveEngineVersion = _activeManifest.AppVersion;

        if (Config.EngineSourceMode == EngineSourceMode.Custom && !isCustom)
        {
            Phase = ServerPhase.Failed($"ไม่พบไฟล์ {_activeManifest.Entry} ในโฟลเดอร์ Custom Engine ที่เลือก");
            return;
        }

        var (nodePath, nodeLabel) = ResolveNodeBinary(engineDir);
        NodeRuntimeLabel = nodeLabel;
        if (string.IsNullOrEmpty(nodePath))
        {
            Phase = ServerPhase.Failed("ไม่พบ Node.js runtime (node.exe) สำหรับเริ่มเซิร์ฟเวอร์");
            return;
        }

        var entryPath = Path.Combine(engineDir, _activeManifest.Entry.Replace('/', Path.DirectorySeparatorChar));
        if (!File.Exists(entryPath))
        {
            Phase = ServerPhase.Failed($"ไม่พบไฟล์เซิร์ฟเวอร์ที่ {entryPath}");
            return;
        }

        try
        {
            Directory.CreateDirectory(DataDir);
        }
        catch (Exception ex)
        {
            Phase = ServerPhase.Failed($"ไม่สามารถสร้างโฟลเดอร์ข้อมูลได้: {ex.Message}");
            return;
        }

        Phase = ServerPhase.Starting;
        _preservingFailureOnStop = false;
        Status = null;
        AppendLog($"[Controller] กำลังเริ่ม Engine v{_activeManifest.AppVersion} บนพอร์ต {Config.Port} ({nodeLabel})...");

        var psi = new ProcessStartInfo
        {
            FileName = nodePath,
            Arguments = $"\"{entryPath}\"",
            WorkingDirectory = engineDir,
            CreateNoWindow = true,
            UseShellExecute = false,
            RedirectStandardOutput = true,
            RedirectStandardError = true,
            StandardOutputEncoding = Encoding.UTF8,
            StandardErrorEncoding = Encoding.UTF8
        };

        psi.Environment["NODE_ENV"] = "production";
        foreach (var kv in ControllerConfig.ParseEnvVars(Config.CustomEnvVars))
        {
            psi.Environment[kv.Key] = kv.Value;
        }
        psi.Environment["PORT"] = Config.Port.ToString();
        psi.Environment["KARAOKE_DATA_DIR"] = DataDir;
        var trimmedKey = (Config.YoutubeApiKey ?? string.Empty).Trim();
        if (!string.IsNullOrEmpty(trimmedKey))
        {
            psi.Environment["YOUTUBE_API_KEY"] = trimmedKey;
        }

        var proc = new Process
        {
            StartInfo = psi,
            EnableRaisingEvents = true
        };
        var runState = new ProcessRunState();

        proc.OutputDataReceived += (_, e) =>
        {
            if (!string.IsNullOrEmpty(e.Data))
            {
                RunOnUiThread(() => AppendLog(e.Data));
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
                RunOnUiThread(() => AppendLog(e.Data));
            }
        };

        proc.Exited += (_, _) =>
        {
            RunOnUiThread(() => HandleProcessExited(proc, runState));
        };

        try
        {
            if (!proc.Start())
            {
                Phase = ServerPhase.Failed("ไม่สามารถเปิดโปรเซส Node.js ได้");
                proc.Dispose();
                return;
            }

            _process = proc;
            _processJob?.Dispose();
            _processJob = new NativeInterop.ChildProcessJob();
            _processJob.AssignProcess(proc);

            proc.BeginOutputReadLine();
            proc.BeginErrorReadLine();
            StartHealthCheck(Config.Port, _activeManifest);
        }
        catch (Exception ex)
        {
            Phase = ServerPhase.Failed($"ไม่สามารถเปิด Engine ได้: {ex.Message}");
            proc.Dispose();
        }
    }

    private void HandleProcessExited(Process finishedProc, ProcessRunState runState)
    {
        if (!ReferenceEquals(_process, finishedProc))
        {
            return;
        }

        int exitCode = 0;
        try
        {
            exitCode = finishedProc.ExitCode;
        }
        catch
        {
            // Ignore
        }

        CancelBackgroundTasks();
        ReleaseSleepAssertion();
        _processJob?.Dispose();
        _processJob = null;
        _process = null;
        finishedProc.Dispose();

        if (_preservingFailureOnStop)
        {
            _preservingFailureOnStop = false;
            Status = null;
            return;
        }

        if (Phase.Kind == ServerPhaseKind.Stopping)
        {
            Phase = ServerPhase.Stopped;
            Status = null;
            AppendLog("[Controller] หยุดเซิร์ฟเวอร์เรียบร้อยแล้ว");
            return;
        }

        if (exitCode != 0)
        {
            var recentLogs = string.Join("\n", Logs.TakeLast(12).Select(l => l.Text));
            if (runState.DidSeeAddressInUse() || recentLogs.Contains("EADDRINUSE", StringComparison.OrdinalIgnoreCase))
            {
                Phase = ServerPhase.Failed(
                    $"พอร์ต {Config.Port} ถูกใช้งานอยู่แล้ว — ลองเปลี่ยนพอร์ตในหน้าตั้งค่าหรือปิดเซิร์ฟเวอร์เดิมก่อน"
                );
            }
            else if (!Phase.IsFailed)
            {
                Phase = ServerPhase.Failed(
                    $"เซิร์ฟเวอร์ปิดตัวกะทันหัน (Exit code {exitCode}) — เปิดดูแท็บ \"บันทึกระบบ\" เพื่อตรวจสอบ"
                );
            }
        }
        else
        {
            Phase = ServerPhase.Stopped;
            Status = null;
        }
    }

    public void StopServer(bool preservingFailure = false)
    {
        var proc = _process;
        if (proc == null)
        {
            CancelBackgroundTasks();
            ReleaseSleepAssertion();
            if (!preservingFailure)
            {
                Phase = ServerPhase.Stopped;
            }
            Status = null;
            return;
        }

        bool isRunning = false;
        try
        {
            isRunning = !proc.HasExited;
        }
        catch
        {
            isRunning = false;
        }

        if (!isRunning)
        {
            CancelBackgroundTasks();
            ReleaseSleepAssertion();
            if (!preservingFailure)
            {
                Phase = ServerPhase.Stopped;
            }
            Status = null;
            return;
        }

        _preservingFailureOnStop = preservingFailure;
        if (!preservingFailure)
        {
            Phase = ServerPhase.Stopping;
        }
        CancelBackgroundTasks();
        ReleaseSleepAssertion();
        AppendLog("[Controller] กำลังสั่งหยุดเซิร์ฟเวอร์...");

        try
        {
            proc.Kill(entireProcessTree: true);
        }
        catch
        {
            // Ignore if already exited
        }
    }

    public void StopServerSyncForQuit()
    {
        CancelBackgroundTasks();
        ReleaseSleepAssertion();

        var proc = _process;
        if (proc != null)
        {
            try
            {
                if (!proc.HasExited)
                {
                    proc.Kill(entireProcessTree: true);
                    proc.WaitForExit(2000);
                }
            }
            catch
            {
                // Ignore
            }
            finally
            {
                proc.Dispose();
                _process = null;
            }
        }

        _processJob?.Dispose();
        _processJob = null;
    }

    public void RestartIfRunning()
    {
        if (Phase.IsRunning || Phase.IsBusy)
        {
            StopServer();
            _ = Task.Run(async () =>
            {
                for (var i = 0; i < 30; i++)
                {
                    if (Phase.Kind == ServerPhaseKind.Stopped) break;
                    await Task.Delay(100);
                }
                RunOnUiThread(StartServer);
            });
        }
        else
        {
            RefreshEngineMetadata();
        }
    }

    public void UpdateConfig(ControllerConfig newConfig, bool restartIfNeeded)
    {
        var needsRestart =
            newConfig.Port != Config.Port ||
            newConfig.YoutubeApiKey != Config.YoutubeApiKey ||
            newConfig.EngineSourceMode != Config.EngineSourceMode ||
            newConfig.CustomEnginePath != Config.CustomEnginePath ||
            newConfig.CustomEnvVars != Config.CustomEnvVars;

        Config = newConfig.Clone();
        try
        {
            Config.Save(ConfigFilePath);
        }
        catch (Exception ex)
        {
            AppendLog($"[Controller] บันทึกตั้งค่าไม่สำเร็จ: {ex.Message}");
        }

        RefreshEngineMetadata();
        UpdateSleepAssertionForCurrentState();

        if (needsRestart)
        {
            if (restartIfNeeded && Phase.IsRunning)
            {
                RestartIfRunning();
            }
            else if (Phase.IsFailed)
            {
                Phase = ServerPhase.Stopped;
            }
        }
    }

    public void SetPreventSleep(bool enabled)
    {
        Config.PreventSleep = enabled;
        try
        {
            Config.Save(ConfigFilePath);
        }
        catch
        {
            // Best effort
        }
        OnPropertyChanged(nameof(Config));
        UpdateSleepAssertionForCurrentState();
    }

    public void OpenTvInBrowser(bool kioskMode = false)
    {
        var target = Status?.TvUrl ?? $"http://localhost:{Config.Port}{_activeManifest.TvPath}";
        BrowserLauncher.OpenTv(target, kioskMode, Config.TvMonitorDevice, msg => RunOnUiThread(() => AppendLog(msg)));
    }

    public void OpenRemoteInBrowser()
    {
        var target = Status?.RemoteUrl ?? $"http://localhost:{Config.Port}{_activeManifest.RemotePath}";
        BrowserLauncher.OpenUrl(target);
    }

    public void OpenDataFolderInExplorer()
    {
        BrowserLauncher.OpenFolderInExplorer(DataDir);
    }

    public void CopyJoinUrl()
    {
        try
        {
            Clipboard.SetText(CurrentDisplayUrl);
            CopiedFeedback = true;
            _copyFeedbackCts?.Cancel();
            _copyFeedbackCts = new CancellationTokenSource();
            var token = _copyFeedbackCts.Token;
            _ = Task.Run(async () =>
            {
                try
                {
                    await Task.Delay(2000, token);
                    RunOnUiThread(() => CopiedFeedback = false);
                }
                catch (OperationCanceledException)
                {
                }
            }, token);
        }
        catch (Exception ex)
        {
            AppendLog($"[Controller] คัดลอกลิงก์ไม่สำเร็จ: {ex.Message}");
        }
    }

    public void CopyLogs()
    {
        try
        {
            var text = string.Join(Environment.NewLine, Logs.Select(l => l.Text));
            Clipboard.SetText(text);
        }
        catch (Exception ex)
        {
            AppendLog($"[Controller] คัดลอก Log ไม่สำเร็จ: {ex.Message}");
        }
    }

    public void ClearLogs()
    {
        Logs.Clear();
        AppendLog("[Controller] ล้างหน้าจอ Log แล้ว");
    }

    public async Task ResetPartyDataAsync()
    {
        await StopServerAndWaitAsync();
        NativeInterop.MoveToRecycleBinOrDelete(DataDir);
        Directory.CreateDirectory(DataDir);
        AppendLog("[Controller] ล้างข้อมูลปาร์ตี้เรียบร้อยแล้ว (ย้ายไฟล์เดิมไปไว้ใน Recycle Bin)");
    }

    public async Task FactoryResetAllAsync()
    {
        await StopServerAndWaitAsync();
        NativeInterop.MoveToRecycleBinOrDelete(DataDir);
        NativeInterop.MoveToRecycleBinOrDelete(ConfigFilePath);
        Directory.CreateDirectory(DataDir);
        Config = new ControllerConfig();
        SelectedNetworkTab = NetworkTab.Lan;
        RefreshEngineMetadata();
        AppendLog("[Controller] รีเซ็ตข้อมูลและการตั้งค่าทั้งหมดกลับเป็นค่าเริ่มต้นแล้ว (ย้ายไฟล์เดิมไปไว้ใน Recycle Bin)");
    }

    private async Task StopServerAndWaitAsync()
    {
        if (_process != null || Phase.IsRunning || Phase.IsBusy)
        {
            StopServer();
            for (var i = 0; i < 25; i++)
            {
                if (_process == null) break;
                await Task.Delay(100);
            }
        }

        CancelBackgroundTasks();
        ReleaseSleepAssertion();
        _processJob?.Dispose();
        _processJob = null;
        if (_process != null)
        {
            try
            {
                if (!_process.HasExited)
                {
                    _process.Kill(entireProcessTree: true);
                    _process.WaitForExit(1000);
                }
            }
            catch
            {
            }
            _process.Dispose();
            _process = null;
        }
        Status = null;
        Phase = ServerPhase.Stopped;
    }

    private void StartHealthCheck(int port, EngineManifest manifest)
    {
        _healthCts?.Cancel();
        _healthCts = new CancellationTokenSource();
        var token = _healthCts.Token;

        _ = Task.Run(async () =>
        {
            var deadline = DateTime.UtcNow.AddSeconds(15);
            while (!token.IsCancellationRequested && DateTime.UtcNow < deadline)
            {
                var snapshot = await FetchStatusAsync(port, manifest, token);
                if (snapshot != null)
                {
                    RunOnUiThread(() =>
                    {
                        if (token.IsCancellationRequested) return;
                        Status = snapshot;
                        if (!string.IsNullOrWhiteSpace(snapshot.AppVersion))
                        {
                            ActiveEngineVersion = snapshot.AppVersion;
                        }
                        if (snapshot.TailscaleUrl == null && SelectedNetworkTab == NetworkTab.Tailscale)
                        {
                            SelectedNetworkTab = NetworkTab.Lan;
                        }
                        Phase = ServerPhase.Running;
                        UpdateSleepAssertionForCurrentState();
                        if (Config.AutoOpenTv)
                        {
                            OpenTvInBrowser(kioskMode: false);
                        }
                        StartLivePolling(port, manifest);
                    });
                    return;
                }

                try
                {
                    await Task.Delay(300, token);
                }
                catch (OperationCanceledException)
                {
                    return;
                }
            }

            if (!token.IsCancellationRequested)
            {
                RunOnUiThread(() =>
                {
                    if (Phase.Kind == ServerPhaseKind.Starting)
                    {
                        Phase = ServerPhase.Failed("เซิร์ฟเวอร์ใช้เวลาเริ่มนานเกินกำหนด (Timeout 15 วินาที)");
                        StopServer(preservingFailure: true);
                    }
                });
            }
        }, token);
    }

    private void StartLivePolling(int port, EngineManifest manifest)
    {
        _pollCts?.Cancel();
        _pollCts = new CancellationTokenSource();
        var token = _pollCts.Token;

        _ = Task.Run(async () =>
        {
            while (!token.IsCancellationRequested)
            {
                try
                {
                    await Task.Delay(2500, token);
                }
                catch (OperationCanceledException)
                {
                    return;
                }

                if (!Phase.IsRunning) return;

                var snapshot = await FetchStatusAsync(port, manifest, token);
                if (snapshot != null)
                {
                    RunOnUiThread(() =>
                    {
                        if (token.IsCancellationRequested || !Phase.IsRunning) return;
                        Status = snapshot;
                        if (snapshot.TailscaleUrl == null && SelectedNetworkTab == NetworkTab.Tailscale)
                        {
                            SelectedNetworkTab = NetworkTab.Lan;
                        }
                    });
                }
            }
        }, token);
    }

    private async Task<ControllerStatusSnapshot?> FetchStatusAsync(
        int port,
        EngineManifest manifest,
        CancellationToken token
    )
    {
        var primaryPath = manifest.StatusPath.StartsWith('/') ? manifest.StatusPath : "/" + manifest.StatusPath;
        try
        {
            using var resp = await _httpClient.GetAsync($"http://127.0.0.1:{port}{primaryPath}", token);
            if (resp.StatusCode == HttpStatusCode.OK)
            {
                var body = await resp.Content.ReadAsStringAsync(token);
                var snap = ControllerStatusSnapshot.DecodeControllerStatus(body, port, manifest);
                if (snap != null) return snap;
            }
            else if (resp.StatusCode != HttpStatusCode.NotFound)
            {
                return null;
            }
        }
        catch
        {
            return null;
        }

        // Fallback to /api/state for older engine versions
        var fallbackPath = manifest.FallbackStatusPath.StartsWith('/')
            ? manifest.FallbackStatusPath
            : "/" + manifest.FallbackStatusPath;
        try
        {
            using var resp = await _httpClient.GetAsync($"http://127.0.0.1:{port}{fallbackPath}", token);
            if (resp.StatusCode == HttpStatusCode.OK)
            {
                var body = await resp.Content.ReadAsStringAsync(token);
                return ControllerStatusSnapshot.DecodeLegacyState(body, port, manifest);
            }
        }
        catch
        {
            // Ignore
        }

        return null;
    }

    private void UpdateSleepAssertionForCurrentState()
    {
        if (Phase.IsRunning && Config.PreventSleep)
        {
            IsSleepPrevented = NativeInterop.SetPreventSleep(true);
        }
        else
        {
            ReleaseSleepAssertion();
        }
    }

    private void ReleaseSleepAssertion()
    {
        if (IsSleepPrevented)
        {
            NativeInterop.SetPreventSleep(false);
            IsSleepPrevented = false;
        }
    }

    private void CancelBackgroundTasks()
    {
        _healthCts?.Cancel();
        _pollCts?.Cancel();
    }

    private void AppendLog(string line)
    {
        Logs.Add(new LogEntry(_nextLogId++, line));
        while (Logs.Count > MaxLogLines)
        {
            Logs.RemoveAt(0);
        }
    }

    private static void RunOnUiThread(Action action)
    {
        var dispatcher = Application.Current?.Dispatcher;
        if (dispatcher == null || dispatcher.CheckAccess())
        {
            action();
        }
        else
        {
            dispatcher.BeginInvoke(action);
        }
    }

    private void OnPropertyChanged([CallerMemberName] string? propertyName = null) =>
        PropertyChanged?.Invoke(this, new PropertyChangedEventArgs(propertyName));

    public void Dispose()
    {
        StopServerSyncForQuit();
        _copyFeedbackCts?.Cancel();
        _httpClient.Dispose();
    }
}
