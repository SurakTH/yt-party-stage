using System.ComponentModel;
using System.Windows;
using PartyKaraokeController.Models;
using PartyKaraokeController.Services;
using PartyKaraokeController.Views;
using Drawing = System.Drawing;
using Forms = System.Windows.Forms;

namespace PartyKaraokeController;

public partial class App : Application
{
    private const string SingleInstanceMutexName = @"Local\PartyKaraokeControllerMutex";
    private const string ShowWindowEventName = @"Local\PartyKaraokeControllerShowEvent";

    private Mutex? _instanceMutex;
    private EventWaitHandle? _showEvent;
    private CancellationTokenSource? _wakeListenerCts;

    private ServerManager? _serverManager;
    private MainWindow? _mainWindow;
    private Forms.NotifyIcon? _trayIcon;
    private bool _shownTrayHintOnce;

    public bool IsExiting { get; private set; }

    protected override void OnStartup(StartupEventArgs e)
    {
        base.OnStartup(e);

        _instanceMutex = new Mutex(initiallyOwned: true, SingleInstanceMutexName, out var createdNew);
        if (!createdNew)
        {
            try
            {
                using var wakeEvent = EventWaitHandle.OpenExisting(ShowWindowEventName);
                wakeEvent.Set();
            }
            catch
            {
                // Best effort
            }

            _instanceMutex.Dispose();
            _instanceMutex = null;
            Shutdown(0);
            return;
        }

        _showEvent = new EventWaitHandle(initialState: false, EventResetMode.AutoReset, ShowWindowEventName);
        StartSingleInstanceWakeListener();

        _serverManager = new ServerManager();
        _serverManager.PropertyChanged += OnServerManagerPropertyChanged;

        _mainWindow = new MainWindow(_serverManager);
        MainWindow = _mainWindow;

        InitializeSystemTray();
        _mainWindow.Show();

        if (_serverManager.Config.AutoStartOnLaunch)
        {
            _serverManager.StartServer();
        }
    }

    private void StartSingleInstanceWakeListener()
    {
        if (_showEvent == null) return;
        _wakeListenerCts = new CancellationTokenSource();
        var token = _wakeListenerCts.Token;
        _ = Task.Run(() =>
        {
            while (!token.IsCancellationRequested)
            {
                try
                {
                    if (_showEvent.WaitOne(500))
                    {
                        Dispatcher.BeginInvoke(ShowMainWindow);
                    }
                }
                catch
                {
                    break;
                }
            }
        }, token);
    }

    private void InitializeSystemTray()
    {
        Drawing.Icon? icon = null;
        try
        {
            var streamInfo = GetResourceStream(new Uri("pack://application:,,,/Resources/app.ico"));
            if (streamInfo != null)
            {
                icon = new Drawing.Icon(streamInfo.Stream);
            }
        }
        catch
        {
            // Fallback to system icon
        }

        _trayIcon = new Forms.NotifyIcon
        {
            Icon = icon ?? Drawing.SystemIcons.Application,
            Text = "Party Karaoke",
            Visible = true
        };
        _trayIcon.MouseClick += (_, args) =>
        {
            if (args.Button == Forms.MouseButtons.Left)
            {
                Dispatcher.BeginInvoke(ShowMainWindow);
            }
        };
        _trayIcon.DoubleClick += (_, _) => Dispatcher.BeginInvoke(ShowMainWindow);
        RebuildTrayMenu();
    }

    private void OnServerManagerPropertyChanged(object? sender, PropertyChangedEventArgs e)
    {
        if (e.PropertyName is nameof(ServerManager.Phase) or nameof(ServerManager.Status) or nameof(ServerManager.SelectedNetworkTab))
        {
            Dispatcher.BeginInvoke(RebuildTrayMenu);
        }
    }

