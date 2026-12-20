using Avalonia.Controls;
using Avalonia.Interactivity;
using Avalonia.Media;
using Avalonia.Platform.Storage;
using PartyKaraokeController.Models;
using PartyKaraokeController.Services;

namespace PartyKaraokeController.Views;

public partial class SettingsView : UserControl
{
    private static readonly SolidColorBrush SuccessTextBrush = new(Color.Parse("#34D399"));
    private static readonly SolidColorBrush SuccessBgBrush = new(Color.Parse("#2410B981"));
    private static readonly SolidColorBrush SuccessBorderBrush = new(Color.Parse("#5910B981"));
    private static readonly SolidColorBrush GoldTextBrush = new(Color.Parse("#FBBF24"));
    private static readonly SolidColorBrush GoldBgBrush = new(Color.Parse("#24F59E0B"));
    private static readonly SolidColorBrush GoldBorderBrush = new(Color.Parse("#59F59E0B"));

    private ServerManager? _manager;
    private string? _latestReleaseUrl;
    private bool _apiKeyVisible;

    public SettingsView()
    {
        InitializeComponent();
        ApiKeyTextBox.TextChanged += (_, _) => UpdateApiModeBadge();
    }

    public void AttachManager(ServerManager manager)
    {
        _manager = manager;
        LoadFromManager();
    }

    public void LoadFromManager()
    {
        if (_manager == null) return;
        var cfg = _manager.Config;

        PortTextBox.Text = cfg.Port.ToString();
        AutoOpenTvToggle.IsChecked = cfg.AutoOpenTv;
        AutoStartToggle.IsChecked = cfg.AutoStartOnLaunch;
        PreventSleepToggle.IsChecked = cfg.PreventSleep;
        MinimizeToTrayToggle.IsChecked = cfg.MinimizeToTrayOnClose;
        ApiKeyTextBox.Text = cfg.YoutubeApiKey;
        DataDirPathText.Text = _manager.DataDir;

        EngineBundledRadio.IsChecked = cfg.EngineSourceMode == EngineSourceMode.Bundled;
        EngineCustomRadio.IsChecked = cfg.EngineSourceMode == EngineSourceMode.Custom;
        CustomEnginePathTextBox.Text = cfg.CustomEnginePath;
        CustomEnginePathRow.IsVisible = cfg.EngineSourceMode == EngineSourceMode.Custom;
        CustomEnvVarsTextBox.Text = cfg.CustomEnvVars;

        InfoAppVersionText.Text = $"v{_manager.BundleAppVersion}";
        InfoEngineVersionText.Text = $"v{_manager.ActiveEngineVersion}";
        InfoNodeRuntimeText.Text = _manager.NodeRuntimeLabel;

        ValidationErrorText.Text = string.Empty;
        UpdateApiModeBadge();
    }

    public void SelectSubTab(bool advanced)
    {
        GeneralTabPanel.IsVisible = !advanced;
        AdvancedTabPanel.IsVisible = advanced;

        SubTabGeneralBtn.Classes.Clear();
        SubTabGeneralBtn.Classes.Add(advanced ? "subtab-inactive" : "subtab-active");
        SubTabAdvancedBtn.Classes.Clear();
        SubTabAdvancedBtn.Classes.Add(advanced ? "subtab-active" : "subtab-inactive");
    }

    private void UpdateApiModeBadge()
    {
        var hasKey = !string.IsNullOrWhiteSpace(ApiKeyTextBox.Text);
        if (hasKey)
        {
            ApiModeBadge.Background = SuccessBgBrush;
            ApiModeBadge.BorderBrush = SuccessBorderBrush;
            ApiModeBadgeText.Text = "โหมด Official API";
            ApiModeBadgeText.Foreground = SuccessTextBrush;
        }
        else
        {
            ApiModeBadge.Background = GoldBgBrush;
            ApiModeBadge.BorderBrush = GoldBorderBrush;
            ApiModeBadgeText.Text = "โหมด Scrape Guard";
            ApiModeBadgeText.Foreground = GoldTextBrush;
        }
    }

    private void SubTabGeneral_Click(object? sender, RoutedEventArgs e) => SelectSubTab(advanced: false);
    private void SubTabAdvanced_Click(object? sender, RoutedEventArgs e) => SelectSubTab(advanced: true);

    private void EngineModeRadio_Changed(object? sender, RoutedEventArgs e)
    {
        if (CustomEnginePathRow != null && EngineCustomRadio != null)
        {
            CustomEnginePathRow.IsVisible = EngineCustomRadio.IsChecked == true;
        }
    }

    private void ToggleApiKeyVisibility_Click(object? sender, RoutedEventArgs e)
    {
        _apiKeyVisible = !_apiKeyVisible;
        ApiKeyTextBox.PasswordChar = _apiKeyVisible ? '\0' : '•';
        ToggleApiKeyVisibilityBtn.Content = _apiKeyVisible ? "ซ่อน" : "แสดง";
    }

    private void ResetDraftButton_Click(object? sender, RoutedEventArgs e)
    {
        LoadFromManager();
        ShowFeedback("คืนค่าการตั้งค่าเดิมเรียบร้อยแล้ว");
    }

