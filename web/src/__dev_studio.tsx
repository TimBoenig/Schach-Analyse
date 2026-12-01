import { render } from "preact";
import { StudioView } from "./ui/studio/StudioView";
import "./ui/studio/studio.css";
export function mount() {
  const host = document.createElement("div");
  host.style.cssText = "position:fixed;inset:0;z-index:9999;background:#0b0c10;overflow:auto";
  document.body.appendChild(host);
  render(<StudioView />, host);
}
