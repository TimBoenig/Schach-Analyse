// Bare entry for the overlay addresses: no app shell, no sync, no update prompts.
// A stream must never reload or ask anything in the middle of a show.
import { render } from "preact";

import { parseHash } from "../router";
import { StreamApp } from "./StreamApp";
import "../styles.css";
import "../nova/tokens.css";
import "./stream.css";

const route = parseHash(location.hash);
const host = document.getElementById("app")!;
host.replaceChildren();
document.documentElement.classList.add("stream-page");
render(<StreamApp scene={route.view === "stream" ? (route.scene ?? "live") : "live"} query={route.view === "stream" ? (route.query ?? "") : ""} />, host);
