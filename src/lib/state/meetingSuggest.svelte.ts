// The Schedule a meeting offer above the composer. A chat that talks about a meeting shows it.
// The local model reads the chat and fills the meeting form. The user always confirms.
import { api } from "../api";
import { chatLines, localNow, parseHint } from "../llm/meetingLogic";
import type { MessageView, RoomView } from "../types";
import { stripMarkdown } from "../markdown";
import { errText } from "../util";
import { notify } from "./core.svelte";
import { llm, refreshLlmModel } from "./llm.svelte";
import { scheduleForRoom } from "./meetings.svelte";

/** Trigger messages that the user dismissed, by id. They stay for this session. */
export const dismissedSuggestions = $state<Record<string, true>>({});
/** Id of the room that reads its chat now. */
export const suggestion = $state({ busyRoom: null as string | null });

export function dismissSuggestion(messageId: string) {
  dismissedSuggestions[messageId] = true;
}

let counter = 0;

/**
 * Reads the chat with the local model and opens the meeting form with the values.
 * Without the model, or when the model finds nothing, the form opens with the defaults of the space.
 */
export async function startSuggestedMeeting(room: RoomView, messages: MessageView[], triggerId: string) {
  if (suggestion.busyRoom) return;
  suggestion.busyRoom = room.id;
  try {
    await refreshLlmModel();
    if (!llm.model?.present) {
      notify("Download the language model in Settings, Advanced to fill the form from the chat.");
      await scheduleForRoom(room);
    } else {
      const lines = chatLines(messages, (t) => stripMarkdown(t, 500));
      let hint = null;
      try {
        hint = parseHint(await api.llmExtractMeeting("mt" + Date.now() + "-" + ++counter, lines, localNow(new Date())));
      } catch (e) {
        notify("Could not read the chat. " + errText(e));
      }
      if (!hint) notify("The chat gives no meeting details. Fill in the form.");
      await scheduleForRoom(room, hint);
    }
    dismissSuggestion(triggerId);
  } finally {
    suggestion.busyRoom = null;
  }
}
