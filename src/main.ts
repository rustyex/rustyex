import "./lib/legacyStorage";
import { mount } from "svelte";
import App from "./App.svelte";
import "./styles/theme.css";

if (new URLSearchParams(location.search).has("sdkProbe")) void import("./lib/sdkProbe").then((m) => m.runSdkProbe());

export default mount(App, { target: document.getElementById("app")! });
