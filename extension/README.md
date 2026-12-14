# EndGameKing browser extension

Manifest V3 extension for Chrome and Firefox. After a game on chess.com or Lichess ends, a small box in the top right corner links to its analysis on endgameking.com (`#/partie/<site>/<user>/<id>`, see `web/src/domain/gameLink.ts`). The analysis itself runs on the site; the extension carries no engine.

Rules it keeps (checked 2026-12-14 against chess.com's Fair Play Policy and Lichess' terms):

- It never reads the page or the board. It only asks the platforms' public APIs (Lichess game export, chess.com Published-Data API) for the user's newest finished game, one request every 45 s while the tab is visible.
- The box shows no evaluation, only result, opponent and a link, and only up to 10 minutes after the game ended.
- No chess.com logos, colours or move-classification glyphs.
- The user's names stay in the browser's extension storage; nothing is sent anywhere else.

## Try it

- Chrome: `chrome://extensions` → Developer mode → "Load unpacked" → this folder.
- Firefox: `about:debugging#/runtime/this-firefox` → "Load Temporary Add-on" → `manifest.json`.

Then open the toolbar icon and enter your names.

## Check and pack

```
node --test extension/lib.test.js
npx web-ext@8 lint --source-dir extension
npx web-ext@8 build --source-dir extension --ignore-files lib.test.js README.md
```

The same zip goes to the Chrome Web Store and to addons.mozilla.org.
