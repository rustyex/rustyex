// Typed wrappers for the Tauri commands, one file per area.
// In a plain browser (no Tauri) the calls go to the mock in ../mock/.
import { sessionApi } from "./session";
import { roomsApi } from "./rooms";
import { messagesApi } from "./messages";
import { readApi } from "./read";
import { peopleApi } from "./people";
import { searchApi } from "./search";
import { filesApi } from "./files";
import { meetingsApi } from "./meetings";
import { reactionsApi } from "./reactions";
import { savedApi } from "./saved";
import { draftsApi } from "./drafts";
import { outboxApi } from "./outbox";
import { forwardApi } from "./forward";
import { cardsApi } from "./cards";
import { prefsApi } from "./prefs";
import { teamsApi } from "./teams";
import { recordingsApi } from "./recordings";
import { settingsApi } from "./settings";
import { syncApi } from "./sync";
import { audioApi } from "./audio";
import { transcribeApi } from "./transcribe";
import { llmApi } from "./llm";
import { sdkApi } from "./sdk";
import { avatarsApi } from "./avatars";
import { exportApi } from "./export";
import { shellApi } from "./shell";
import { windowApi } from "./window";
import { repairApi } from "./repair";
import { calendarApi } from "./calendar";
import { linkPreviewApi } from "./linkpreview";
import { mcpApi } from "./mcp";
import { soundApi } from "./sound";
import { spotlightApi } from "./spotlight";
import { deskApi } from "./desk";
import { mockApi } from "../mock";
import { isTauri } from "./tauri";

const real = {
  ...sessionApi,
  ...roomsApi,
  ...messagesApi,
  ...readApi,
  ...peopleApi,
  ...searchApi,
  ...filesApi,
  ...meetingsApi,
  ...reactionsApi,
  ...savedApi,
  ...draftsApi,
  ...outboxApi,
  ...forwardApi,
  ...cardsApi,
  ...prefsApi,
  ...teamsApi,
  ...recordingsApi,
  ...settingsApi,
  ...syncApi,
  ...audioApi,
  ...transcribeApi,
  ...llmApi,
  ...sdkApi,
  ...avatarsApi,
  ...exportApi,
  ...shellApi,
  ...windowApi,
  ...repairApi,
  ...calendarApi,
  ...linkPreviewApi,
  ...mcpApi,
  ...soundApi,
  ...spotlightApi,
  ...deskApi,
};

export type Api = typeof real;
export { isTauri };
export { onCoreEvent, onAppAction, type AppAction } from "./events";
export { onTranscribeEvent } from "./transcribe";
export { onLlmEvent } from "./llm";
export { onMcpEvent } from "./mcp";

export const api: Api = isTauri ? real : mockApi;
