using System.ComponentModel;
using System.Windows;
using System.Windows.Interop;
using System.Windows.Media;
using PartyKaraokeController.Models;
using PartyKaraokeController.Services;

namespace PartyKaraokeController;

public partial class MainWindow : Window
{
    private readonly ServerManager _manager;

    public MainWindow(ServerManager manager)
    {
        _manager = manager;
        InitializeComponent();

        OverviewPage.Bind(_manager);
        SettingsPage.Bind(_manager);
        LogsPage.Bind(_manager);

        _manager.PropertyChanged += OnManagerPropertyChanged;
        UpdateSidebarSummary();
    }

    protected override void OnSourceInitialized(EventArgs e)
    {
        base.OnSourceInitialized(e);
        var hwnd = new WindowInteropHelper(this).Handle;
        NativeInterop.EnableDarkTitleBarAndBackdrop(hwnd);
    }

    protected override void OnClosing(CancelEventArgs e)
    {
        if (Application.Current is App app)
        {
            if (app.IsExiting)
            {
                base.OnClosing(e);
                return;
            }

            if (_manager.Phase.IsRunning || _manager.Phase.IsBusy)
            {
                if (_manager.Config.MinimizeToTrayOnClose)
                {
                    e.Cancel = true;
                    Hide();
                    app.NotifyMinimizedToTray();
                    return;
                }

                e.Cancel = true;
                app.RequestApplicationExit();
                return;
            }

            e.Cancel = true;
            app.PerformCleanExit();
            return;
        }

        base.OnClosing(e);
    }

    private void NavTab_Checked(object sender, RoutedEventArgs e)
    {
        if (OverviewPage == null || SettingsPage == null || LogsPage == null) return;

        OverviewPage.Visibility = sender == NavOverview ? Visibility.Visible : Visibility.Collapsed;
        SettingsPage.Visibility = sender == NavSettings ? Visibility.Visible : Visibility.Collapsed;
        LogsPage.Visibility = sender == NavLogs ? Visibility.Visible : Visibility.Collapsed;

        if (sender == NavSettings)
        {
            SettingsPage.RefreshOnTabActivated();
        }
    }

    private void OnManagerPropertyChanged(object? sender, PropertyChangedEventArgs e)
    {
        if (e.PropertyName is nameof(ServerManager.Phase)
            or nameof(ServerManager.Config)
            or nameof(ServerManager.ActiveEngineVersion)
            or nameof(ServerManager.IsUsingCustomEngine))
        {
            Dispatcher.BeginInvoke(UpdateSidebarSummary);
        }
    }

    private void UpdateSidebarSummary()
    {
        AppVersionText.Text = $"v{_manager.BundleAppVersion}";
        if (_manager.IsUsingCustomEngine)
        {
            CustomEngineHeaderBadge.Text = $"โหมด Custom Engine (v{_manager.ActiveEngineVersion})";
            CustomEngineHeaderBadge.Visibility = Visibility.Visible;
        }
        else
        {
            CustomEngineHeaderBadge.Visibility = Visibility.Collapsed;
        }

        SidebarStatusText.Text = _manager.Phase.TitleText;
        SidebarEngineText.Text = $"Engine v{_manager.ActiveEngineVersion} • Port {_manager.Config.Port}";

        var brushKey = _manager.Phase.Kind switch
        {
            ServerPhaseKind.Running => "SuccessBrush",
            ServerPhaseKind.Starting or ServerPhaseKind.Stopping => "WarningBrush",
            ServerPhaseKind.Failed => "DangerBrush",
            _ => "TextMutedBrush"
        };
        SidebarStatusDot.Fill = (Brush)FindResource(brushKey);
    }
}
