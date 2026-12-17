// Mock of the export commands for demo mode. Same shape as ../api/export.ts.
// The browser has no save dialog. The mock starts a download instead.
import type { ExportApi } from "../api/export";
import { timelineOf, view, delay } from "./core";

export const exportMock: ExportApi = {
  exportMessages: async (roomId) => delay(timelineOf(roomId, true).map(view), 150),
  saveTextFile: async (suggestedName, content) => {
    const url = URL.createObjectURL(new Blob([content], { type: "text/plain;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = suggestedName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return suggestedName;
  },
};
