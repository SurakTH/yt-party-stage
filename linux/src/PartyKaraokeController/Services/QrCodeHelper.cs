using Avalonia.Media.Imaging;
using QRCoder;

namespace PartyKaraokeController.Services;

public static class QrCodeHelper
{
    private static readonly object CacheLock = new();
    private static string? _cachedKey;
    private static Bitmap? _cachedBitmap;

    public static Bitmap? Generate(string content, int pixelsPerModule = 10)
    {
        if (string.IsNullOrWhiteSpace(content))
        {
            return null;
        }

        lock (CacheLock)
        {
            if (_cachedKey == content && _cachedBitmap != null)
            {
                return _cachedBitmap;
            }

            using var generator = new QRCodeGenerator();
            using var data = generator.CreateQrCode(content, QRCodeGenerator.ECCLevel.M);
            var pngQr = new PngByteQRCode(data);
            var bytes = pngQr.GetGraphic(pixelsPerModule);

            using var ms = new MemoryStream(bytes);
            var bitmap = new Bitmap(ms);

            _cachedKey = content;
            _cachedBitmap = bitmap;
            return bitmap;
        }
    }
}
