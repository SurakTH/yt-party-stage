using System.ComponentModel;
using Avalonia.Controls;
using Avalonia.Interactivity;
using Avalonia.Media;
using PartyKaraokeController.Models;
using PartyKaraokeController.Services;
using PartyKaraokeController.Views;

namespace PartyKaraokeController;

public partial class MainWindow : Window
{
    private static readonly SolidColorBrush MutedBrush = new(Color.Parse("#6B7280"));
    private static readonly SolidColorBrush SuccessBrush = new(Color.Parse("#34D399"));
    private static readonly SolidColorBrush GoldBrush = new(Color.Parse("#F59E0B"));
    private static readonly SolidColorBrush DangerBrush = new(Color.Parse("#EF4444"));

    private readonly ServerManager _manager;
    private bool _confirmingClose;
    private bool _allowClose;

    public event EventHandler? QuitRequested;
    public Func<bool>? ShouldMinimizeToTray { get; set; }

    public MainWindow() : this(new ServerManager())
    {
    }

    public MainWindow(ServerManager manager)
    {
        _manager = manager;
        InitializeComponent();

        OverviewPage.AttachManager(_manager);
        SettingsPage.AttachManager(_manager);
        LogsPage.AttachManager(_manager);

        _manager.PropertyChanged += Manager_PropertyChanged;
        UpdateSidebar();

        Closing += MainWindow_Closing;
    }

    public void SelectTab(string tabName)
    {
        switch (tabName)
        {
            case "settings":
                NavSettings.IsChecked = true;
                break;
            case "logs":
                NavLogs.IsChecked = true;
                break;
            default:
                NavOverview.IsChecked = true;
                break;
        }
        ApplyActiveTab();
    }

    public void SelectSettingsSubTab(bool advanced)
    {
        SelectTab("settings");
        SettingsPage.SelectSubTab(advanced);
    }

    private void Manager_PropertyChanged(object? sender, PropertyChangedEventArgs e)
    {
        UpdateSidebar();
    }

    private void UpdateSidebar()
    {
        AppVersionText.Text = $"v{_manager.BundleAppVersion}";
        CustomEngineHeaderBadge.IsVisible = _manager.IsUsingCustomEngine;
        SidebarStatusText.Text = _manager.Phase.TitleText;
        SidebarEngineText.Text = $"Engine v{_manager.ActiveEngineVersion} • Port {_manager.Config.Port}";

        SidebarStatusDot.Fill = _manager.Phase.Kind switch
        {
            ServerPhaseKind.Running => SuccessBrush,
            ServerPhaseKind.Starting or ServerPhaseKind.Stopping => GoldBrush,
            ServerPhaseKind.Failed => DangerBrush,
            _ => MutedBrush
        };
    }

    private void NavTab_Changed(object? sender, RoutedEventArgs e)
    {
        if (OverviewPage == null || SettingsPage == null || LogsPage == null) return;
        ApplyActiveTab();
    }

    private void ApplyActiveTab()
    {
        OverviewPage.IsVisible = NavOverview.IsChecked == true;
        SettingsPage.IsVisible = NavSettings.IsChecked == true;
        LogsPage.IsVisible = NavLogs.IsChecked == true;
        if (SettingsPage.IsVisible)
        {
            SettingsPage.LoadFromManager();
        }
    }

    private async void MainWindow_Closing(object? sender, WindowClosingEventArgs e)
    {
        if (_allowClose) return;

        if (ShouldMinimizeToTray?.Invoke() == true)
        {
            e.Cancel = true;
            Hide();
            return;
        }

        if (_manager.Phase.IsRunning || _manager.Phase.IsBusy)
        {
            if (_confirmingClose)
            {
                e.Cancel = true;
                return;
            }

            e.Cancel = true;
            _confirmingClose = true;
            var confirmed = await ConfirmDialog.ShowAsync(
                this,
                "ปิด Party Karaoke และหยุดเซิร์ฟเวอร์?",
                "เซิร์ฟเวอร์คาราโอเกะกำลังเปิดอยู่ หากปิดหน้าต่างนี้ระบบจะหยุดเซิร์ฟเวอร์และตัดการเชื่อมต่อของมือถือทั้งหมด",
                confirmLabel: "หยุดและออก",
                cancelLabel: "เปิดต่อ"
            );
            _confirmingClose = false;

            if (confirmed)
            {
                _allowClose = true;
                QuitRequested?.Invoke(this, EventArgs.Empty);
                Close();
            }
        }
        else
        {
            _allowClose = true;
            QuitRequested?.Invoke(this, EventArgs.Empty);
        }
    }
}
