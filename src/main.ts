import "./lib/legacyStorage";
import { mount } from "svelte";
import App from "./App.svelte";
import "./styles/theme.css";
import { initLocale } from "./lib/i18n.svelte";

if (new URLSearchParams(location.search).has("sdkProbe")) void import("./lib/sdkProbe").then((m) => m.runSdkProbe());

// A popped out space loads the same page with ?popout=<space id>. It shows one space and nothing else.
// The UI language comes from the saved choice or the system before the first render.
initLocale();

const params = new URLSearchParams(location.search);
const popoutId = params.get("popout");
const target = document.getElementById("app")!;
// The small incoming call window loads ?incoming=1. The demo shows its content with ?demo&incoming=window.
if (params.has("incoming")) void import("./IncomingApp.svelte").then((m) => mount(m.default, { target }));
else if (popoutId) void import("./PopoutApp.svelte").then((m) => mount(m.default, { target, props: { roomId: popoutId } }));
else mount(App, { target });