    private void RebuildTrayMenu()
    {
        if (_trayIcon == null || _serverManager == null) return;

        var phase = _serverManager.Phase;
        var tooltip = $"Party Karaoke — {phase.TitleText}";
        _trayIcon.Text = tooltip.Length > 63 ? tooltip[..63] : tooltip;

        var menu = new Forms.ContextMenuStrip();

        var header = new Forms.ToolStripMenuItem($"Party Karaoke — {phase.TitleText}")
        {
            Enabled = false
        };
        menu.Items.Add(header);
        menu.Items.Add(new Forms.ToolStripSeparator());

        var toggleTitle = phase.IsRunning
            ? "หยุดเซิร์ฟเวอร์"
            : (phase.IsBusy ? phase.TitleText : "เริ่มเซิร์ฟเวอร์");
        var toggleItem = new Forms.ToolStripMenuItem(toggleTitle)
        {
            Enabled = !phase.IsBusy
        };
        toggleItem.Click += (_, _) =>
        {
            if (_serverManager.Phase.IsRunning) _serverManager.StopServer();
            else _serverManager.StartServer();
        };
        menu.Items.Add(toggleItem);

        var tvItem = new Forms.ToolStripMenuItem("เปิดหน้าจอทีวี (/tv)")
        {
            Enabled = phase.IsRunning
        };
        tvItem.Click += (_, _) => _serverManager.OpenTvInBrowser(kioskMode: false);
        menu.Items.Add(tvItem);

        var tvKioskItem = new Forms.ToolStripMenuItem("เปิดหน้าจอทีวี เต็มจอ (Kiosk)")
        {
            Enabled = phase.IsRunning
        };
        tvKioskItem.Click += (_, _) => _serverManager.OpenTvInBrowser(kioskMode: true);
        menu.Items.Add(tvKioskItem);

        var remoteItem = new Forms.ToolStripMenuItem("เปิดรีโมต Host (/)")
        {
            Enabled = phase.IsRunning
        };
        remoteItem.Click += (_, _) => _serverManager.OpenRemoteInBrowser();
        menu.Items.Add(remoteItem);

        var copyTitle = (_serverManager.SelectedNetworkTab == NetworkTab.Tailscale &&
                         !string.IsNullOrWhiteSpace(_serverManager.Status?.TailscaleUrl))
            ? "คัดลอกลิงก์ Tailscale"
            : "คัดลอกลิงก์ Wi-Fi";
        var copyItem = new Forms.ToolStripMenuItem(copyTitle)
        {
            Enabled = phase.IsRunning
        };
        copyItem.Click += (_, _) => _serverManager.CopyJoinUrl();
        menu.Items.Add(copyItem);

        menu.Items.Add(new Forms.ToolStripSeparator());

        var openWinItem = new Forms.ToolStripMenuItem("เปิดหน้าต่างควบคุม");
        openWinItem.Click += (_, _) => ShowMainWindow();
        menu.Items.Add(openWinItem);

        var quitItem = new Forms.ToolStripMenuItem("ออกจาก Party Karaoke");
        quitItem.Click += (_, _) => RequestApplicationExit();
        menu.Items.Add(quitItem);

        var oldMenu = _trayIcon.ContextMenuStrip;
        _trayIcon.ContextMenuStrip = menu;
        oldMenu?.Dispose();
    }

    public void ShowMainWindow()
    {
        if (_mainWindow == null) return;
        if (!_mainWindow.IsVisible)
        {
            _mainWindow.Show();
        }
        if (_mainWindow.WindowState == WindowState.Minimized)
        {
            _mainWindow.WindowState = WindowState.Normal;
        }
        _mainWindow.Activate();
        _mainWindow.Focus();
    }

    public void NotifyMinimizedToTray()
    {
        if (_trayIcon == null || _shownTrayHintOnce) return;
        _shownTrayHintOnce = true;
        _trayIcon.ShowBalloonTip(
            3000,
            "Party Karaoke ยังทำงานอยู่เบื้องหลัง",
            "คลิกไอคอนที่ System Tray เพื่อเปิดหน้าต่างควบคุมหรือสั่งหยุดเซิร์ฟเวอร์",
            Forms.ToolTipIcon.Info
        );
    }

    public void RequestApplicationExit()
    {
        if (IsExiting) return;

        if (_serverManager != null && (_serverManager.Phase.IsRunning || _serverManager.Phase.IsBusy))
        {
            ShowMainWindow();
            var confirmed = FluentConfirmDialog.Show(
                _mainWindow,
                title: "ยืนยันออกจาก Party Karaoke",
                message: "เซิร์ฟเวอร์คาราโอเกะกำลังทำงานอยู่\n\nหากออกจากแอปตอนนี้ หน้าจอทีวีและมือถือของเพื่อนจะหลุดการเชื่อมต่อ ต้องการหยุดเซิร์ฟเวอร์และออกจาก Party Karaoke ใช่ไหม?",
                confirmText: "หยุดและออกจากแอป",
                cancelText: "ยกเลิก",
                isDanger: true
            );
            if (!confirmed)
            {
                return;
            }
        }

        PerformCleanExit();
    }

    public void PerformCleanExit()
    {
        if (IsExiting) return;
        IsExiting = true;

        _wakeListenerCts?.Cancel();
        _serverManager?.Dispose();

        if (_trayIcon != null)
        {
            _trayIcon.Visible = false;
            _trayIcon.Dispose();
            _trayIcon = null;
        }

        _showEvent?.Dispose();
        _showEvent = null;

        try
        {
            _instanceMutex?.ReleaseMutex();
        }
        catch
        {
            // Ignore
        }
        _instanceMutex?.Dispose();
        _instanceMutex = null;

        Shutdown(0);
    }
}
