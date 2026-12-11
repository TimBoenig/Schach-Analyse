// Turns slides into JPEGs: Vite serves social/render.html (the app's own
// components), a headless Chromium screenshots each card at 1080 x 1350.
// shortcut: stills only; for Reels/Shorts record the same page per frame (Playwright video or the studio's WebCodecs export).
import { createRequire } from "node:module";
import { join } from "node:path";

import { createServer } from "vite";

import type { Slide } from "./content";

// Playwright is installed by the workflow (and preinstalled in Claude's cloud
// sessions), not a project dependency: the app never needs it.
interface Page {
  goto(url: string): Promise<unknown>;
  waitForFunction(fn: string): Promise<unknown>;
  evaluate<T>(fn: (arg: T) => unknown, arg: T): Promise<unknown>;
  locator(sel: string): { screenshot(o: { type: "jpeg"; quality: number }): Promise<Buffer> };
}
interface Browser {
  newPage(o: { viewport: { width: number; height: number }; deviceScaleFactor: number }): Promise<Page>;
  close(): Promise<void>;
}

export interface Renderer {
  render(slide: Slide): Promise<Buffer>;
  close(): Promise<void>;
}

export async function startRenderer(): Promise<Renderer> {
  const root = join(__dirname, "..");
  const server = await createServer({ root, configFile: join(root, "vite.config.ts"), server: { port: 0, host: "127.0.0.1" }, logLevel: "error" });
  await server.listen();
  const url = server.resolvedUrls?.local[0];
  if (!url) throw new Error("vite server has no address");
  const { chromium } = createRequire(__filename)("playwright") as { chromium: { launch(): Promise<Browser> } };
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1080, height: 1350 }, deviceScaleFactor: 1 });
  await page.goto(`${url}social/render.html`);
  await page.waitForFunction("typeof window.renderSlide === 'function'");
  return {
    async render(slide) {
      await page.evaluate((s: Slide) => (window as unknown as { renderSlide(s: Slide): Promise<void> }).renderSlide(s), slide);
      // JPEG: Instagram takes nothing else, and Bluesky caps pictures at 1 MB.
      return page.locator(".sc").screenshot({ type: "jpeg", quality: 90 });
    },
    async close() {
      await browser.close();
      await server.close();
    },
  };
}
