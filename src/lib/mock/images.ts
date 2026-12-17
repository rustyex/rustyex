/** Flat SVG images for the demo attachments. */

const FONT = 'font-family="Helvetica, Arial, sans-serif"';
const ACCENT = "#f97316";

function wrap(body: string): string {
  return '<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="800" viewBox="0 0 1280 800">' + body + "</svg>";
}

/** System diagram with five boxes and arrows. */
export function architectureSvg(): string {
  const box = (x: number, y: number, w: number, label: string, sub: string, accent = false) =>
    '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="120" rx="14" fill="' + (accent ? "#3a2417" : "#1e293b") + '" stroke="' + (accent ? ACCENT : "#475569") + '" stroke-width="2"/>' +
    '<text x="' + (x + w / 2) + '" y="' + (y + 52) + '" ' + FONT + ' font-size="38" font-weight="700" fill="#f1f5f9" text-anchor="middle">' + label + "</text>" +
    '<text x="' + (x + w / 2) + '" y="' + (y + 94) + '" ' + FONT + ' font-size="28" fill="#94a3b8" text-anchor="middle">' + sub + "</text>";
  const line = (d: string, head: string) =>
    '<path d="' + d + '" fill="none" stroke="' + ACCENT + '" stroke-width="3"/><path d="' + head + '" fill="' + ACCENT + '"/>';
  return wrap(
    '<rect width="1280" height="800" fill="#0f172a"/>' +
    '<text x="80" y="110" ' + FONT + ' font-size="60" font-weight="700" fill="#f1f5f9">Platform architecture</text>' +
    '<text x="80" y="156" ' + FONT + ' font-size="32" fill="#94a3b8">How a message travels through the stack</text>' +
    box(80, 300, 240, "Client", "desktop and web") +
    line("M320 360 H440", "M438 350 L456 360 L438 370z") +
    box(456, 300, 260, "API gateway", "auth and routing", true) +
    line("M716 360 H836", "M834 350 L852 360 L834 370z") +
    box(852, 300, 240, "Sync service", "events and state") +
    line("M972 420 V520", "M962 518 L972 536 L982 518z") +
    box(852, 536, 240, "Database", "messages") +
    line("M1092 340 H1180 V596 H1112", "M1114 586 L1094 596 L1114 606z") +
    '<rect x="456" y="536" width="260" height="120" rx="14" fill="#1e293b" stroke="#475569" stroke-width="2"/>' +
    '<text x="586" y="592" ' + FONT + ' font-size="38" font-weight="700" fill="#f1f5f9" text-anchor="middle">Search index</text>' +
    '<text x="586" y="628" ' + FONT + ' font-size="28" fill="#94a3b8" text-anchor="middle">full text</text>' +
    line("M852 596 H734", "M736 586 L716 596 L736 606z"),
  );
}

/** Line chart of p95 latency over one week with one spike. */
export function latencySvg(): string {
  const left = 140, right = 1200, top = 150, bottom = 640;
  const maxMs = 400;
  const y = (ms: number) => bottom - (ms / maxMs) * (bottom - top);
  const days = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  const pts = [112, 118, 109, 121, 116, 342, 128, 119, 114, 110, 117, 112, 108, 115];
  const x = (i: number) => left + (i / (pts.length - 1)) * (right - left);
  let grid = "";
  for (let ms = 0; ms <= maxMs; ms += 100) {
    grid += '<line x1="' + left + '" x2="' + right + '" y1="' + y(ms) + '" y2="' + y(ms) + '" stroke="#273449" stroke-width="1.5"/>' +
      '<text x="' + (left - 18) + '" y="' + (y(ms) + 8) + '" ' + FONT + ' font-size="28" fill="#94a3b8" text-anchor="end">' + ms + "</text>";
  }
  days.forEach((d, i) => {
    grid += '<text x="' + x(i * 2 + 0.5) + '" y="' + (bottom + 44) + '" ' + FONT + ' font-size="28" fill="#94a3b8" text-anchor="middle">' + d + "</text>";
  });
  const path = pts.map((p, i) => (i ? "L" : "M") + x(i).toFixed(1) + " " + y(p).toFixed(1)).join(" ");
  const spike = 5;
  return wrap(
    '<rect width="1280" height="800" fill="#0f172a"/>' +
    '<text x="80" y="84" ' + FONT + ' font-size="54" font-weight="700" fill="#f1f5f9">API latency p95</text>' +
    '<text x="80" y="124" ' + FONT + ' font-size="28" fill="#94a3b8">Last 7 days</text>' +
    grid +
    '<text transform="translate(44 ' + (top + (bottom - top) / 2) + ') rotate(-90)" ' + FONT + ' font-size="28" fill="#94a3b8" text-anchor="middle">Latency in ms</text>' +
    '<line x1="' + left + '" x2="' + right + '" y1="' + bottom + '" y2="' + bottom + '" stroke="#64748b" stroke-width="2"/>' +
    '<path d="' + path + '" fill="none" stroke="' + ACCENT + '" stroke-width="4" stroke-linejoin="round" stroke-linecap="round"/>' +
    '<circle cx="' + x(spike) + '" cy="' + y(pts[spike]) + '" r="9" fill="#0f172a" stroke="' + ACCENT + '" stroke-width="4"/>' +
    '<text x="' + (x(spike) + 22) + '" y="' + (y(pts[spike]) + 8) + '" ' + FONT + ' font-size="32" font-weight="700" fill="#f1f5f9">342 ms</text>',
  );
}

/** Simple flat placeholder for any other demo image. */
export function genericImageSvg(): string {
  return wrap(
    '<rect width="1280" height="800" fill="#0f172a"/>' +
    '<rect x="320" y="200" width="640" height="400" rx="24" fill="#1e293b" stroke="#475569" stroke-width="2"/>' +
    '<circle cx="480" cy="330" r="48" fill="' + ACCENT + '"/>' +
    '<path d="M320 560 L560 400 L700 500 L800 430 L960 560 V576 a24 24 0 0 1 -24 24 H344 a24 24 0 0 1 -24 -24z" fill="#334155"/>',
  );
}

/** SVG of a demo image by file name. */
export function demoImageSvg(name: string): string {
  if (name === "architecture.png") return architectureSvg();
  if (name === "latency-p95.png") return latencySvg();
  return genericImageSvg();
}

/** The SVG as a data URL for img tags. */
export function demoImageUrl(name: string): string {
  return "data:image/svg+xml;utf8," + encodeURIComponent(demoImageSvg(name));
}
