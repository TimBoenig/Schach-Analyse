// Runs on chess.com and lichess.org. It never reads the page or the board: it
// only asks the platform's public API for the user's newest finished game and,
// right after a game ends, shows a small box with a link to its analysis.
"use strict";

(() => {
  const site = location.hostname === "lichess.org" ? "lichess" : "chesscom";
  const POLL_MS = 45 * 1000;
  let boxFor = null;

  async function newestGame(user) {
    const now = Date.now();
    const url = site === "lichess" ? lichessUrl(user) : chesscomUrl(user, now);
    const resp = await fetch(url, { headers: site === "lichess" ? { Accept: "application/x-ndjson" } : {} });
    if (!resp.ok) return null;
    return site === "lichess" ? latestLichess(await resp.text(), user) : latestChesscom(await resp.json(), user);
  }

  function show(game, user) {
    if (boxFor === game.id) return;
    hide();
    boxFor = game.id;
    const tx = texts(navigator.language);
    const host = document.createElement("div");
    host.id = "egk-box-host";
    // A shadow root keeps the page's styles out of the box and the box's out of the page.
    const root = host.attachShadow({ mode: "closed" });
    const style = document.createElement("style");
    style.textContent = `
      .box { position: fixed; top: 16px; right: 16px; z-index: 2147483647; width: 260px; padding: 14px 16px;
        background: #0b0b0c; color: #f4f4f5; border: 1px solid #2a2a2e; border-radius: 14px;
        font: 14px/1.4 system-ui, sans-serif; box-shadow: 0 10px 30px rgba(0,0,0,.45); }
      .top { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
      .title { font-size: 12px; color: #a1a1aa; }
      .close { background: none; border: 0; color: #a1a1aa; font-size: 20px; line-height: 1; cursor: pointer; min-width: 32px; min-height: 32px; }
      .result { margin: 4px 0 12px; font-weight: 600; }
      .open { display: block; text-align: center; padding: 10px; border-radius: 10px; background: #c6ff3d; color: #0b0b0c;
        font-weight: 700; text-decoration: none; }
      .open:focus-visible, .close:focus-visible { outline: 2px solid #c6ff3d; outline-offset: 2px; }`;
    const box = document.createElement("div");
    box.className = "box";
    box.setAttribute("role", "status");
    const top = document.createElement("div");
    top.className = "top";
    const title = document.createElement("span");
    title.className = "title";
    title.textContent = `EndGameKing · ${tx.title}`;
    const close = document.createElement("button");
    close.className = "close";
    close.textContent = "×";
    close.setAttribute("aria-label", tx.close);
    close.addEventListener("click", () => dismiss(game));
    top.append(title, close);
    const result = document.createElement("div");
    result.className = "result";
    result.textContent = `${tx[game.result]} ${tx.vs} ${game.opponent}`;
    const open = document.createElement("a");
    open.className = "open";
    open.href = analysisUrl(game, user);
    open.target = "_blank";
    open.rel = "noopener";
    open.textContent = tx.open;
    open.addEventListener("click", () => dismiss(game));
    box.append(top, result, open);
    root.append(style, box);
    document.documentElement.append(host);
  }

  function hide() {
    document.getElementById("egk-box-host")?.remove();
    boxFor = null;
  }

  function dismiss(game) {
    hide();
    void chrome.storage.local.set({ [`seen.${site}`]: game.id });
  }

  async function check() {
    if (document.hidden) return;
    const names = await chrome.storage.sync.get(site);
    const user = (names[site] || "").trim();
    if (!validName(user)) return hide();
    const seen = (await chrome.storage.local.get(`seen.${site}`))[`seen.${site}`];
    try {
      const game = await newestGame(user);
      if (shouldShow(game, Date.now(), seen)) show(game, user);
      else hide();
    } catch {
      // Offline or the API is busy: try again at the next round.
    }
  }

  void check();
  setInterval(check, POLL_MS);
  document.addEventListener("visibilitychange", () => void check());
})();
