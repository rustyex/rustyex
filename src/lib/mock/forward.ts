// Mock of the forward commands for demo mode. Same shape as ../api/forward.ts.
import type { ForwardApi } from "../api/forward";
import type { MessageView } from "../types";
import { messagesMock } from "./messages";
import { rooms, store, delay } from "./core";

export const forwardMock: ForwardApi = {
  forwardMessage: async (messageId, targetRoomId, targetEmail, comment) => {
    let source: MessageView | undefined;
    for (const list of store.values()) source = source ?? list.find((m) => m.id === messageId);
    const space = rooms.find((r) => r.id === source?.roomId)?.title ?? "another space";
    const quote = "> Forwarded from **" + (source?.authorName ?? "someone") + "** in " + space + "\n> " + (source?.text ?? "");
    const markdown = comment.trim() ? comment.trim() + "\n\n" + quote : quote;
    const target = targetRoomId ?? rooms.find((r) => r.isDirect && r.personEmail === targetEmail)?.id ?? rooms[0].id;
    await delay(null, 250);
    return messagesMock.sendMessage(target, markdown, null);
  },
};
