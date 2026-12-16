using System.Windows;
using System.Windows.Controls;
using System.Windows.Media;
using PartyKaraokeController.Models;
using PartyKaraokeController.Services;
using Forms = System.Windows.Forms;

namespace PartyKaraokeController.Views;

public partial class SettingsView : UserControl
{
    private ServerManager? _manager;
    private ControllerConfig _draft = new();
    private bool _isAdvancedTab;
    private bool _revealApiKey;
    private bool _syncingApiKey;
    private bool _isResetting;
    private bool _isCheckingUpdates;
    private string? _latestReleaseUrl;

    public SettingsView()
    {
        InitializeComponent();
    }

    public void Bind(ServerManager manager)
    {
        _manager = manager;
        LoadDraftFromManager();
        UpdateSubTabStyles();
    }

    public void RefreshOnTabActivated()
    {
        if (_manager == null) return;
        SettingsControllerVersionText.Text = $"v{_manager.BundleAppVersion}";
        SettingsEngineVersionText.Text = $"v{_manager.ActiveEngineVersion}";
        PopulateMonitorCombo(_draft.TvMonitorDevice);
        _ = RefreshFirewallStatusAsync();
    }

    private void LoadDraftFromManager()
    {
        if (_manager == null) return;
        _draft = _manager.Config.Clone();

        PortTextBox.Text = _draft.Port.ToString();
        AutoOpenTvCheck.IsChecked = _draft.AutoOpenTv;
        AutoStartCheck.IsChecked = _draft.AutoStartOnLaunch;
        PreventSleepCheck.IsChecked = _draft.PreventSleep;
        MinimizeToTrayCheck.IsChecked = _draft.MinimizeToTrayOnClose;
        PopulateMonitorCombo(_draft.TvMonitorDevice);

        _syncingApiKey = true;
        ApiKeyPasswordBox.Password = _draft.YoutubeApiKey;
        ApiKeyPlainBox.Text = _draft.YoutubeApiKey;
        _syncingApiKey = false;
        UpdateApiModeBadge(_draft.YoutubeApiKey);

        DataDirPathText.Text = _manager.DataDir;

        EngineBundledRadio.IsChecked = _draft.EngineSourceMode == EngineSourceMode.Bundled;
        EngineCustomRadio.IsChecked = _draft.EngineSourceMode == EngineSourceMode.Custom;
        CustomEnginePanel.Visibility = _draft.EngineSourceMode == EngineSourceMode.Custom
            ? Visibility.Visible
            : Visibility.Collapsed;
        CustomEnginePathText.Text = string.IsNullOrWhiteSpace(_draft.CustomEnginePath)
            ? "ยังไม่ได้เลือกโฟลเดอร์โปรเจกต์"
            : _draft.CustomEnginePath;
        CustomEnvVarsBox.Text = _draft.CustomEnvVars;

        SettingsControllerVersionText.Text = $"v{_manager.BundleAppVersion}";
        SettingsEngineVersionText.Text = $"v{_manager.ActiveEngineVersion}";
        ValidationErrorText.Text = string.Empty;
        _ = RefreshFirewallStatusAsync();
    }

    private void UpdateSubTabStyles()
    {
        GeneralTabPanel.Visibility = _isAdvancedTab ? Visibility.Collapsed : Visibility.Visible;
        AdvancedTabPanel.Visibility = _isAdvancedTab ? Visibility.Visible : Visibility.Collapsed;

        SubTabGeneralBtn.Background = new SolidColorBrush(!_isAdvancedTab
            ? Color.FromArgb(0x28, 0xF5, 0x9E, 0x0B)
            : Colors.Transparent);
        SubTabGeneralBtn.BorderBrush = new SolidColorBrush(!_isAdvancedTab
            ? Color.FromArgb(0x80, 0xF5, 0x9E, 0x0B)
            : Colors.Transparent);

        SubTabAdvancedBtn.Background = new SolidColorBrush(_isAdvancedTab
            ? Color.FromArgb(0x28, 0xF5, 0x9E, 0x0B)
            : Colors.Transparent);
        SubTabAdvancedBtn.BorderBrush = new SolidColorBrush(_isAdvancedTab
            ? Color.FromArgb(0x80, 0xF5, 0x9E, 0x0B)
            : Colors.Transparent);
    }

    private void SubTabGeneral_Click(object sender, RoutedEventArgs e)
    {
        _isAdvancedTab = false;
        UpdateSubTabStyles();
    }

    private void SubTabAdvanced_Click(object sender, RoutedEventArgs e)
    {
        _isAdvancedTab = true;
        UpdateSubTabStyles();
    }

