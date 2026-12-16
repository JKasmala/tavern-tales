import PDFKit
import AppKit
let a = CommandLine.arguments
let doc = PDFDocument(url: URL(fileURLWithPath: a[1]))!
let from = Int(a[3])!, to = Int(a[4])!
var out: [[String: Any]] = []
for i in (from - 1)..<min(to, doc.pageCount) {
  guard let s = doc.page(at: i)?.attributedString else { continue }
  s.enumerateAttribute(.font, in: NSRange(location: 0, length: s.length)) { v, r, _ in
    let f = v as? NSFont
    out.append(["p": i + 1, "f": f?.fontName ?? "", "s": Double(round((f?.pointSize ?? 0) * 10) / 10), "t": (s.string as NSString).substring(with: r)])
  }
}
let d = try! JSONSerialization.data(withJSONObject: out)
try! d.write(to: URL(fileURLWithPath: a[2]))
print(out.count)
