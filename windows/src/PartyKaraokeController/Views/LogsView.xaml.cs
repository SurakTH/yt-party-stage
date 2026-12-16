using System.Collections.Specialized;
using System.ComponentModel;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Media;
using PartyKaraokeController.Services;

namespace PartyKaraokeController.Views;

public partial class LogsView : UserControl
{
    private ServerManager? _manager;

    public LogsView()
    {
        InitializeComponent();
    }

    public void Bind(ServerManager manager)
    {
        _manager = manager;
        LogListBox.ItemsSource = _manager.Logs;
        _manager.Logs.CollectionChanged += OnLogsCollectionChanged;
        _manager.PropertyChanged += OnManagerPropertyChanged;
        RefreshInfoCards();
    }

    private void OnManagerPropertyChanged(object? sender, PropertyChangedEventArgs e)
    {
        Dispatcher.BeginInvoke(RefreshInfoCards);
    }

    private void OnLogsCollectionChanged(object? sender, NotifyCollectionChangedEventArgs e)
    {
        if (e.Action == NotifyCollectionChangedAction.Add && LogListBox.Items.Count > 0)
        {
            Dispatcher.BeginInvoke(() =>
            {
                var last = LogListBox.Items[^1];
                LogListBox.ScrollIntoView(last);
            });
        }
    }

    private void RefreshInfoCards()
    {
        if (_manager == null) return;

        InfoRuntimeText.Text = _manager.NodeRuntimeLabel;
        InfoEngineText.Text = $"v{_manager.ActiveEngineVersion} ({(_manager.IsUsingCustomEngine ? "Custom" : "Bundled")})";

        if (_manager.Phase.IsRunning)
        {
            var mode = _manager.Status?.EffectiveMode ?? "karaoke";
            InfoPortModeText.Text = $":{_manager.Config.Port} • {mode}";
            var tvOk = _manager.Status?.TvConnected ?? false;
            InfoTvText.Text = tvOk ? "เชื่อมต่อแล้ว" : "รอเชื่อมต่อ";
            InfoTvText.Foreground = (Brush)FindResource(tvOk ? "SuccessBrush" : "WarningBrush");
        }
        else
        {
            InfoPortModeText.Text = $"{_manager.Phase.TitleText} (:{_manager.Config.Port})";
            InfoTvText.Text = "หยุดอยู่";
            InfoTvText.Foreground = (Brush)FindResource("TextSecondaryBrush");
        }
    }

    private void CopyLogsButton_Click(object sender, RoutedEventArgs e)
    {
        if (_manager == null) return;
        _manager.CopyLogs();
        CopyLogsButton.Content = "คัดลอกแล้ว!";
        _ = Task.Run(async () =>
        {
            await Task.Delay(1800);
            _ = Dispatcher.BeginInvoke(() => CopyLogsButton.Content = "คัดลอก Log");
        });
    }

    private void ClearLogsButton_Click(object sender, RoutedEventArgs e) =>
        _manager?.ClearLogs();

    private void CopyLogLineMenuItem_Click(object sender, RoutedEventArgs e)
    {
        if (sender is MenuItem item && item.Tag is string line && !string.IsNullOrEmpty(line))
        {
            try
            {
                Clipboard.SetText(line);
            }
            catch
            {
                // Best effort
            }
        }
    }
}