    private void ApiKeyPasswordBox_PasswordChanged(object sender, RoutedEventArgs e)
    {
        if (_syncingApiKey) return;
        _syncingApiKey = true;
        ApiKeyPlainBox.Text = ApiKeyPasswordBox.Password;
        _syncingApiKey = false;
        UpdateApiModeBadge(ApiKeyPasswordBox.Password);
    }

    private void ApiKeyPlainBox_TextChanged(object sender, TextChangedEventArgs e)
    {
        if (_syncingApiKey) return;
        _syncingApiKey = true;
        ApiKeyPasswordBox.Password = ApiKeyPlainBox.Text;
        _syncingApiKey = false;
        UpdateApiModeBadge(ApiKeyPlainBox.Text);
    }

    private void ToggleApiKeyVisibility_Click(object sender, RoutedEventArgs e)
    {
        _revealApiKey = !_revealApiKey;
        ApiKeyPlainBox.Visibility = _revealApiKey ? Visibility.Visible : Visibility.Collapsed;
        ApiKeyPasswordBox.Visibility = _revealApiKey ? Visibility.Collapsed : Visibility.Visible;
        ToggleApiKeyVisibilityBtn.Content = _revealApiKey ? "ซ่อน" : "แสดง";
    }

    private void UpdateApiModeBadge(string key)
    {
        var hasKey = (key ?? string.Empty).Trim().Length > 5;
        if (hasKey)
        {
            ApiModeBadgeText.Text = "โหมด Official API 100%";
            ApiModeBadgeText.Foreground = (Brush)FindResource("SuccessBrush");
            ApiModeBadge.Background = (Brush)FindResource("SuccessBgBrush");
            ApiModeBadge.BorderBrush = (Brush)FindResource("SuccessBorderBrush");
        }
        else
        {
            ApiModeBadgeText.Text = "โหมด Scrape Guard";
            ApiModeBadgeText.Foreground = (Brush)FindResource("AccentGoldTextBrush");
            ApiModeBadge.Background = (Brush)FindResource("AccentGoldSoftBrush");
            ApiModeBadge.BorderBrush = (Brush)FindResource("AccentGoldBorderBrush");
        }
    }

    private int GetDraftOrConfiguredPort()
    {
        if (int.TryParse(PortTextBox.Text.Trim(), out var parsed) && parsed is >= 1024 and <= 65535)
        {
            return parsed;
        }
        return _manager?.Config.Port ?? 3456;
    }

    private async Task RefreshFirewallStatusAsync()
    {
        var port = GetDraftOrConfiguredPort();
        FirewallStatusText.Text = $"กำลังตรวจสอบกฎสำหรับพอร์ต {port}...";
        var status = await FirewallHelper.CheckRuleStatusAsync(port);
        FirewallStatusText.Text = status switch
        {
            FirewallRuleStatus.Allowed => $"อนุญาตพอร์ต {port} (TCP Private/LAN) แล้ว",
            FirewallRuleStatus.NotConfigured => $"ยังไม่ได้สร้างกฎ Firewall สำหรับพอร์ต {port} (หากเพื่อนสแกนเข้าไม่ได้ให้กดปุ่มด้านขวา)",
            _ => $"ไม่สามารถอ่านสถานะ Firewall สำหรับพอร์ต {port} ได้"
        };
    }

    private async void RefreshFirewallStatus_Click(object sender, RoutedEventArgs e) =>
        await RefreshFirewallStatusAsync();

    private async void AddFirewallRule_Click(object sender, RoutedEventArgs e)
    {
        var port = GetDraftOrConfiguredPort();
        var (success, message) = await FirewallHelper.AddInboundRuleElevatedAsync(port);
        ShowFeedback(message, isError: !success);
        await RefreshFirewallStatusAsync();
    }

    private void OpenDataFolder_Click(object sender, RoutedEventArgs e) =>
        _manager?.OpenDataFolderInExplorer();

    private void EngineSourceRadio_Changed(object sender, RoutedEventArgs e)
    {
        if (EngineBundledRadio == null || CustomEnginePanel == null) return;
        var isCustom = EngineCustomRadio.IsChecked == true;
        _draft.EngineSourceMode = isCustom ? EngineSourceMode.Custom : EngineSourceMode.Bundled;
        CustomEnginePanel.Visibility = isCustom ? Visibility.Visible : Visibility.Collapsed;
    }

    private void PickCustomEngineFolder_Click(object sender, RoutedEventArgs e)
    {
        using var dialog = new Forms.FolderBrowserDialog
        {
            Description = "เลือกโฟลเดอร์ yt-party-stage ที่มี server/index.js",
            UseDescriptionForTitle = true,
            ShowNewFolderButton = false
        };

        if (dialog.ShowDialog() == Forms.DialogResult.OK && !string.IsNullOrWhiteSpace(dialog.SelectedPath))
        {
            _draft.CustomEnginePath = dialog.SelectedPath;
            CustomEnginePathText.Text = dialog.SelectedPath;
        }
    }

