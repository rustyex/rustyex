// The mock API of demo mode. It joins the mocks of all areas.
import type { Api } from "../api";
import { sessionMock } from "./session";
import { roomsMock } from "./rooms";
import { messagesMock } from "./messages";
import { readMock } from "./read";
import { peopleMock } from "./people";
import { searchMock } from "./search";
import { filesMock } from "./files";
import { meetingsMock } from "./meetings";
import { reactionsMock } from "./reactions";
import { savedMock } from "./saved";
import { draftsMock } from "./drafts";
import { outboxMock } from "./outbox";
import { forwardMock } from "./forward";
import { cardsMock } from "./cards";
import { prefsMock } from "./prefs";
import { teamsMock } from "./teams";
import { recordingsMock } from "./recordings";
import { settingsMock } from "./settings";
import { syncMock } from "./sync";
import { audioMock } from "./audio";
import { transcribeMock } from "./transcribe";
import { llmMock } from "./llm";
import { sdkMock } from "./sdk";
import { avatarsMock } from "./avatars";
import { exportMock } from "./export";
import { shellMock } from "./shell";
import { windowMock } from "./window";
import { repairMock } from "./repair";
import { calendarMock } from "./calendar";
import { linkPreviewMock } from "./linkpreview";
import { mcpMock } from "./mcp";
import { soundMock } from "./sound";
import { spotlightMock } from "./spotlight";
import { deskMock } from "./desk";
// Side effect. ?demo&large=1 adds the large account for performance tests.
import "./large";

export const mockApi: Api = {
  ...sessionMock,
  ...roomsMock,
  ...messagesMock,
  ...readMock,
  ...peopleMock,
  ...searchMock,
  ...filesMock,
  ...meetingsMock,
  ...reactionsMock,
  ...savedMock,
  ...draftsMock,
  ...outboxMock,
  ...forwardMock,
  ...cardsMock,
  ...prefsMock,
  ...teamsMock,
  ...recordingsMock,
  ...settingsMock,
  ...syncMock,
  ...audioMock,
  ...transcribeMock,
  ...llmMock,
  ...sdkMock,
  ...avatarsMock,
  ...exportMock,
  ...shellMock,
  ...windowMock,
  ...repairMock,
  ...calendarMock,
  ...linkPreviewMock,
  ...mcpMock,
  ...soundMock,
  ...spotlightMock,
  ...deskMock,
};

export { mockOnCoreEvent } from "./events";
