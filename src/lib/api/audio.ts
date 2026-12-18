// Commands of the audio area. The mock in ../mock/audio.ts has the same shape.
import { invoke } from "@tauri-apps/api/core";

export interface AudioDevice { id: number; name: string; isDefault: boolean }
/** canSwitch is true when rustyex can change the system default devices. Only macOS can. */
export interface AudioDevices { inputs: AudioDevice[]; outputs: AudioDevice[]; canSwitch: boolean }

export const audioApi = {
  listAudioDevices: () => invoke<AudioDevices>("list_audio_devices"),
  setDefaultAudioDevice: (id: number, input: boolean) => invoke<void>("set_default_audio_device", { id, input }),
};

export type AudioApi = typeof audioApi;