    private void ResetToBundledEngine_Click(object sender, RoutedEventArgs e)
    {
        _draft.EngineSourceMode = EngineSourceMode.Bundled;
        _draft.CustomEnginePath = string.Empty;
        EngineBundledRadio.IsChecked = true;
        CustomEnginePanel.Visibility = Visibility.Collapsed;
        CustomEnginePathText.Text = "ยังไม่ได้เลือกโฟลเดอร์โปรเจกต์";
    }

    private void CopyLogsFromSettings_Click(object sender, RoutedEventArgs e)
    {
        _manager?.CopyLogs();
        ShowFeedback("คัดลอก Log เซิร์ฟเวอร์เรียบร้อยแล้ว", isError: false);
    }

    private async void ResetPartyData_Click(object sender, RoutedEventArgs e)
    {
        if (_manager == null || _isResetting) return;

        var confirm = FluentConfirmDialog.Show(
            Window.GetWindow(this),
            title: "ยืนยันล้างข้อมูลปาร์ตี้?",
            message: "ระบบจะหยุดเซิร์ฟเวอร์ (ถ้ากำลังทำงาน) และล้างคิวเพลง ประวัติ ตารางกิจกรรม รูปพื้นหลัง รวมถึงรีเซ็ต Host PIN กลับเป็น 1234\n\nการตั้งค่าแอป Windows และ YouTube API Key จะยังคงอยู่ และไฟล์เดิมจะถูกย้ายไปไว้ใน Recycle Bin",
            confirmText: "ล้างข้อมูลปาร์ตี้",
            cancelText: "ยกเลิก",
            isDanger: true
        );
        if (!confirm) return;

        SetResetBusy(true);
        try
        {
            await _manager.ResetPartyDataAsync();
            ShowFeedback("ล้างข้อมูลปาร์ตี้เรียบร้อยแล้ว (ไฟล์เดิมอยู่ใน Recycle Bin)", isError: false);
        }
        catch (Exception ex)
        {
            ValidationErrorText.Text = $"ล้างข้อมูลไม่สำเร็จ: {ex.Message}";
        }
        finally
        {
            SetResetBusy(false);
        }
    }

    private async void FactoryReset_Click(object sender, RoutedEventArgs e)
    {
        if (_manager == null || _isResetting) return;

        var confirm = FluentConfirmDialog.Show(
            Window.GetWindow(this),
            title: "ยืนยันรีเซ็ตทั้งหมดเป็นค่าเริ่มต้น?",
            message: "ระบบจะหยุดเซิร์ฟเวอร์ ล้างข้อมูลปาร์ตี้ทั้งหมด และรีเซ็ตการตั้งค่าแอป Windows (พอร์ต 3456, ล้าง YouTube API Key, กลับไปใช้ Engine ในตัวแอป และล้าง Custom Env Vars)\n\nไฟล์เดิมจะถูกย้ายไปไว้ใน Recycle Bin",
            confirmText: "รีเซ็ตทั้งหมด",
            cancelText: "ยกเลิก",
            isDanger: true
        );
        if (!confirm) return;

        SetResetBusy(true);
        try
        {
            await _manager.FactoryResetAllAsync();
            LoadDraftFromManager();
            ShowFeedback("รีเซ็ตข้อมูลและตั้งค่าทั้งหมดเรียบร้อยแล้ว (ไฟล์เดิมอยู่ใน Recycle Bin)", isError: false);
        }
        catch (Exception ex)
        {
            ValidationErrorText.Text = $"รีเซ็ตทั้งหมดไม่สำเร็จ: {ex.Message}";
        }
        finally
        {
            SetResetBusy(false);
        }
    }

    private void SetResetBusy(bool busy)
    {
        _isResetting = busy;
        ResetPartyDataBtn.IsEnabled = !busy;
        FactoryResetBtn.IsEnabled = !busy;
    }

    private void ResetDraftButton_Click(object sender, RoutedEventArgs e)
    {
        LoadDraftFromManager();
        ShowFeedback("คืนค่าการตั้งค่าเดิมแล้ว", isError: false);
    }

