// Demo data of the incoming call window. ?demo&incoming=window shows the window content alone.
import type { IncomingPayload } from "../calls/incomingWindow";

export function demoIncoming(): IncomingPayload {
  return { id: 1, callerName: "Priya Nair", avatar: null, avatarId: "r-2", theme: "system", palette: "copper", transparency: "full" };
}
