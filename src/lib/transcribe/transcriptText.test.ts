import { describe, expect, it } from "vitest";
import { parseTranscript } from "./transcriptText";

const MD = "# Weekly sync\n\nDate: 2026-12-17 15:30\n\nTranscribed on this computer by rustyex. The text may contain errors.\n\n- 15:30:05 **Priya Nair**: Good: morning.\n- 15:31:05 **a\\_b\\***: Hi **all**.\n";

describe("parseTranscript", () => {
  it("reads the head and the lines", () => {
    const t = parseTranscript(MD);
    expect(t.head[0]).toBe("Weekly sync");
    expect(t.entries).toHaveLength(2);
    expect(t.entries[0]).toEqual({ index: 0, time: "15:30:05", speaker: "Priya Nair", text: "Good: morning." });
  });

  it("unescapes speaker names and keeps stars in the text", () => {
    const e = parseTranscript(MD).entries[1];
    expect(e.index).toBe(1);
    expect(e.speaker).toBe("a_b*");
    expect(e.text).toBe("Hi **all**.");
  });

  it("skips lines that are not transcript lines", () => {
    expect(parseTranscript("- not a line\n- 12:00 **x**: y\nplain").entries).toHaveLength(0);
  });
});
