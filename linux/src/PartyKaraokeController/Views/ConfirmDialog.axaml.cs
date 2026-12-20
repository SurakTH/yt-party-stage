using Avalonia.Controls;
using Avalonia.Interactivity;

namespace PartyKaraokeController.Views;

public partial class ConfirmDialog : Window
{
    public ConfirmDialog()
    {
        InitializeComponent();
    }

    public static async Task<bool> ShowAsync(
        Window owner,
        string title,
        string message,
        string confirmLabel = "ยืนยัน",
        string cancelLabel = "ยกเลิก"
    )
    {
        var dialog = new ConfirmDialog();
        dialog.Title = title;
        dialog.TitleText.Text = title;
        dialog.MessageText.Text = message;
        dialog.ConfirmButton.Content = confirmLabel;
        dialog.CancelButton.Content = cancelLabel;

        var result = await dialog.ShowDialog<bool?>(owner);
        return result == true;
    }

    private void ConfirmButton_Click(object? sender, RoutedEventArgs e)
    {
        Close(true);
    }

    private void CancelButton_Click(object? sender, RoutedEventArgs e)
    {
        Close(false);
    }
}
