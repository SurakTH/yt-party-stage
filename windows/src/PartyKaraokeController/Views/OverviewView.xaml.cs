using System.ComponentModel;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Media;
using PartyKaraokeController.Models;
using PartyKaraokeController.Services;

namespace PartyKaraokeController.Views;

public partial class OverviewView : UserControl
{
    private ServerManager? _manager;
    private bool _suppressToggleEvent;

    public OverviewView()
    {
        InitializeComponent();
    }

    public void Bind(ServerManager manager)
    {
        _manager = manager;
        _manager.PropertyChanged += OnManagerPropertyChanged;
        RefreshAll();
    }

    private void OnManagerPropertyChanged(object? sender, PropertyChangedEventArgs e)
    {
        Dispatcher.BeginInvoke(RefreshAll);
    }

    private void RefreshAll()
    {
        if (_manager == null) return;

        var phase = _manager.Phase;
        HeroStatusTitle.Text = phase.TitleText;
        HeroPortText.Text = $"พอร์ต {_manager.Config.Port}";

        var dotBrushKey = phase.Kind switch
        {
            ServerPhaseKind.Running => "SuccessBrush",
            ServerPhaseKind.Starting or ServerPhaseKind.Stopping => "WarningBrush",
            ServerPhaseKind.Failed => "DangerBrush",
            _ => "TextMutedBrush"
        };
        HeroStatusDot.Fill = (Brush)FindResource(dotBrushKey);

        if (phase.IsFailed && !string.IsNullOrWhiteSpace(phase.ErrorMessage))
        {
            ErrorMessageText.Text = phase.ErrorMessage;
            ErrorBanner.Visibility = Visibility.Visible;
        }
        else
        {
            ErrorBanner.Visibility = Visibility.Collapsed;
        }

        PrimaryServerButton.IsEnabled = !phase.IsBusy;
        if (phase.IsRunning)
        {
            PrimaryServerButton.Background = new SolidColorBrush(Color.FromRgb(0xDC, 0x26, 0x26));
            PrimaryServerButton.Foreground = Brushes.White;
            PrimaryServerIcon.Text = "\uE71A"; // Stop
            PrimaryServerLabel.Text = "หยุดเซิร์ฟเวอร์";
        }
        else if (phase.IsBusy)
        {
            PrimaryServerButton.Background = new SolidColorBrush(Color.FromRgb(0x4B, 0x55, 0x63));
            PrimaryServerButton.Foreground = Brushes.White;
            PrimaryServerIcon.Text = "\uE895";
            PrimaryServerLabel.Text = phase.TitleText;
        }
        else
        {
            PrimaryServerButton.Background = new SolidColorBrush(Color.FromRgb(0x10, 0xB9, 0x81));
            PrimaryServerButton.Foreground = new SolidColorBrush(Color.FromRgb(0x09, 0x0D, 0x16));
            PrimaryServerIcon.Text = "\uE768"; // Play
            PrimaryServerLabel.Text = "เริ่มเซิร์ฟเวอร์";
        }

        RunningSection.Visibility = phase.IsRunning ? Visibility.Visible : Visibility.Collapsed;
        QuickGuideCard.Visibility = phase.IsRunning ? Visibility.Collapsed : Visibility.Visible;

        if (phase.IsRunning)
        {
            var url = _manager.CurrentDisplayUrl;
            NetworkUrlBox.Text = url;
            QrImage.Source = QrCodeHelper.Generate(url);

            if (MonitorHelper.GetMonitorCount() > 1)
            {
                var summary = MonitorHelper.GetTargetSummaryLabel(_manager.Config.TvMonitorDevice);
                MonitorTargetHintText.Text = $"จอทีวีเป้าหมาย (Kiosk): {summary} • กด F11 ออกจากเต็มจอ / Esc ปิดแผงควบคุม";
                MonitorTargetHintText.Visibility = Visibility.Visible;
            }
            else
            {
                MonitorTargetHintText.Visibility = Visibility.Collapsed;
            }

            var hasTailscale = !string.IsNullOrWhiteSpace(_manager.Status?.TailscaleUrl);
            TailscaleTabButton.Visibility = hasTailscale ? Visibility.Visible : Visibility.Collapsed;
            UpdateNetworkTabStyles();

            CopyUrlButton.Content = _manager.CopiedFeedback ? "คัดลอกแล้ว!" : "คัดลอกลิงก์";

            var tvOk = _manager.Status?.TvConnected ?? false;
            TvStatusText.Text = tvOk ? "จอ TV เชื่อมต่อแล้ว" : "รอเปิดจอ TV";
            TvStatusIcon.Foreground = (Brush)FindResource(tvOk ? "SuccessBrush" : "WarningBrush");

            var qCount = _manager.Status?.QueueCount ?? 0;
            QueueCountText.Text = $"คิวเพลง: {qCount}";

            var nowTitle = _manager.Status?.NowPlayingTitle;
            var slotTitle = _manager.Status?.ActiveSlotTitle;
            NowPlayingText.Text = nowTitle ?? slotTitle ?? "ว่างอยู่";
        }

        _suppressToggleEvent = true;
        PreventSleepToggle.IsChecked = _manager.Config.PreventSleep;
        _suppressToggleEvent = false;
        SleepActiveBadge.Visibility = _manager.IsSleepPrevented ? Visibility.Visible : Visibility.Collapsed;
    }

