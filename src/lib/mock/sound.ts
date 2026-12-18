// Mock of the sound commands for demo mode. Same shape as ../api/sound.ts.
// A browser has no system sound folder. The mock lists the usual macOS names and plays nothing.
import type { SoundApi } from "../api/sound";

export const soundMock: SoundApi = {
  soundOptions: async () => ({
    system: ["Basso", "Blow", "Bottle", "Frog", "Funk", "Glass", "Hero", "Morse", "Ping", "Pop", "Purr", "Sosumi", "Submarine", "Tink"],
    builtin: [
      { id: "chime", label: "Chime" },
      { id: "pop", label: "Pop" },
      { id: "knock", label: "Knock" },
      { id: "sparkle", label: "Sparkle" },
    ],
    canPlay: false,
  }),
  previewSound: async () => { throw new Error("A browser cannot play these sounds."); },
};
