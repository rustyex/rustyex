import { beforeEach, describe, expect, it, vi } from "vitest";

const joinMeetingLink = vi.fn(async () => {});
vi.mock("../calls/entry", () => ({ joinMeetingLink }));
vi.mock("../api", () => ({ api: { takeDeepLinks: vi.fn(async () => []) } }));
vi.mock("./rooms.svelte", () => ({ refreshRooms: vi.fn(), selectRoom: vi.fn() }));
vi.mock("./drafts.svelte", () => ({ loadDrafts: vi.fn() }));
vi.mock("./overlays.svelte", () => ({ openSearch: vi.fn() }));
vi.mock("../personActions", () => ({ messagePerson: vi.fn() }));

const { runRoute } = await import("./deepLinks.svelte");
const { app } = await import("./core.svelte");

describe("a join link", () => {
  beforeEach(() => { joinMeetingLink.mockClear(); app.confirm = null; });

  it("waits for a click before it joins", async () => {
    await runRoute({ kind: "join", link: "https://x.webex.com/m/1", title: "Standup" });
    expect(joinMeetingLink).not.toHaveBeenCalled();
    expect(app.confirm?.label).toBe("Join");
    await app.confirm?.run();
    expect(joinMeetingLink).toHaveBeenCalledWith("https://x.webex.com/m/1", "Standup");
  });
});