    private void UpdateNetworkTabStyles()
    {
        if (_manager == null) return;
        var isLan = _manager.SelectedNetworkTab == NetworkTab.Lan;
        LanTabButton.Background = new SolidColorBrush(isLan
            ? Color.FromArgb(0x28, 0xF5, 0x9E, 0x0B)
            : Color.FromArgb(0x12, 0xFF, 0xFF, 0xFF));
        LanTabButton.BorderBrush = new SolidColorBrush(isLan
            ? Color.FromArgb(0x80, 0xF5, 0x9E, 0x0B)
            : Color.FromArgb(0x20, 0xFF, 0xFF, 0xFF));

        TailscaleTabButton.Background = new SolidColorBrush(!isLan
            ? Color.FromArgb(0x28, 0xF5, 0x9E, 0x0B)
            : Color.FromArgb(0x12, 0xFF, 0xFF, 0xFF));
        TailscaleTabButton.BorderBrush = new SolidColorBrush(!isLan
            ? Color.FromArgb(0x80, 0xF5, 0x9E, 0x0B)
            : Color.FromArgb(0x20, 0xFF, 0xFF, 0xFF));
    }

    private void PrimaryServerButton_Click(object sender, RoutedEventArgs e)
    {
        if (_manager == null) return;
        if (_manager.Phase.IsRunning)
        {
            _manager.StopServer();
        }
        else
        {
            _manager.StartServer();
        }
    }

    private void OpenTvButton_Click(object sender, RoutedEventArgs e) =>
        _manager?.OpenTvInBrowser(kioskMode: false);

    private void OpenTvKioskButton_Click(object sender, RoutedEventArgs e) =>
        _manager?.OpenTvInBrowser(kioskMode: true);

    private void OpenRemoteButton_Click(object sender, RoutedEventArgs e) =>
        _manager?.OpenRemoteInBrowser();

    private void LanTabButton_Click(object sender, RoutedEventArgs e)
    {
        if (_manager != null) _manager.SelectedNetworkTab = NetworkTab.Lan;
    }

    private void TailscaleTabButton_Click(object sender, RoutedEventArgs e)
    {
        if (_manager != null) _manager.SelectedNetworkTab = NetworkTab.Tailscale;
    }

    private void CopyUrlButton_Click(object sender, RoutedEventArgs e) =>
        _manager?.CopyJoinUrl();

    private void PreventSleepToggle_Changed(object sender, RoutedEventArgs e)
    {
        if (_suppressToggleEvent || _manager == null) return;
        _manager.SetPreventSleep(PreventSleepToggle.IsChecked == true);
    }
}
