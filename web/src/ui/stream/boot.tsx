// Bare entry for the overlay addresses: no app shell, no sync, no update prompts.
// A stream must never reload or ask anything in the middle of a show.
import { render } from "preact";

import { parseHash } from "../router";
import { StreamApp } from "./StreamApp";
import { ChatEnd } from "./chatEnd";
import { ChatInput, ChatPlay } from "./chatplay";
import "../styles.css";
import "../nova/tokens.css";
import "./stream.css";

const route = parseHash(location.hash);
const scene = route.view === "stream" ? (route.scene ?? "live") : "live";
const query = route.view === "stream" ? (route.query ?? "") : "";
const host = document.getElementById("app")!;
host.replaceChildren();
document.documentElement.classList.add("stream-page");
render(scene === "chatplay" ? <ChatPlay query={query} /> : scene === "chatplay-input" ? <ChatInput query={query} /> : scene === "chatplay-end" ? <ChatEnd query={query} /> : <StreamApp scene={scene} query={query} />, host);
