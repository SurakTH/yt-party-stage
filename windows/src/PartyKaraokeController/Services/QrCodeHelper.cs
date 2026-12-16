using System.IO;
using System.Windows.Media.Imaging;
using QRCoder;

namespace PartyKaraokeController.Services;

public static class QrCodeHelper
{
    private static string? _cachedText;
    private static BitmapSource? _cachedImage;

    public static BitmapSource? Generate(string? text)
    {
        if (string.IsNullOrWhiteSpace(text))
        {
            return null;
        }

        if (string.Equals(_cachedText, text, StringComparison.Ordinal) && _cachedImage != null)
        {
            return _cachedImage;
        }

        using var generator = new QRCodeGenerator();
        using var data = generator.CreateQrCode(text, QRCodeGenerator.ECCLevel.M);
        var pngQr = new PngByteQRCode(data);
        var pngBytes = pngQr.GetGraphic(10);

        using var ms = new MemoryStream(pngBytes);
        var bmp = new BitmapImage();
        bmp.BeginInit();
        bmp.CacheOption = BitmapCacheOption.OnLoad;
        bmp.StreamSource = ms;
        bmp.EndInit();
        bmp.Freeze();

        _cachedText = text;
        _cachedImage = bmp;
        return bmp;
    }
}
