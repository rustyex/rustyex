import { describe, expect, it, vi } from "vitest";
import { conversationServiceUrl, waitForCatalog } from "./catalog";
import { createFlag } from "./flags";
import { pushNotifyLevel } from "./prefs";
import { sendReaction } from "./reactions";

const roomId = btoa("ciscospark://us/ROOM/00000001-0000-0000-0000-000000000000");
const messageId = btoa("ciscospark://us/MESSAGE/00000002-0000-0000-0000-000000000000");

/** An SDK whose service url exists only after the catalog loaded. */
function lateSdk(extra: Record<string, unknown> = {}) {
  let loaded = false;
  const services = {
    waitForCatalog: vi.fn(async () => { await Promise.resolve(); loaded = true; }),
    get: vi.fn(() => (loaded ? "https://conv" : undefined)),
  };
  return { services, sdk: { internal: { services, ...extra } } as any };
}

describe("waitForCatalog", () => {
  it("waits for postauth and survives a missing call or an error", async () => {
    const { sdk, services } = lateSdk();
    await waitForCatalog(sdk);
    expect(services.waitForCatalog).toHaveBeenCalledWith("postauth", 20);
    await waitForCatalog({});
    await waitForCatalog({ internal: { services: { waitForCatalog: async () => { throw new Error("x"); } } } });
  });
  it("returns the url only after the catalog loaded", async () => {
    const { sdk } = lateSdk();
    expect(await conversationServiceUrl(sdk)).toBe("https://conv");
    expect(await conversationServiceUrl({})).toBeNull();
  });
});

describe("calls that need the conversation url", () => {
  it("flag create waits for the catalog", async () => {
    const create = vi.fn().mockResolvedValue({ url: "https://flags/1" });
    const { sdk } = lateSdk({ flag: { create } });
    expect(await createFlag(sdk, roomId, messageId)).toBe("https://flags/1");
    expect(create.mock.calls[0][0].target.url).toBe("https://conv/conversations/00000001-0000-0000-0000-000000000000");
  });
  it("notification level waits for the catalog", async () => {
    const get = vi.fn().mockResolvedValue({ id: "c" });
    const mute = vi.fn().mockResolvedValue({});
    const { sdk } = lateSdk({ conversation: { get, muteMessages: mute, muteMentions: mute } });
    expect(await pushNotifyLevel(sdk, roomId, "off")).toBe(true);
    expect(get.mock.calls[0][0].url).toBe("https://conv/conversations/00000001-0000-0000-0000-000000000000");
  });
  it("a reaction waits for the catalog", async () => {
    const get = vi.fn().mockResolvedValue({ id: "c" });
    const { sdk } = lateSdk({ conversation: { get, getConvoUrl: () => "https://conv/c", addReaction: async () => ({ id: "a" }) } });
    await sendReaction(sdk, roomId, messageId, "👍", true, "me").catch(() => {});
    expect(get.mock.calls[0]?.[0]).toEqual({ url: "https://conv/conversations/00000001-0000-0000-0000-000000000000" });
  });
});
