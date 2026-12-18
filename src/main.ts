import "./lib/legacyStorage";
import { mount } from "svelte";
import App from "./App.svelte";
import "./styles/theme.css";

if (new URLSearchParams(location.search).has("sdkProbe")) void import("./lib/sdkProbe").then((m) => m.runSdkProbe());

// A popped out space loads the same page with ?popout=<space id>. It shows one space and nothing else.
const popoutId = new URLSearchParams(location.search).get("popout");
const target = document.getElementById("app")!;
if (popoutId) void import("./PopoutApp.svelte").then((m) => mount(m.default, { target, props: { roomId: popoutId } }));
else mount(App, { target });
