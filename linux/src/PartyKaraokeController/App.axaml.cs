using Avalonia;
using Avalonia.Controls;
using Avalonia.Controls.ApplicationLifetimes;
using Avalonia.Markup.Xaml;
using Avalonia.Platform;
using PartyKaraokeController.Services;

namespace PartyKaraokeController;

public partial class App : Application
{
    public ServerManager? ServerManager { get; private set; }
    private TrayIcon? _trayIcon;
    private NativeMenuItem? _toggleServerItem;
    private bool _isExplicitQuit;

    public override void Initialize()
    {
        AvaloniaXamlLoader.Load(this);
    }

    public override void OnFrameworkInitializationCompleted()
    {
        if (ApplicationLifetime is IClassicDesktopStyleApplicationLifetime desktop)
        {
            var manager = new ServerManager();
            ServerManager = manager;

            var mainWindow = new MainWindow(manager);
            desktop.MainWindow = mainWindow;
            desktop.ShutdownMode = ShutdownMode.OnExplicitShutdown;

            mainWindow.QuitRequested += (_, _) =>
            {
                _isExplicitQuit = true;
                manager.StopServerSyncForExit();
                desktop.Shutdown();
            };

            mainWindow.ShouldMinimizeToTray = () => !_isExplicitQuit && manager.Config.MinimizeToTrayOnClose;

            SetupTrayIcon(desktop, mainWindow, manager);

            manager.PropertyChanged += (_, e) =>
            {
                if (e.PropertyName == nameof(ServerManager.Phase))
                {
                    UpdateTrayMenuText(manager);
                }
            };

            desktop.ShutdownRequested += (_, _) =>
            {
                _isExplicitQuit = true;
                manager.StopServerSyncForExit();
            };

            desktop.Exit += (_, _) =>
            {
                if (_trayIcon != null)
                {
                    _trayIcon.IsVisible = false;
                    _trayIcon.Dispose();
                    _trayIcon = null;
                }
                manager.Dispose();
            };

            if (manager.Config.AutoStartOnLaunch)
            {
                mainWindow.Opened += (_, _) => manager.StartServer();
            }
        }

        base.OnFrameworkInitializationCompleted();
    }

    private void SetupTrayIcon(
        IClassicDesktopStyleApplicationLifetime desktop,
        MainWindow mainWindow,
        ServerManager manager
    )
    {
        try
        {
            var iconUri = new Uri("avares://party-karaoke/Resources/app-icon.png");
            WindowIcon? trayWindowIcon = null;
            if (AssetLoader.Exists(iconUri))
            {
                using var stream = AssetLoader.Open(iconUri);
                trayWindowIcon = new WindowIcon(stream);
            }

            var menu = new NativeMenu();

            var showItem = new NativeMenuItem("แสดงหน้าต่าง Party Karaoke");
            showItem.Click += (_, _) => RestoreWindow(mainWindow);
            menu.Add(showItem);

            _toggleServerItem = new NativeMenuItem("เริ่มเซิร์ฟเวอร์");
            _toggleServerItem.Click += (_, _) =>
            {
                if (manager.Phase.IsRunning)
                {
                    _ = manager.StopServerAsync();
                }
                else
                {
                    manager.StartServer();
                }
            };
            menu.Add(_toggleServerItem);

            var openTvItem = new NativeMenuItem("เปิดหน้าจอทีวี (/tv)");
            openTvItem.Click += (_, _) => manager.OpenTv(kioskMode: false);
            menu.Add(openTvItem);

            menu.Add(new NativeMenuItemSeparator());

            var quitItem = new NativeMenuItem("ออกจาก Party Karaoke");
            quitItem.Click += (_, _) =>
            {
                _isExplicitQuit = true;
                manager.StopServerSyncForExit();
                desktop.Shutdown();
            };
            menu.Add(quitItem);

            _trayIcon = new TrayIcon
            {
                Icon = trayWindowIcon,
                ToolTipText = "Party Karaoke — Linux Controller",
                Menu = menu,
                IsVisible = true
            };
            _trayIcon.Clicked += (_, _) => RestoreWindow(mainWindow);
        }
        catch (Exception ex)
        {
            manager.AppendLog($"[Controller] ไม่สามารถสร้าง System Tray icon ได้: {ex.Message}");
        }
    }

    private void UpdateTrayMenuText(ServerManager manager)
    {
        if (_toggleServerItem != null)
        {
            _toggleServerItem.Header = manager.Phase.IsRunning ? "หยุดเซิร์ฟเวอร์" : "เริ่มเซิร์ฟเวอร์";
        }
    }

    private static void RestoreWindow(MainWindow mainWindow)
    {
        mainWindow.Show();
        mainWindow.WindowState = WindowState.Normal;
        mainWindow.Activate();
    }
}
