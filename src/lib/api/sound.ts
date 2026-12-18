// Commands of the notification sounds. The mock in ../mock/sound.ts has the same shape.
import { invoke } from "@tauri-apps/api/core";

/** The sounds that the picker offers. */
export interface SoundOptions {
  /** Names of the macOS system sounds. Empty on other systems. */
  system: string[];
  /** Sounds that rustyex makes itself. */
  builtin: { id: string; label: string }[];
  /** True when this system plays the chosen sounds. */
  canPlay: boolean;
}

export const soundApi = {
  /** Lists the system sounds and the built in sounds. */
  soundOptions: () => invoke<SoundOptions>("sound_options"),
  /** Plays a sound once. The text is "system:<name>" or "builtin:<id>". Rejects when it cannot play. */
  previewSound: (sound: string) => invoke<void>("preview_sound", { sound }),
};

export type SoundApi = typeof soundApi;