    private void SaveSettingsButton_Click(object sender, RoutedEventArgs e)
    {
        if (_manager == null) return;

        if (!int.TryParse(PortTextBox.Text.Trim(), out var port) || port < 1024 || port > 65535)
        {
            ValidationErrorText.Text = "กรุณากรอกพอร์ตระหว่าง 1024–65535";
            return;
        }

        if (_draft.EngineSourceMode == EngineSourceMode.Custom &&
            string.IsNullOrWhiteSpace(_draft.CustomEnginePath))
        {
            ValidationErrorText.Text = "กรุณาเลือกโฟลเดอร์สำหรับโหมด Custom Engine";
            return;
        }

        ValidationErrorText.Text = string.Empty;
        _draft.Port = port;
        _draft.AutoOpenTv = AutoOpenTvCheck.IsChecked == true;
        _draft.AutoStartOnLaunch = AutoStartCheck.IsChecked == true;
        _draft.PreventSleep = PreventSleepCheck.IsChecked == true;
        _draft.MinimizeToTrayOnClose = MinimizeToTrayCheck.IsChecked == true;
        if (MonitorComboBox.SelectedValue is string monitorKey && !string.IsNullOrWhiteSpace(monitorKey))
        {
            _draft.TvMonitorDevice = monitorKey;
        }
        _draft.YoutubeApiKey = _revealApiKey ? ApiKeyPlainBox.Text : ApiKeyPasswordBox.Password;
        _draft.CustomEnvVars = CustomEnvVarsBox.Text ?? string.Empty;

        _manager.UpdateConfig(_draft, restartIfNeeded: true);
        ShowFeedback("บันทึกการตั้งค่าเรียบร้อยแล้ว", isError: false);
        _ = RefreshFirewallStatusAsync();
    }

    private void PopulateMonitorCombo(string? selectedKey)
    {
        var options = MonitorHelper.GetMonitorOptions();
        MonitorComboBox.ItemsSource = options;
        var targetKey = string.IsNullOrWhiteSpace(selectedKey) ? MonitorHelper.AutoMonitorKey : selectedKey;
        var hasMatch = options.Any(o => string.Equals(o.Key, targetKey, StringComparison.OrdinalIgnoreCase));
        MonitorComboBox.SelectedValue = hasMatch ? targetKey : MonitorHelper.AutoMonitorKey;
    }

    private void RefreshMonitors_Click(object sender, RoutedEventArgs e)
    {
        var current = MonitorComboBox.SelectedValue as string ?? _draft.TvMonitorDevice;
        PopulateMonitorCombo(current);
        ShowFeedback($"ตรวจพบหน้าจอทั้งหมด {MonitorHelper.GetMonitorCount()} จอ", isError: false);
    }

    private async void CheckUpdates_Click(object sender, RoutedEventArgs e)
    {
        if (_manager == null || _isCheckingUpdates) return;
        _isCheckingUpdates = true;
        CheckUpdatesBtn.IsEnabled = false;
        CheckUpdatesBtn.Content = "กำลังตรวจสอบ...";
        OpenReleasePageBtn.Visibility = Visibility.Collapsed;
        UpdateCheckStatusText.Text = "กำลังเชื่อมต่อ GitHub Releases...";
        UpdateCheckStatusText.Foreground = (Brush)FindResource("TextSecondaryBrush");
        UpdateCheckStatusText.Visibility = Visibility.Visible;

        try
        {
            var result = await UpdateChecker.CheckLatestReleaseAsync(_manager.BundleAppVersion);
            UpdateCheckStatusText.Text = result.Message;
            if (result.Success && result.HasUpdate)
            {
                UpdateCheckStatusText.Foreground = (Brush)FindResource("AccentGoldTextBrush");
                _latestReleaseUrl = result.ReleaseUrl;
                OpenReleasePageBtn.Visibility = Visibility.Visible;
            }
            else if (result.Success)
            {
                UpdateCheckStatusText.Foreground = (Brush)FindResource("SuccessBrush");
            }
            else
            {
                UpdateCheckStatusText.Foreground = (Brush)FindResource("WarningBrush");
            }
        }
        finally
        {
            _isCheckingUpdates = false;
            CheckUpdatesBtn.IsEnabled = true;
            CheckUpdatesBtn.Content = "ตรวจสอบเวอร์ชันใหม่";
        }
    }

    private void OpenReleasePage_Click(object sender, RoutedEventArgs e)
    {
        if (!string.IsNullOrWhiteSpace(_latestReleaseUrl))
        {
            BrowserLauncher.OpenUrl(_latestReleaseUrl);
        }
    }

    private void ShowFeedback(string message, bool isError)
    {
        if (isError)
        {
            ValidationErrorText.Text = message;
            SettingsFeedbackBanner.Visibility = Visibility.Collapsed;
            return;
        }

        ValidationErrorText.Text = string.Empty;
        SettingsFeedbackText.Text = message;
        SettingsFeedbackBanner.Visibility = Visibility.Visible;
    }
}
