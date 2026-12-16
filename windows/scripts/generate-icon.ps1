param(
    [string]$OutputPath = (Join-Path $PSScriptRoot "..\src\PartyKaraokeController\Resources\app.ico")
)

$ErrorActionPreference = "Stop"

Add-Type -AssemblyName System.Drawing

function New-RoundedRectPath {
    param(
        [float]$X,
        [float]$Y,
        [float]$Width,
        [float]$Height,
        [float]$Radius
    )
    $path = New-Object System.Drawing.Drawing2D.GraphicsPath
    $d = $Radius * 2.0
    $path.AddArc($X, $Y, $d, $d, 180, 90)
    $path.AddArc($X + $Width - $d, $Y, $d, $d, 270, 90)
    $path.AddArc($X + $Width - $d, $Y + $Height - $d, $d, $d, 0, 90)
    $path.AddArc($X, $Y + $Height - $d, $d, $d, 90, 90)
    $path.CloseFigure()
    return $path
}

function Draw-Sparkle {
    param(
        [System.Drawing.Graphics]$Graphics,
        [float]$Cx,
        [float]$Cy,
        [float]$Radius,
        [System.Drawing.Color]$Color
    )
    $path = New-Object System.Drawing.Drawing2D.GraphicsPath
    $inner = $Radius * 0.24
    $points = @(
        (New-Object System.Drawing.PointF($Cx, ($Cy - $Radius))),
        (New-Object System.Drawing.PointF(($Cx + $inner), ($Cy - $inner))),
        (New-Object System.Drawing.PointF(($Cx + $Radius), $Cy)),
        (New-Object System.Drawing.PointF(($Cx + $inner), ($Cy + $inner))),
        (New-Object System.Drawing.PointF($Cx, ($Cy + $Radius))),
        (New-Object System.Drawing.PointF(($Cx - $inner), ($Cy + $inner))),
        (New-Object System.Drawing.PointF(($Cx - $Radius), $Cy)),
        (New-Object System.Drawing.PointF(($Cx - $inner), ($Cy - $inner)))
    )
    $path.AddPolygon($points)
    $brush = New-Object System.Drawing.SolidBrush($Color)
    $Graphics.FillPath($brush, $path)
    $brush.Dispose()
    $path.Dispose()
}

