import AppKit
import Foundation

guard CommandLine.arguments.count >= 2 else {
    fputs("Usage: swift generate-icon.swift <output-png-path>\n", stderr)
    exit(1)
}

let outputPath = CommandLine.arguments[1]
let size = 1024
let rect = NSRect(x: 0, y: 0, width: size, height: size)

guard let rep = NSBitmapImageRep(
    bitmapDataPlanes: nil,
    pixelsWide: size,
    pixelsHigh: size,
    bitsPerSample: 8,
    samplesPerPixel: 4,
    hasAlpha: true,
    isPlanar: false,
    colorSpaceName: .deviceRGB,
    bytesPerRow: 0,
    bitsPerPixel: 0
) else {
    fputs("Failed to create bitmap representation\n", stderr)
    exit(1)
}

NSGraphicsContext.saveGraphicsState()
guard let ctx = NSGraphicsContext(bitmapImageRep: rep) else {
    fputs("Failed to create graphics context\n", stderr)
    exit(1)
}
NSGraphicsContext.current = ctx
let cg = ctx.cgContext

// Rounded squircle icon background
let insetRect = rect.insetBy(dx: 48, dy: 48)
let bgPath = NSBezierPath(roundedRect: insetRect, xRadius: 210, yRadius: 210)
bgPath.addClip()

let bgGradient = NSGradient(colors: [
    NSColor(calibratedRed: 0.08, green: 0.06, blue: 0.22, alpha: 1.0),
    NSColor(calibratedRed: 0.25, green: 0.09, blue: 0.42, alpha: 1.0),
    NSColor(calibratedRed: 0.48, green: 0.14, blue: 0.48, alpha: 1.0)
])
bgGradient?.draw(in: insetRect, angle: -45)

// Warm gold stage glow behind microphone
let glowColors = [
    NSColor(calibratedRed: 1.0, green: 0.82, blue: 0.30, alpha: 0.45).cgColor,
    NSColor(calibratedRed: 1.0, green: 0.55, blue: 0.20, alpha: 0.0).cgColor
] as CFArray
if let glow = CGGradient(colorsSpace: CGColorSpaceCreateDeviceRGB(), colors: glowColors, locations: [0.0, 1.0]) {
    let center = CGPoint(x: 512, y: 540)
    cg.drawRadialGradient(glow, startCenter: center, startRadius: 20, endCenter: center, endRadius: 420, options: [])
}

// Subtle gold border
NSColor(calibratedRed: 1.0, green: 0.86, blue: 0.45, alpha: 0.45).setStroke()
bgPath.lineWidth = 10
bgPath.stroke()

// Microphone capsule (gold-white gradient)
let micRect = NSRect(x: 422, y: 430, width: 180, height: 290)
let micPath = NSBezierPath(roundedRect: micRect, xRadius: 90, yRadius: 90)
let micGrad = NSGradient(colors: [
    NSColor(calibratedRed: 1.0, green: 0.96, blue: 0.80, alpha: 1.0),
    NSColor(calibratedRed: 0.98, green: 0.78, blue: 0.26, alpha: 1.0)
])
micGrad?.draw(in: micPath, angle: -90)

// Microphone grille lines
NSColor(calibratedRed: 0.22, green: 0.10, blue: 0.34, alpha: 0.35).setStroke()
for yOffset in [520, 560, 600, 640] {
    let line = NSBezierPath()
    line.move(to: NSPoint(x: 455, y: yOffset))
    line.line(to: NSPoint(x: 569, y: yOffset))
    line.lineWidth = 8
    line.lineCapStyle = .round
    line.stroke()
}

// Microphone cradle arc + stand
NSColor.white.withAlphaComponent(0.95).setStroke()
let cradle = NSBezierPath()
cradle.appendArc(
    withCenter: NSPoint(x: 512, y: 520),
    radius: 138,
    startAngle: 185,
    endAngle: 355,
    clockwise: false
)
cradle.lineWidth = 26
cradle.lineCapStyle = .round
cradle.stroke()

let stem = NSBezierPath()
stem.move(to: NSPoint(x: 512, y: 382))
stem.line(to: NSPoint(x: 512, y: 270))
stem.lineWidth = 26
stem.lineCapStyle = .round
stem.stroke()

let base = NSBezierPath()
base.move(to: NSPoint(x: 400, y: 270))
base.line(to: NSPoint(x: 624, y: 270))
base.lineWidth = 28
base.lineCapStyle = .round
base.stroke()

// Festive sparkles
func drawSparkle(center: NSPoint, radius: CGFloat, color: NSColor) {
    color.setFill()
    let p = NSBezierPath()
    p.move(to: NSPoint(x: center.x, y: center.y + radius))
    p.curve(
        to: NSPoint(x: center.x + radius, y: center.y),
        controlPoint1: NSPoint(x: center.x + radius * 0.22, y: center.y + radius * 0.22),
        controlPoint2: NSPoint(x: center.x + radius * 0.22, y: center.y + radius * 0.22)
    )
    p.curve(
        to: NSPoint(x: center.x, y: center.y - radius),
        controlPoint1: NSPoint(x: center.x + radius * 0.22, y: center.y - radius * 0.22),
        controlPoint2: NSPoint(x: center.x + radius * 0.22, y: center.y - radius * 0.22)
    )
    p.curve(
        to: NSPoint(x: center.x - radius, y: center.y),
        controlPoint1: NSPoint(x: center.x - radius * 0.22, y: center.y - radius * 0.22),
        controlPoint2: NSPoint(x: center.x - radius * 0.22, y: center.y - radius * 0.22)
    )
    p.curve(
        to: NSPoint(x: center.x, y: center.y + radius),
        controlPoint1: NSPoint(x: center.x - radius * 0.22, y: center.y + radius * 0.22),
        controlPoint2: NSPoint(x: center.x - radius * 0.22, y: center.y + radius * 0.22)
    )
    p.close()
    p.fill()
}

drawSparkle(center: NSPoint(x: 275, y: 745), radius: 52, color: NSColor(calibratedRed: 1.0, green: 0.88, blue: 0.42, alpha: 0.95))
drawSparkle(center: NSPoint(x: 755, y: 720), radius: 42, color: NSColor(calibratedRed: 0.45, green: 0.92, blue: 1.0, alpha: 0.95))
drawSparkle(center: NSPoint(x: 730, y: 365), radius: 32, color: NSColor(calibratedRed: 1.0, green: 0.56, blue: 0.82, alpha: 0.9))

NSGraphicsContext.restoreGraphicsState()

guard let pngData = rep.representation(using: .png, properties: [:]) else {
    fputs("Failed to encode PNG\n", stderr)
    exit(1)
}

try pngData.write(to: URL(fileURLWithPath: outputPath))
print("Generated icon PNG at \(outputPath)")
