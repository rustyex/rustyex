// Mock of the audio commands for demo mode. Same shape as ../api/audio.ts.
import type { AudioApi } from "../api/audio";
import { isMac } from "../platform";

let input = 1;
let output = 11;
const inputs = [
  { id: 1, name: "MacBook Pro Microphone" },
  { id: 2, name: "External USB Microphone" },
  { id: 3, name: "AirPods Pro" },
];
const outputs = [
  { id: 11, name: "MacBook Pro Speakers" },
  { id: 12, name: "AirPods Pro" },
];

export const audioMock: AudioApi = {
  listAudioDevices: async () => ({
    inputs: inputs.map((d) => ({ ...d, isDefault: d.id === input })),
    outputs: outputs.map((d) => ({ ...d, isDefault: d.id === output })),
    canSwitch: isMac,
  }),
  setDefaultAudioDevice: async (id, isInput) => { if (isInput) input = id; else output = id; },
};
