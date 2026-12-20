using System.ComponentModel;
using Avalonia.Controls;
using Avalonia.Interactivity;
using Avalonia.Media;
using PartyKaraokeController.Models;
using PartyKaraokeController.Services;

namespace PartyKaraokeController.Views;

public partial class OverviewView : UserControl
{
    private static readonly SolidColorBrush MutedBrush = new(Color.Parse("#6B7280"));
    private static readonly SolidColorBrush GreenBrush = new(Color.Parse("#10B981"));
    private static readonly SolidColorBrush GreenTextBrush = new(Color.Parse("#052E16"));
    private static readonly SolidColorBrush RedBrush = new(Color.Parse("#EF4444"));
    private static readonly SolidColorBrush WhiteBrush = new(Color.Parse("#FFFFFF"));
    private static readonly SolidColorBrush GoldBrush = new(Color.Parse("#F59E0B"));
    private static readonly SolidColorBrush SuccessTextBrush = new(Color.Parse("#34D399"));
    private static readonly SolidColorBrush SuccessBgBrush = new(Color.Parse("#2410B981"));
    private static readonly SolidColorBrush SubtleBgBrush = new(Color.Parse("#14FFFFFF"));
    private static readonly SolidColorBrush SecondaryTextBrush = new(Color.Parse("#9CA3AF"));

    private ServerManager? _manager;

    public OverviewView()
    {
        InitializeComponent();
    }

    public void AttachManager(ServerManager manager)
    {
        if (_manager != null)
        {
            _manager.PropertyChanged -= Manager_PropertyChanged;
        }

        _manager = manager;
        _manager.PropertyChanged += Manager_PropertyChanged;
        RefreshAll();
    }

    private void Manager_PropertyChanged(object? sender, PropertyChangedEventArgs e)
    {
        RefreshAll();
    }

