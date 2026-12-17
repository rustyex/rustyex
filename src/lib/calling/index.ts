// Entry points of the calling area. The registry and App import from here.
export { default as CallingView } from "./CallingView.svelte";
export { calling, callingAvailable, initCalling, stopCalling, prepareDial } from "./service.svelte";
export { hasCallingLicense, type PersonLicenseInfo } from "./model";
export { telLink, normalizeNumber } from "./tel";
