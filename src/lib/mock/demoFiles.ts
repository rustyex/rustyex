// File contents of the demo. Everything is built here, so the demo makes no network request.

/** A small PDF with one page per entry. Each page has a title and lines of text. */
export function demoPdf(title: string, pages: { heading: string; lines: string[] }[]): Uint8Array {
  const esc = (s: string) => s.replace(/[\\()]/g, (c) => "\\" + c);
  const objs: string[] = [];
  const n = pages.length;
  // 1 catalog, 2 page tree, 3 and 4 fonts, then a page and its content per page.
  const kids = pages.map((_, i) => 5 + i * 2 + " 0 R").join(" ");
  objs.push("<< /Type /Catalog /Pages 2 0 R >>");
  objs.push("<< /Type /Pages /Kids [" + kids + "] /Count " + n + " >>");
  objs.push("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>");
  objs.push("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>");
  pages.forEach((p, i) => {
    let s = "0.627 0.298 0.133 rg 0 792 612 -64 re f\n";
    s += "BT /F2 11 Tf 1 1 1 rg 56 752 Td (" + esc(title) + ") Tj ET\n";
    s += "BT /F1 9 Tf 1 1 1 rg 500 752 Td (Page " + (i + 1) + " of " + n + ") Tj ET\n";
    s += "BT /F2 22 Tf 0.11 0.106 0.102 rg 56 680 Td (" + esc(p.heading) + ") Tj ET\n";
    s += "0.627 0.298 0.133 RG 2 w 56 666 m 140 666 l S\n";
    s += "BT /F1 12 Tf 0.25 0.24 0.23 rg 16 TL 56 636 Td\n";
    for (const line of p.lines) s += "(" + esc(line) + ") Tj T*\n";
    s += "ET\n";
    s += "0.95 0.94 0.93 rg 56 120 500 120 re f\n";
    s += "BT /F1 10 Tf 0.37 0.35 0.33 rg 72 216 Td (Demo document. rustyex builds it in memory.) Tj ET\n";
    objs.push("<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents " + (6 + i * 2) + " 0 R >>");
    objs.push("<< /Length " + s.length + " >>\nstream\n" + s + "endstream");
  });
  let out = "%PDF-1.4\n";
  const offsets: number[] = [];
  objs.forEach((o, i) => {
    offsets.push(out.length);
    out += i + 1 + " 0 obj\n" + o + "\nendobj\n";
  });
  const xref = out.length;
  out += "xref\n0 " + (objs.length + 1) + "\n0000000000 65535 f \n";
  for (const off of offsets) out += String(off).padStart(10, "0") + " 00000 n \n";
  out += "trailer\n<< /Size " + (objs.length + 1) + " /Root 1 0 R >>\nstartxref\n" + xref + "\n%%EOF\n";
  const bytes = new Uint8Array(out.length);
  for (let i = 0; i < out.length; i++) bytes[i] = out.charCodeAt(i) & 0xff;
  return bytes;
}

export const DEMO_PDF = demoPdf("Q3 report", [
  { heading: "Summary", lines: ["Revenue grew 14 percent over the second quarter.", "The new desktop client reached 2,300 daily users.", "Crash free sessions rose to 99.6 percent.", "", "The team closed 212 issues and shipped four releases."] },
  { heading: "Latency", lines: ["Median message send time fell from 310 ms to 190 ms.", "The p95 stayed under 900 ms for the whole quarter.", "File previews now load from a local cache."] },
  { heading: "Next steps", lines: ["Ship the file viewer to all users.", "Add Quick Look for Office files.", "Review the cache size limits in January."] },
]);

export const DEMO_NOTES = [
  "Meeting notes, platform sync",
  "",
  "Attendees",
  "  Priya, Jonas, Mei, Alex",
  "",
  "Decisions",
  "  1. The file viewer opens on a click on a file card.",
  "  2. Previews come from a local cache. The cache keeps files for 7 days.",
  "  3. Quick Look handles Office and Keynote files.",
  "",
  "Action items",
  "  - Priya writes the release notes.",
  "  - Jonas checks the PDF rendering on macOS 26.",
  "  - Mei adds screenshots to the design doc.",
  "",
].join("\n");

