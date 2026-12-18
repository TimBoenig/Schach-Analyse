import preact from "@preact/preset-vite";
import type { Plugin } from "vite";
import { defineConfig } from "vitest/config";
import { VitePWA } from "vite-plugin-pwa";

import { BRAND } from "./src/brand";

// main.tsx imports the app (boot.tsx) only after the page language is known, so
// the browser found out about the app's biggest file only after the entry had
// run: one more round trip before anything shows, which costs most on a phone.
// The links let it download the app and its libraries alongside the entry.
function preloadBoot(): Plugin {
  return {
    name: "preload-boot",
    apply: "build",
    transformIndexHtml: {
      order: "post",
      handler(html, ctx) {
        const bundle = ctx.bundle;
        if (!bundle) return;
        const boot = Object.values(bundle).find((c) => c.type === "chunk" && c.moduleIds.some((id) => id.endsWith("/src/boot.tsx")));
        if (!boot || boot.type !== "chunk") return;
        const js = new Set<string>([boot.fileName]);
        for (const name of boot.imports) js.add(name);
        // The entry and its own preloads are already on the page.
        for (const f of js) if (html.includes(`/${f}"`)) js.delete(f);
        // CSS of the app and of the shared chunks it imports, plus the front door's stylesheets,
        // which boot.tsx asks for first on a new device (src/ui/styleSheets.ts).
        const css = new Set(boot.viteMetadata?.importedCss ?? []);
        for (const name of boot.imports) {
          const c = bundle[name];
          if (c?.type === "chunk") for (const f of c.viteMetadata?.importedCss ?? []) css.add(f);
        }
        const frontDoor = Object.values(bundle).find((c) => c.type === "asset" && c.names.includes("frontDoor.css"));
        if (frontDoor) css.add(frontDoor.fileName);
        return [
          ...[...js].map((f) => ({ tag: "link", attrs: { rel: "modulepreload", crossorigin: true, href: `/${f}` }, injectTo: "head" as const })),
          ...[...css].filter((f) => !html.includes(`/${f}"`)).map((f) => ({ tag: "link", attrs: { rel: "preload", as: "style", crossorigin: true, href: `/${f}` }, injectTo: "head" as const })),
        ];
      },
    },
  };
}

export default defineConfig({
  // The profile worker loads the English texts on demand, which needs a module worker.
  worker: { format: "es" },
  plugins: [
    preact(),
    preloadBoot(),
    VitePWA({
      // "prompt": a new version waits until src/app/appUpdate.ts swaps it in at a
      // safe moment. "autoUpdate" reloaded every open page the moment the new
      // service worker took over, in the middle of an analysis or a video export.
      registerType: "prompt",
      includeAssets: ["icons/*.png", "icons/*.svg", "pieces/*.svg", "badges/*.svg"],
      manifest: {
        name: BRAND,
        short_name: BRAND,
        description: "Partien analysieren, Stärken und Schwächen erkennen, gezielt trainieren – offline auf dem Gerät.",
        lang: "de",
        id: "/",
        categories: ["games", "education", "sports"],
        start_url: "/",
        scope: "/",
        display: "standalone",
        orientation: "any",
        background_color: "#000000",
        theme_color: "#000000",
        icons: [
          { src: "icons/icon-192.png", sizes: "192x192", type: "image/png" },
          { src: "icons/icon-512.png", sizes: "512x512", type: "image/png" },
          { src: "icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
      },
      workbox: {
        // Engine and opening book must be available offline.
        globPatterns: ["**/*.{js,css,html,svg,png,json,wasm,txt,woff2}"],
        // The search pages of opening/ are for visitors from Google, not for the offline app.
        // The studio's speech recognition (27 MB runtime + its chunk, ui/studio/autoCaptions.ts) is fetched by the studio only, never pre-cached.
        globIgnores: ["opening/**", "chess-openings.html", "**/ort-wasm*", "**/transformers.web-*"],
        maximumFileSizeToCacheInBytes: 12 * 1024 * 1024,
        navigateFallback: "/index.html",
        // The static SEO pages (public/*.html, see scripts/build-seo-pages.mjs) are real pages, not app routes.
        navigateFallbackDenylist: [/^\/api\//, /^\/(schachanalyse|schachpartien-analysieren|chess-com-analyse|lichess-analyse|schach-training|schach-endspiel-uebungen|schach-eroeffnungen-analyse|ueber-endgameking|free-chess-game-review|partieanalyse-ohne-limit|chess-openings|opening\/[a-z-]+)$/],
        // The engine's neural network (76 MB) is not downloaded with the app shell
        // but on the first analysis; from then on it is served from this cache,
        // also offline. Its address carries the network's name (see engine/uci.ts).
        runtimeCaching: [
          {
            urlPattern: ({ url }) => /\/caissa\/caissa\.pnn(\.br)?$/.test(url.pathname),
            handler: "CacheFirst",
            options: {
              cacheName: "engine-net",
              expiration: { maxEntries: 2 },
              cacheableResponse: { statuses: [200] },
            },
          },
        ],
      },
    }),
  ],
  build: {
    rollupOptions: {
      output: {
        // Libraries change rarely: separate chunks stay cached across app updates
        // and keep the main bundle small.
        manualChunks: {
          supabase: ["@supabase/supabase-js"],
          chess: ["chess.js"],
          preact: ["preact", "preact/hooks"],
        },
      },
    },
  },
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
  },
});
