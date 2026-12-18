import { render } from "preact";
import { App } from "./app.tsx";
import { classifyRegime } from "./lib/layout.ts";
import { client, mode, pad, regime } from "./store.ts";
import "./styles.css";

// Theme from ?theme=day|night|red-night; night by default. There is no in-app switch.
const theme = new URLSearchParams(location.search).get("theme");
document.documentElement.dataset.theme = theme === "day" || theme === "red-night" ? theme : "night";

// Starting modes, decided once. Resizing later never changes a mode.
// A mouse-driven desktop-sized window starts in Ctrl with direct touch; anything else
// starts in View, and touch screens use the trackpad style when switched to Ctrl.
const fine = matchMedia("(pointer: fine)").matches;
regime.value = classifyRegime(innerWidth, innerHeight);
mode.value = fine && regime.value === "desktop" ? "ctrl" : "view";
pad.value = fine ? "direct" : "trackpad";

const root = document.getElementById("app");
if (!root) throw new Error("index.html has no #app element");
render(<App />, root);
client.start();
