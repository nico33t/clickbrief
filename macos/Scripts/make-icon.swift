// Draws the app icon: the comment pin of the bar, on a page. Usage: swift make-icon.swift <folder.iconset>
import AppKit
let out = URL(fileURLWithPath: CommandLine.arguments[1]); try! FileManager.default.createDirectory(at: out, withIntermediateDirectories: true)
func draw(_ px: Int) -> Data {
    let rep = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: px, pixelsHigh: px, bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
    NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: rep); let c = NSGraphicsContext.current!.cgContext; c.scaleBy(x: CGFloat(px) / 1024, y: CGFloat(px) / 1024)
    func box(_ r: CGRect, _ k: CGFloat, _ color: NSColor) { color.setFill(); NSBezierPath(roundedRect: r, xRadius: k, yRadius: k).fill() }
    box(CGRect(x: 100, y: 100, width: 824, height: 824), 186, NSColor(red: 0.086, green: 0.090, blue: 0.11, alpha: 1))
    // What is being commented on: a block chosen with an outline.
    box(CGRect(x: 236, y: 250, width: 430, height: 300), 56, NSColor(white: 1, alpha: 0.14))
    let o = NSBezierPath(roundedRect: CGRect(x: 236, y: 250, width: 430, height: 300), xRadius: 56, yRadius: 56); o.lineWidth = 34; NSColor(white: 0.97, alpha: 1).setStroke(); o.stroke()
    // The pin: a disc with one square corner, pointing at the block.
    let r = CGRect(x: 470, y: 440, width: 330, height: 330), k: CGFloat = 165; let p = CGMutablePath()
    p.move(to: CGPoint(x: r.minX, y: r.minY + 24)); p.addArc(tangent1End: CGPoint(x: r.minX, y: r.minY), tangent2End: CGPoint(x: r.minX + 24, y: r.minY), radius: 24)
    p.addArc(tangent1End: CGPoint(x: r.maxX, y: r.minY), tangent2End: CGPoint(x: r.maxX, y: r.midY), radius: k); p.addArc(tangent1End: CGPoint(x: r.maxX, y: r.maxY), tangent2End: CGPoint(x: r.midX, y: r.maxY), radius: k)
    p.addArc(tangent1End: CGPoint(x: r.minX, y: r.maxY), tangent2End: CGPoint(x: r.minX, y: r.midY), radius: k); p.closeSubpath()
    c.addPath(p); c.setStrokeColor(NSColor(red: 0.086, green: 0.090, blue: 0.11, alpha: 1).cgColor); c.setLineWidth(52); c.strokePath()
    c.addPath(p); c.setFillColor(NSColor(red: 0.87, green: 0.27, blue: 0.13, alpha: 1).cgColor); c.fillPath()
    for x in [CGFloat(553), 635, 717] { NSColor.white.setFill(); NSBezierPath(ovalIn: CGRect(x: x - 23, y: 582, width: 46, height: 46)).fill() }
    return rep.representation(using: .png, properties: [:])!
}
for s in [16, 32, 128, 256, 512] { try! draw(s).write(to: out.appending(path: "icon_\(s)x\(s).png")); try! draw(s * 2).write(to: out.appending(path: "icon_\(s)x\(s)@2x.png")) }