    private void SaveSettingsButton_Click(object? sender, RoutedEventArgs e)
    {
        if (_manager == null) return;
        ValidationErrorText.Text = string.Empty;

        if (!int.TryParse(PortTextBox.Text?.Trim(), out var port) || port < 1024 || port > 65535)
        {
            ValidationErrorText.Text = "กรุณากรอกพอร์ตระหว่าง 1024 ถึง 65535";
            return;
        }

        var updated = new ControllerConfig
        {
            Port = port,
            AutoOpenTv = AutoOpenTvToggle.IsChecked == true,
            AutoStartOnLaunch = AutoStartToggle.IsChecked == true,
            PreventSleep = PreventSleepToggle.IsChecked == true,
            MinimizeToTrayOnClose = MinimizeToTrayToggle.IsChecked == true,
            YoutubeApiKey = (ApiKeyTextBox.Text ?? string.Empty).Trim(),
            EngineSourceMode = EngineCustomRadio.IsChecked == true ? EngineSourceMode.Custom : EngineSourceMode.Bundled,
            CustomEnginePath = (CustomEnginePathTextBox.Text ?? string.Empty).Trim(),
            CustomEnvVars = CustomEnvVarsTextBox.Text ?? string.Empty
        };

        if (updated.EngineSourceMode == EngineSourceMode.Custom &&
            (string.IsNullOrWhiteSpace(updated.CustomEnginePath) || !Directory.Exists(updated.CustomEnginePath)))
        {
            ValidationErrorText.Text = "กรุณาระบุโฟลเดอร์ Custom Engine ที่มีอยู่จริง";
            SelectSubTab(advanced: true);
            return;
        }

        _manager.SaveConfig(updated);
        InfoEngineVersionText.Text = $"v{_manager.ActiveEngineVersion}";
        InfoNodeRuntimeText.Text = _manager.NodeRuntimeLabel;
        ShowFeedback("บันทึกการตั้งค่าเรียบร้อยแล้ว (หากเปลี่ยนพอร์ตหรือ API Key ให้หยุดและเริ่มเซิร์ฟเวอร์ใหม่)");
    }

    private void OpenDataFolder_Click(object? sender, RoutedEventArgs e)
    {
        _manager?.OpenDataFolder();
    }

    private async void ResetData_Click(object? sender, RoutedEventArgs e)
    {
        if (_manager == null) return;
        var owner = TopLevel.GetTopLevel(this) as Window;
        if (owner == null) return;

        var confirmed = await ConfirmDialog.ShowAsync(
            owner,
            "ล้างข้อมูลคิวและตารางกิจกรรม?",
            "การดำเนินการนี้จะลบ state.json และไฟล์รูปพื้นหลังที่อัปโหลดใน ~/.local/share/party-karaoke/data/ ทั้งหมด ไม่สามารถกู้คืนได้",
            confirmLabel: "ล้างข้อมูล",
            cancelLabel: "ยกเลิก"
        );
        if (confirmed)
        {
            _manager.ResetUserData();
            ShowFeedback("ล้างข้อมูลผู้ใช้เรียบร้อยแล้ว");
        }
    }

    private async void BrowseEngineFolder_Click(object? sender, RoutedEventArgs e)
    {
        var topLevel = TopLevel.GetTopLevel(this);
        if (topLevel?.StorageProvider == null) return;

        var folders = await topLevel.StorageProvider.OpenFolderPickerAsync(new FolderPickerOpenOptions
        {
            Title = "เลือกโฟลเดอร์ yt-party-stage (Custom Engine)",
            AllowMultiple = false
        });
        var selected = folders.FirstOrDefault();
        if (selected != null)
        {
            CustomEnginePathTextBox.Text = selected.Path.LocalPath;
        }
    }

    private async void CheckUpdateButton_Click(object? sender, RoutedEventArgs e)
    {
        if (_manager == null) return;
        CheckUpdateButton.IsEnabled = false;
        CheckUpdateButton.Content = "กำลังตรวจสอบ...";
        UpdateStatusText.IsVisible = true;
        UpdateStatusText.Text = "กำลังเชื่อมต่อ GitHub Releases...";
        OpenReleasePageButton.IsVisible = false;

        var result = await UpdateChecker.CheckLatestReleaseAsync(_manager.BundleAppVersion);
        UpdateStatusText.Text = result.Message;
        UpdateStatusText.Foreground = result.HasUpdate ? GoldTextBrush : SuccessTextBrush;
        if (!result.Success)
        {
            UpdateStatusText.Foreground = new SolidColorBrush(Color.Parse("#FCA5A5"));
        }

        _latestReleaseUrl = result.ReleaseUrl;
        OpenReleasePageButton.IsVisible = result.HasUpdate && !string.IsNullOrWhiteSpace(_latestReleaseUrl);

        CheckUpdateButton.Content = "ตรวจสอบเวอร์ชันใหม่";
        CheckUpdateButton.IsEnabled = true;
    }

    private void OpenReleasePageButton_Click(object? sender, RoutedEventArgs e)
    {
        if (!string.IsNullOrWhiteSpace(_latestReleaseUrl))
        {
            BrowserLauncher.OpenUrl(_latestReleaseUrl, msg => _manager?.AppendLog(msg));
        }
    }

    private void ShowFeedback(string message)
    {
        FeedbackText.Text = message;
        FeedbackBanner.IsVisible = true;
    }
}
