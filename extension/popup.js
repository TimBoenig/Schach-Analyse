// Settings: the user's names on chess.com and Lichess (stored only in the browser's extension storage).
"use strict";

const de = navigator.language.toLowerCase().startsWith("de");
const L = de
  ? {
      intro: "Nach jeder Partie zeigt dir die Erweiterung oben rechts einen Link zur Analyse auf endgameking.com.",
      chesscom: "Dein Name auf chess.com",
      lichess: "Dein Name auf Lichess",
      save: "Speichern",
      saved: "Gespeichert.",
      bad: "Bitte prüfe die Namen (2–30 Zeichen: Buchstaben, Ziffern, _ und -).",
      privacy: "Datenschutz",
    }
  : {
      intro: "After each game the extension shows a link to its analysis on endgameking.com in the top right corner.",
      chesscom: "Your chess.com name",
      lichess: "Your Lichess name",
      save: "Save",
      saved: "Saved.",
      bad: "Please check the names (2–30 characters: letters, digits, _ and -).",
      privacy: "Privacy",
    };

for (const [id, key] of [["intro", "intro"], ["l-chesscom", "chesscom"], ["l-lichess", "lichess"], ["save", "save"], ["privacy", "privacy"]]) {
  document.getElementById(id).textContent = L[key];
}

const fields = ["chesscom", "lichess"].map((id) => document.getElementById(id));
chrome.storage.sync.get(["chesscom", "lichess"]).then((v) => fields.forEach((f) => (f.value = v[f.id] || "")));

document.getElementById("form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const status = document.getElementById("status");
  const values = Object.fromEntries(fields.map((f) => [f.id, f.value.trim()]));
  if (Object.values(values).some((v) => v && !validName(v))) {
    status.textContent = L.bad;
    return;
  }
  await chrome.storage.sync.set(values);
  status.textContent = L.saved;
});
