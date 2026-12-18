import { describe, expect, it } from "vitest";
import { actionFromKey, createIncomingController, directRoomFor, incomingWindowOn, parseAction, spaceLink, type IncomingDeps, type IncomingPayload } from "./incomingWindow";
import { windowMock, windowState } from "../mock/window";
import type { RoomView } from "../types";

const payload = (id: number, name = "Priya Nair"): IncomingPayload =>
  ({ id, callerName: name, avatar: null, avatarId: name, theme: "system", palette: "copper", transparency: "full" });

function fake() {
  const log: string[] = [];
  const deps: IncomingDeps = {
    open: async () => { log.push("open"); },
    close: async (focus) => { log.push("close:" + focus); },
    send: async (p) => { log.push("send:" + p.id); },
    attention: async (on) => { log.push("attention:" + on); },
  };
  return { log, deps };
}

const flush = () => new Promise((r) => setTimeout(r, 0));
const on = { window: true, attention: true };

describe("incoming window controller", () => {
  it("opens the window, sends the caller and bounces the dock", async () => {
    const { log, deps } = fake();
    const c = createIncomingController(deps);
    c.sync(payload(1), on);
    await flush();
    expect(log).toEqual(["attention:true", "open", "send:1"]);
    expect(c.open).toBe(true);
  });

  it("sends the caller again when the window reports ready", async () => {
    const { log, deps } = fake();
    const c = createIncomingController(deps);
    c.sync(payload(1), on);
    await flush();
    c.ready();
    await flush();
    expect(log.filter((l) => l === "send:1")).toHaveLength(2);
  });

  it("closes a window that loads after the call ended", async () => {
    const { log, deps } = fake();
    const c = createIncomingController(deps);
    c.ready();
    expect(log).toEqual(["close:false"]);
  });

  it("closes the window and stops the bounce when the ringing stops", async () => {
    const { log, deps } = fake();
    const c = createIncomingController(deps);
    c.sync(payload(1), on);
    await flush();
    c.sync(null, on);
    expect(log.slice(-2)).toEqual(["close:false", "attention:false"]);
    expect(c.open).toBe(false);
  });

  it("maps an answer to the action and focuses the main window", async () => {
    const { log, deps } = fake();
    const c = createIncomingController(deps);
    c.sync(payload(7), on);
    await flush();
    expect(c.action({ id: 7, action: "video" })).toBe("video");
    expect(log).toContain("close:true");
    expect(log).toContain("attention:false");
  });

  it("does not focus the main window after a decline", async () => {
    const { log, deps } = fake();
    const c = createIncomingController(deps);
    c.sync(payload(7), on);
    await flush();
    expect(c.action({ id: 7, action: "decline" })).toBe("decline");
    expect(log).toContain("close:false");
  });

  it("ignores actions for an old call and bad messages", async () => {
    const { deps } = fake();
    const c = createIncomingController(deps);
    c.sync(payload(2), on);
    expect(c.action({ id: 1, action: "audio" })).toBeNull();
    expect(c.action({ id: 2, action: "hang" })).toBeNull();
    expect(c.action(null)).toBeNull();
    c.sync(null, on);
    expect(c.action({ id: 2, action: "audio" })).toBeNull();
  });

  it("handles one answer once and keeps the window closed while the call clears", async () => {
    const { log, deps } = fake();
    const c = createIncomingController(deps);
    c.sync(payload(5), on);
    await flush();
    expect(c.action({ id: 5, action: "audio" })).toBe("audio");
    expect(c.action({ id: 5, action: "audio" })).toBeNull();
    const opens = log.filter((l) => l === "open").length;
    c.sync(payload(5), on);
    await flush();
    expect(log.filter((l) => l === "open").length).toBe(opens);
    expect(c.open).toBe(false);
    c.sync(null, on);
    c.sync(payload(6), on);
    await flush();
    expect(c.open).toBe(true);
  });

  it("marks the window closed when it fails to open", async () => {
    const { deps } = fake();
    const c = createIncomingController({ ...deps, open: async () => { throw new Error("no"); } });
    c.sync(payload(1), on);
    await flush();
    expect(c.open).toBe(false);
  });

  it("skips the window when the setting is off and the bounce when muted", async () => {
    const { log, deps } = fake();
    const c = createIncomingController(deps);
    c.sync(payload(1), { window: false, attention: false });
    await flush();
    expect(log).toEqual([]);
    expect(c.open).toBe(false);
  });

  it("works with the mock commands of demo mode", async () => {
    const c = createIncomingController({
      open: windowMock.openIncomingWindow,
      close: windowMock.closeIncomingWindow,
      send: async () => {},
      attention: windowMock.setCallAttention,
    });
    c.sync(payload(3), on);
    await flush();
    expect(windowState.incomingOpen).toBe(true);
    expect(windowState.attention).toBe(true);
    c.sync(null, on);
    await flush();
    expect(windowState.incomingOpen).toBe(false);
    expect(windowState.attention).toBe(false);
  });
});

describe("incoming window helpers", () => {
  it("maps keys", () => {
    expect(actionFromKey("Escape")).toBe("decline");
    expect(actionFromKey("Enter")).toBe("audio");
    expect(actionFromKey("a")).toBeNull();
  });

  it("parses actions", () => {
    expect(parseAction({ id: 1, action: "audio" })).toEqual({ id: 1, action: "audio" });
    expect(parseAction({ id: "1", action: "audio" })).toBeNull();
  });

  it("finds the direct space of the caller by name", () => {
    const room = (id: string, title: string, isDirect: boolean) => ({ id, title, isDirect }) as RoomView;
    const rooms = [room("r-1", "Platform team", false), room("r-2", "Priya Nair", true), room("r-3", "Sam Lee", true), room("r-4", "Sam Lee", true)];
    expect(directRoomFor(rooms, " priya nair ")?.id).toBe("r-2");
    expect(directRoomFor(rooms, "Platform team")).toBeNull();
    expect(directRoomFor(rooms, "Sam Lee")).toBeNull();
    expect(directRoomFor(rooms, "")).toBeNull();
  });

  it("turns the window on by default", () => {
    expect(incomingWindowOn({})).toBe(true);
    expect(incomingWindowOn({ incomingWindow: true })).toBe(true);
    expect(incomingWindowOn({ incomingWindow: false })).toBe(false);
  });

  it("builds a space link", () => {
    expect(spaceLink("a/b")).toBe("rustyex://space/a%2Fb");
  });
});
