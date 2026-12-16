using System.Windows;
using System.Windows.Interop;
using System.Windows.Media;
using PartyKaraokeController.Services;

namespace PartyKaraokeController.Views;

public partial class FluentConfirmDialog : Window
{
    private FluentConfirmDialog(
        string title,
        string message,
        string confirmText,
        string cancelText,
        bool isDanger
    )
    {
        InitializeComponent();
        Title = title;
        TitleText.Text = title;
        MessageText.Text = message;
        ConfirmButton.Content = confirmText;
        CancelButton.Content = cancelText;

        if (!isDanger)
        {
            ConfirmButton.Style = (Style)FindResource("PrimaryGoldButtonStyle");
            IconGlyph.Foreground = (Brush)FindResource("AccentGoldTextBrush");
        }
    }

    protected override void OnSourceInitialized(EventArgs e)
    {
        base.OnSourceInitialized(e);
        NativeInterop.EnableDarkTitleBarAndBackdrop(new WindowInteropHelper(this).Handle);
    }

    public static bool Show(
        Window? owner,
        string title,
        string message,
        string confirmText,
        string cancelText = "ยกเลิก",
        bool isDanger = true
    )
    {
        var dialog = new FluentConfirmDialog(title, message, confirmText, cancelText, isDanger);
        if (owner != null && owner.IsVisible)
        {
            dialog.Owner = owner;
            dialog.WindowStartupLocation = WindowStartupLocation.CenterOwner;
        }
        else
        {
            dialog.WindowStartupLocation = WindowStartupLocation.CenterScreen;
        }

        return dialog.ShowDialog() == true;
    }

    private void ConfirmButton_Click(object sender, RoutedEventArgs e)
    {
        DialogResult = true;
        Close();
    }

    private void CancelButton_Click(object sender, RoutedEventArgs e)
    {
        DialogResult = false;
        Close();
    }
}
