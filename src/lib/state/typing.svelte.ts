// State of the typing indicator. The app only receives typing frames. It never sends them.
import { addTyper, pruneTypers, removeTyper, typerNames, typingText, type TypingMap } from "./typing";

export const typing = $state<{ map: TypingMap; now: number }>({ map: {}, now: Date.now() });

let timer: ReturnType<typeof setInterval> | null = null;

function tickTimer() {
  typing.now = Date.now();
  typing.map = pruneTypers(typing.map, typing.now);
  if (Object.keys(typing.map).length === 0 && timer) {
    clearInterval(timer);
    timer = null;
  }
}

/** A person types in a space. */
export function noteTyping(roomId: string, personId: string, name: string) {
  typing.now = Date.now();
  typing.map = addTyper(typing.map, roomId, personId, name, typing.now);
  timer ??= setInterval(tickTimer, 1000);
}

/** A person sent their message, so the indicator for them ends. */
export function clearTyper(roomId: string, personId: string) {
  typing.map = removeTyper(typing.map, roomId, personId);
}

/** The text under the message list of a space. Empty when nobody types. */
export function typingLine(roomId: string): string {
  return typingText(typerNames(typing.map, roomId, typing.now));
}