    public void RefreshAll()
    {
        if (_manager == null) return;

        var phase = _manager.Phase;
        var status = _manager.Status;

        HeroStatusTitle.Text = phase.TitleText;
        HeroPortText.Text = $"พอร์ต {_manager.Config.Port}";

        if (phase.IsRunning)
        {
            HeroStatusDot.Fill = SuccessTextBrush;
            PrimaryServerButton.Background = RedBrush;
            PrimaryServerButton.IsEnabled = true;
            PrimaryServerLabel.Text = "หยุดเซิร์ฟเวอร์";
            PrimaryServerLabel.Foreground = WhiteBrush;
            PrimaryServerIcon.Data = StreamGeometry.Parse("M6 6H18V18H6V6Z");
            PrimaryServerIcon.Foreground = WhiteBrush;
            RunningSection.IsVisible = true;
            QuickGuideCard.IsVisible = false;
        }
        else if (phase.IsBusy)
        {
            HeroStatusDot.Fill = GoldBrush;
            PrimaryServerButton.Background = GoldBrush;
            PrimaryServerButton.IsEnabled = false;
            PrimaryServerLabel.Text = phase.TitleText;
            PrimaryServerLabel.Foreground = GreenTextBrush;
            PrimaryServerIcon.Data = StreamGeometry.Parse("M12 4V2A10 10 0 0 0 2 12H4A8 8 0 0 1 12 4Z");
            PrimaryServerIcon.Foreground = GreenTextBrush;
            RunningSection.IsVisible = false;
            QuickGuideCard.IsVisible = true;
        }
        else
        {
            HeroStatusDot.Fill = phase.IsFailed ? RedBrush : MutedBrush;
            PrimaryServerButton.Background = GreenBrush;
            PrimaryServerButton.IsEnabled = true;
            PrimaryServerLabel.Text = "เริ่มเซิร์ฟเวอร์";
            PrimaryServerLabel.Foreground = GreenTextBrush;
            PrimaryServerIcon.Data = StreamGeometry.Parse("M8 5V19L19 12L8 5Z");
            PrimaryServerIcon.Foreground = GreenTextBrush;
            RunningSection.IsVisible = false;
            QuickGuideCard.IsVisible = true;
        }

        if (phase.IsFailed && !string.IsNullOrWhiteSpace(phase.ErrorMessage))
        {
            ErrorBanner.IsVisible = true;
            ErrorMessageText.Text = phase.ErrorMessage;
        }
        else
        {
            ErrorBanner.IsVisible = false;
        }

        // Network tab & QR
        var isTailscale = _manager.SelectedNetworkTab == NetworkTab.Tailscale;
        TabLanButton.Classes.Clear();
        TabLanButton.Classes.Add(isTailscale ? "subtab-inactive" : "subtab-active");
        TabTailscaleButton.Classes.Clear();
        TabTailscaleButton.Classes.Add(isTailscale ? "subtab-active" : "subtab-inactive");

        var hasTailscale = !string.IsNullOrWhiteSpace(status?.TailscaleUrl);
        TabTailscaleButton.IsEnabled = hasTailscale || !phase.IsRunning;

        var displayUrl = _manager.CurrentDisplayUrl;
        DisplayUrlText.Text = displayUrl;
        QrSubtitleText.Text = isTailscale
            ? "สำหรับเพื่อนที่เชื่อมต่อ Tailscale เดียวกัน (4G/5G นอกสถานที่)"
            : "ให้เพื่อนที่ต่อ Wi-Fi วงเดียวกันสแกนเพื่อค้นหาเพลงและลงคิว";
        CopyUrlButton.Content = _manager.CopiedFeedback ? "คัดลอกแล้ว" : "คัดลอก";

        if (phase.IsRunning)
        {
            QrCodeImage.Source = QrCodeHelper.Generate(displayUrl, pixelsPerModule: 10);
        }

        // Live stats
        if (status != null)
        {
            StatTvText.Text = status.TvConnected ? "เชื่อมต่ออยู่" : "ยังไม่เชื่อมต่อ";
            StatTvText.Foreground = status.TvConnected ? SuccessTextBrush : SecondaryTextBrush;
            StatQueueText.Text = $"{status.QueueCount} เพลง";
            StatNowPlayingText.Text = string.IsNullOrWhiteSpace(status.NowPlayingTitle) ? "ว่าง" : status.NowPlayingTitle;
            StatSlotText.Text = string.IsNullOrWhiteSpace(status.ActiveSlotTitle)
                ? (status.EffectiveMode == "live" ? "ไลฟ์สด" : "คาราโอเกะ")
                : status.ActiveSlotTitle;
        }

        // Sleep status
        if (_manager.IsSleepPrevented)
        {
            SleepStatusText.Text = "ระบบกันเครื่องหลับ (systemd-inhibit): กำลังทำงานอยู่";
            SleepBadge.Background = SuccessBgBrush;
            SleepBadgeText.Text = "เปิดใช้งาน";
            SleepBadgeText.Foreground = SuccessTextBrush;
        }
        else if (!_manager.Config.PreventSleep)
        {
            SleepStatusText.Text = "ระบบกันเครื่องหลับ: ปิดไว้ในหน้าตั้งค่า";
            SleepBadge.Background = SubtleBgBrush;
            SleepBadgeText.Text = "ปิดอยู่";
            SleepBadgeText.Foreground = SecondaryTextBrush;
        }
        else
        {
            SleepStatusText.Text = "ระบบกันเครื่องหลับ (systemd-inhibit): จะเปิดอัตโนมัติเมื่อเริ่มเซิร์ฟเวอร์";
            SleepBadge.Background = SubtleBgBrush;
            SleepBadgeText.Text = "พร้อมทำงาน";
            SleepBadgeText.Foreground = SecondaryTextBrush;
        }
    }

    private void PrimaryServerButton_Click(object? sender, RoutedEventArgs e)
    {
        if (_manager == null) return;
        if (_manager.Phase.IsRunning)
        {
            _ = _manager.StopServerAsync();
        }
        else
        {
            _manager.StartServer();
        }
    }

    private void OpenTvButton_Click(object? sender, RoutedEventArgs e)
    {
        _manager?.OpenTv(kioskMode: false);
    }

    private void OpenTvKioskButton_Click(object? sender, RoutedEventArgs e)
    {
        _manager?.OpenTv(kioskMode: true);
    }

    private void OpenRemoteButton_Click(object? sender, RoutedEventArgs e)
    {
        _manager?.OpenRemote();
    }

    private void TabLanButton_Click(object? sender, RoutedEventArgs e)
    {
        if (_manager != null)
        {
            _manager.SelectedNetworkTab = NetworkTab.Lan;
        }
    }

    private void TabTailscaleButton_Click(object? sender, RoutedEventArgs e)
    {
        if (_manager != null)
        {
            _manager.SelectedNetworkTab = NetworkTab.Tailscale;
        }
    }

    private async void CopyUrlButton_Click(object? sender, RoutedEventArgs e)
    {
        if (_manager == null) return;
        var topLevel = TopLevel.GetTopLevel(this);
        if (topLevel?.Clipboard == null) return;

        await topLevel.Clipboard.SetTextAsync(_manager.CurrentDisplayUrl);
        _manager.TriggerCopyFeedback();
    }
}
