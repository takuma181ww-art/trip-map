// SVG のアイコン案を 1024 の PNG にし、並べた見本(角丸つき)もつくる
// 使い方: swift 描く.swift <出力フォルダ> <a.svg> <b.svg> ...
import AppKit

let args = CommandLine.arguments
let outDir = URL(fileURLWithPath: args[1])
let svgs = args.dropFirst(2).map { URL(fileURLWithPath: $0) }

func render(_ img: NSImage, size: Int, rounded: Bool) -> NSBitmapImageRep {
    let rep = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: size, pixelsHigh: size, bitsPerSample: 8,
                               samplesPerPixel: 4, hasAlpha: true, isPlanar: false,
                               colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
    NSGraphicsContext.saveGraphicsState()
    NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: rep)
    let r = NSRect(x: 0, y: 0, width: size, height: size)
    if rounded { NSBezierPath(roundedRect: r, xRadius: CGFloat(size) * 0.225, yRadius: CGFloat(size) * 0.225).addClip() }
    img.draw(in: r)
    NSGraphicsContext.restoreGraphicsState()
    return rep
}

var previews: [(String, NSBitmapImageRep)] = []
for u in svgs {
    guard let img = NSImage(contentsOf: u) else { print("読めない:", u.path); continue }
    let name = u.deletingPathExtension().lastPathComponent
    let full = render(img, size: 1024, rounded: false)
    try! full.representation(using: .png, properties: [:])!.write(to: outDir.appendingPathComponent(name + ".png"))
    previews.append((name, render(img, size: 360, rounded: true)))
    print("できた:", name)
}

// 見本: 横に並べて名前をつける
let pad = 60, cell = 360, W = pad + previews.count * (cell + pad), H = cell + pad * 2 + 70
let sheet = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: W, pixelsHigh: H, bitsPerSample: 8, samplesPerPixel: 4,
                             hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
NSGraphicsContext.saveGraphicsState()
NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: sheet)
NSColor(white: 0.55, alpha: 1).setFill()
NSRect(x: 0, y: 0, width: W, height: H).fill()
for (i, (name, rep)) in previews.enumerated() {
    let x = pad + i * (cell + pad)
    NSGraphicsContext.saveGraphicsState(); NSBezierPath(roundedRect: NSRect(x: x, y: pad + 70, width: cell, height: cell), xRadius: 81, yRadius: 81).addClip(); rep.draw(in: NSRect(x: x, y: pad + 70, width: cell, height: cell)); NSGraphicsContext.restoreGraphicsState()
    let s = NSAttributedString(string: String(name.prefix(1)) + " 案", attributes: [
        .font: NSFont.boldSystemFont(ofSize: 44), .foregroundColor: NSColor.white])
    s.draw(at: NSPoint(x: x + cell / 2 - Int(s.size().width) / 2, y: 20))
}
NSGraphicsContext.restoreGraphicsState()
try! sheet.representation(using: .png, properties: [:])!.write(to: outDir.appendingPathComponent("見本_3案.png"))
print("見本: 見本_3案.png")
