using System.Collections.Specialized;
using Avalonia.Controls;
using Avalonia.Interactivity;
using PartyKaraokeController.Services;

namespace PartyKaraokeController.Views;

public partial class LogsView : UserControl
{
    private ServerManager? _manager;

    public LogsView()
    {
        InitializeComponent();
    }

    public void AttachManager(ServerManager manager)
    {
        if (_manager != null)
        {
            _manager.Logs.CollectionChanged -= Logs_CollectionChanged;
        }

        _manager = manager;
        _manager.Logs.CollectionChanged += Logs_CollectionChanged;
        RefreshLogs();
    }

    private void Logs_CollectionChanged(object? sender, NotifyCollectionChangedEventArgs e)
    {
        RefreshLogs();
    }

    public void RefreshLogs()
    {
        if (_manager == null) return;
        var count = _manager.Logs.Count;
        LogCountText.Text = $"{count} บรรทัด (เก็บสูงสุด 300 บรรทัดล่าสุด)";
        if (count == 0)
        {
            LogTextBox.Text = "ยังไม่มีข้อความบันทึกจากเซิร์ฟเวอร์ — กด \"เริ่มเซิร์ฟเวอร์\" ในหน้าภาพรวมเพื่อเริ่มต้น";
            return;
        }

        LogTextBox.Text = _manager.GetLogsText();
        LogScrollViewer.ScrollToEnd();
    }

    private async void CopyLogsButton_Click(object? sender, RoutedEventArgs e)
    {
        if (_manager == null) return;
        var topLevel = TopLevel.GetTopLevel(this);
        if (topLevel?.Clipboard == null) return;

        await topLevel.Clipboard.SetTextAsync(_manager.GetLogsText());
        CopyLogsLabel.Text = "คัดลอกแล้ว";
        await Task.Delay(1500);
        CopyLogsLabel.Text = "คัดลอกทั้งหมด";
    }

    private void ClearLogsButton_Click(object? sender, RoutedEventArgs e)
    {
        _manager?.ClearLogs();
    }
}
