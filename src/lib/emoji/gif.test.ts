import { describe, expect, it } from "vitest";
import { candidates, downloadGif, giphyProvider, mockGifProvider, parseGiphy, gifFileName, type GifItem } from "./gif";

const img = (url: string, size: number) => ({ url, width: "200", height: "100", size: String(size) });
const body = {
  data: [{ id: "abcdefghij", title: "Happy Dance GIF by Someone", images: {
    original: img("https://media.giphy.com/o.gif", 12_000_000),
    downsized: img("https://media.giphy.com/d.gif", 3_000_000),
    fixed_width_small: img("https://media.giphy.com/s.gif", 90_000),
  } }],
  pagination: { total_count: 40, count: 1, offset: 0 },
};

describe("giphy parsing", () => {
  it("keeps https renditions and a preview", () => {
    const p = parseGiphy(body, 0);
    expect(p.items.length).toBe(1);
    expect(p.items[0].preview.url).toContain("s.gif");
    expect(p.items[0].renditions.map((r) => r.url.split("/").pop())).toEqual(["o.gif", "d.gif", "s.gif"]);
    expect(p.next).toBe(1);
  });
  it("drops http images and ends the paging", () => {
    const p = parseGiphy({ data: [{ id: "x", images: { original: { url: "http://a/b.gif" } } }], pagination: { total_count: 1 } }, 0);
    expect(p.items).toEqual([]);
    expect(p.next).toBeNull();
  });
});

describe("rendition choice", () => {
  const item = parseGiphy(body, 0).items[0];
  it("skips renditions over 8 MB", () => {
    expect(candidates(item).map((r) => r.bytes)).toEqual([3_000_000, 90_000]);
  });
  it("downloads the first that fits and checks the real size", async () => {
    const calls: string[] = [];
    const fake = (async (url: string) => {
      calls.push(url);
      const big = url.includes("d.gif");
      return new Response(new Blob([big ? new Uint8Array(9 * 1024 * 1024) : new Uint8Array([71, 73, 70])], { type: "image/gif" }));
    }) as unknown as typeof fetch;
    const up = await downloadGif(item, fake);
    expect(calls.length).toBe(2);
    expect(up.mimeType).toBe("image/gif");
    expect(up.fileName.endsWith(".gif")).toBe(true);
    expect(up.dataBase64.length).toBeGreaterThan(0);
  });
  it("fails when nothing fits", async () => {
    const fake = (async () => new Response(new Blob([new Uint8Array(9 * 1024 * 1024)]))) as unknown as typeof fetch;
    await expect(downloadGif(item, fake)).rejects.toThrow();
  });
});

describe("provider", () => {
  it("sends the key, the rating and the query", async () => {
    let url = "";
    const fake = (async (u: string) => { url = u; return new Response(JSON.stringify(body)); }) as unknown as typeof fetch;
    await giphyProvider("KEY", fake).search("dance party");
    expect(url).toContain("api.giphy.com/v1/gifs/search");
    expect(url).toContain("rating=g");
    expect(url).toContain("q=dance+party");
    expect(url).toContain("api_key=KEY");
  });
  it("keeps the key out of an error", async () => {
    const fake = (async () => new Response("no", { status: 403 })) as unknown as typeof fetch;
    await expect(giphyProvider("SECRET", fake).trending()).rejects.toThrow(/refused/);
    await expect(giphyProvider("SECRET", fake).trending()).rejects.not.toThrow(/SECRET/);
  });
  it("mock provider has local images only", async () => {
    const m = mockGifProvider();
    const t = await m.trending();
    expect(t.items.length).toBeGreaterThan(2);
    expect(t.items.every((g) => g.preview.url.startsWith("data:"))).toBe(true);
    expect((await m.search("coffee")).items.length).toBe(1);
  });
  it("makes a safe file name", () => {
    expect(gifFileName("Happy Dance GIF by Someone", "abcdefghij", "image/gif")).toBe("Happy-Dance-abcdefgh.gif");
  });
});