function Render-IconPngBytes {
    param([int]$Size)

    $bmp = New-Object System.Drawing.Bitmap($Size, $Size, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
    $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
    $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
    $g.Clear([System.Drawing.Color]::Transparent)

    $scale = $Size / 1024.0
    $g.ScaleTransform($scale, $scale)

    # Rounded squircle background
    $bgRect = New-Object System.Drawing.RectangleF(48, 48, 928, 928)
    $bgPath = New-RoundedRectPath -X $bgRect.X -Y $bgRect.Y -Width $bgRect.Width -Height $bgRect.Height -Radius 210

    $state = $g.Save()
    $g.SetClip($bgPath)

    $bgBrush = New-Object System.Drawing.Drawing2D.LinearGradientBrush(
        (New-Object System.Drawing.PointF(48, 48)),
        (New-Object System.Drawing.PointF(976, 976)),
        [System.Drawing.Color]::FromArgb(255, 20, 15, 56),
        [System.Drawing.Color]::FromArgb(255, 122, 36, 122)
    )
    $blend = New-Object System.Drawing.Drawing2D.ColorBlend
    $blend.Colors = @(
        [System.Drawing.Color]::FromArgb(255, 20, 15, 56),
        [System.Drawing.Color]::FromArgb(255, 64, 23, 107),
        [System.Drawing.Color]::FromArgb(255, 122, 36, 122)
    )
    $blend.Positions = @(0.0, 0.5, 1.0)
    $bgBrush.InterpolationColors = $blend
    $g.FillRectangle($bgBrush, $bgRect)
    $bgBrush.Dispose()

    # Warm gold radial glow behind microphone
    $glowPath = New-Object System.Drawing.Drawing2D.GraphicsPath
    $glowPath.AddEllipse(100, 110, 824, 824)
    $glowBrush = New-Object System.Drawing.Drawing2D.PathGradientBrush($glowPath)
    $glowBrush.CenterColor = [System.Drawing.Color]::FromArgb(120, 255, 209, 76)
    $glowBrush.SurroundColors = @([System.Drawing.Color]::FromArgb(0, 255, 140, 51))
    $g.FillEllipse($glowBrush, 100, 110, 824, 824)
    $glowBrush.Dispose()
    $glowPath.Dispose()

    $g.Restore($state)

    # Subtle gold border
    $borderPen = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(125, 255, 219, 115), 14)
    $g.DrawPath($borderPen, $bgPath)
    $borderPen.Dispose()
    $bgPath.Dispose()

    # Microphone capsule (gold-white gradient)
    $micRect = New-Object System.Drawing.RectangleF(422, 290, 180, 300)
    $micPath = New-RoundedRectPath -X $micRect.X -Y $micRect.Y -Width $micRect.Width -Height $micRect.Height -Radius 90
    $micBrush = New-Object System.Drawing.Drawing2D.LinearGradientBrush(
        (New-Object System.Drawing.PointF(422, 290)),
        (New-Object System.Drawing.PointF(422, 590)),
        [System.Drawing.Color]::FromArgb(255, 255, 245, 204),
        [System.Drawing.Color]::FromArgb(255, 250, 199, 66)
    )
    $g.FillPath($micBrush, $micPath)
    $micBrush.Dispose()
    $micPath.Dispose()

    # Microphone grille lines
    $grillePen = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(95, 56, 25, 87), 10)
    $grillePen.StartCap = [System.Drawing.Drawing2D.LineCap]::Round
    $grillePen.EndCap = [System.Drawing.Drawing2D.LineCap]::Round
    foreach ($yOff in @(365, 405, 445, 485)) {
        $g.DrawLine($grillePen, 456, $yOff, 568, $yOff)
    }
    $grillePen.Dispose()

    # Microphone cradle arc + stem + base
    $standPen = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(245, 255, 255, 255), 28)
    $standPen.StartCap = [System.Drawing.Drawing2D.LineCap]::Round
    $standPen.EndCap = [System.Drawing.Drawing2D.LineCap]::Round
    $g.DrawArc($standPen, 374, 360, 276, 276, 5, 170)
    $g.DrawLine($standPen, 512, 636, 512, 748)
    $g.DrawLine($standPen, 398, 748, 626, 748)
    $standPen.Dispose()

    # Festive sparkles
    Draw-Sparkle -Graphics $g -Cx 742 -Cy 295 -Radius 56 -Color ([System.Drawing.Color]::FromArgb(240, 255, 224, 112))
    Draw-Sparkle -Graphics $g -Cx 278 -Cy 360 -Radius 38 -Color ([System.Drawing.Color]::FromArgb(225, 255, 255, 255))
    Draw-Sparkle -Graphics $g -Cx 760 -Cy 650 -Radius 34 -Color ([System.Drawing.Color]::FromArgb(210, 255, 198, 92))

    $g.Dispose()

    $ms = New-Object System.IO.MemoryStream
    $bmp.Save($ms, [System.Drawing.Imaging.ImageFormat]::Png)
    $bmp.Dispose()
    return ,($ms.ToArray())
}

$outDir = Split-Path -Parent $OutputPath
if ($outDir -and !(Test-Path $outDir)) {
    New-Item -ItemType Directory -Path $outDir -Force | Out-Null
}

$sizes = @(16, 32, 48, 64, 128, 256)
$images = @()
foreach ($s in $sizes) {
    $images += ,@($s, (Render-IconPngBytes -Size $s))
}

$fs = [System.IO.File]::Create($OutputPath)
$bw = New-Object System.IO.BinaryWriter($fs)

try {
    # ICONDIR header
    $bw.Write([uint16]0)             # Reserved
    $bw.Write([uint16]1)             # Type = ICO
    $bw.Write([uint16]$images.Count) # Image count

    $offset = 6 + (16 * $images.Count)
    foreach ($entry in $images) {
        $sz = [int]$entry[0]
        $bytes = [byte[]]$entry[1]
        $dimByte = if ($sz -ge 256) { [byte]0 } else { [byte]$sz }

        $bw.Write($dimByte)              # Width
        $bw.Write($dimByte)              # Height
        $bw.Write([byte]0)               # ColorCount
        $bw.Write([byte]0)               # Reserved
        $bw.Write([uint16]1)             # Planes
        $bw.Write([uint16]32)            # BitCount
        $bw.Write([uint32]$bytes.Length) # BytesInRes
        $bw.Write([uint32]$offset)       # ImageOffset

        $offset += $bytes.Length
    }

    foreach ($entry in $images) {
        $bytes = [byte[]]$entry[1]
        $bw.Write($bytes)
    }
} finally {
    $bw.Dispose()
    $fs.Dispose()
}

Write-Host "Generated icon: $OutputPath ($((Get-Item $OutputPath).Length) bytes)"