/** SVG of a small architecture diagram for the demo image. */
export function architectureSvg(): string {
  const box = (x: number, y: number, label: string, sub: string, fill: string) =>
    '<rect x="' + x + '" y="' + y + '" width="250" height="120" rx="18" fill="' + fill + '" stroke="#a04c22" stroke-width="3"/>' +
    '<text x="' + (x + 125) + '" y="' + (y + 56) + '" font-family="Helvetica, Arial, sans-serif" font-size="26" font-weight="700" fill="#1c1b1a" text-anchor="middle">' + label + "</text>" +
    '<text x="' + (x + 125) + '" y="' + (y + 88) + '" font-family="Helvetica, Arial, sans-serif" font-size="17" fill="#5e5a55" text-anchor="middle">' + sub + "</text>";
  const arrow = (x1: number, x2: number, y: number) => '<path d="M' + x1 + " " + y + " H" + (x2 - 14) + '" stroke="#a04c22" stroke-width="4"/><path d="M' + (x2 - 16) + " " + (y - 10) + " L" + x2 + " " + y + " L" + (x2 - 16) + " " + (y + 10) + 'z" fill="#a04c22"/>';
  return '<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="800" viewBox="0 0 1280 800">' +
    '<defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fdfcfb"/><stop offset="1" stop-color="#f3e2d5"/></linearGradient></defs>' +
    '<rect width="1280" height="800" fill="url(#bg)"/>' +
    '<text x="80" y="120" font-family="Helvetica, Arial, sans-serif" font-size="44" font-weight="700" fill="#1c1b1a">rustyex architecture</text>' +
    '<text x="80" y="166" font-family="Helvetica, Arial, sans-serif" font-size="22" fill="#5e5a55">How a file preview travels from Webex to the screen</text>' +
    box(80, 300, "Webex API", "files with a token", "#ffffff") + arrow(330, 500, 360) +
    box(500, 300, "Rust core", "download and cache", "#f7e4d7") + arrow(750, 920, 360) +
    box(920, 300, "Svelte UI", "viewer and pdf.js", "#ffffff") +
    '<rect x="500" y="520" width="250" height="90" rx="18" fill="#fff" stroke="#d4cfc9" stroke-width="2" stroke-dasharray="8 6"/>' +
    '<text x="625" y="572" font-family="Helvetica, Arial, sans-serif" font-size="20" fill="#5e5a55" text-anchor="middle">cache, 7 days</text>' +
    '<path d="M625 420 V516" stroke="#d4cfc9" stroke-width="3" stroke-dasharray="6 6"/>' +
    "</svg>";
}

/** Draws an SVG into a PNG. Runs in the browser only. */
export async function svgToPng(svg: string, width: number, height: number): Promise<ArrayBuffer> {
  const img = new Image();
  img.src = "data:image/svg+xml;utf8," + encodeURIComponent(svg);
  await img.decode();
  const c = document.createElement("canvas");
  c.width = width;
  c.height = height;
  c.getContext("2d")?.drawImage(img, 0, 0, width, height);
  const blob = await new Promise<Blob | null>((r) => c.toBlob(r, "image/png"));
  if (!blob) throw "Could not draw the demo image.";
  return blob.arrayBuffer();
}

/** Bytes of a base64 data: URL. */
export function dataUrlBytes(url: string): ArrayBuffer {
  const comma = url.indexOf(",");
  const head = url.slice(0, comma);
  const body = url.slice(comma + 1);
  if (!/;base64$/.test(head)) {
    const text = decodeURIComponent(body);
    const out = new Uint8Array(text.length);
    for (let i = 0; i < text.length; i++) out[i] = text.charCodeAt(i) & 0xff;
    return out.buffer;
  }
  const bin = atob(body);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out.buffer;
}
