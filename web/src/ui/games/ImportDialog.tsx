// Import of games: a Chess.com or Lichess account, or a pasted/uploaded PGN.
import { useEffect, useRef, useState } from "preact/hooks";

import { importPgnText, type ImportResult } from "../../api/import";
import { importAccount } from "../../app/accountImport";
import { parsePgnTextDetailed } from "../../domain/pgn";
import { failedMonthsNote } from "../../domain/quickImport";
import type { GameAnalysis } from "../../domain/types";
import { t } from "../../i18n";
import { gameExists, getSetting, setSetting } from "../../storage/db";
import { storeImported } from "../../storage/rows";

type Source = "chesscom" | "lichess" | "pgn";

export function ImportDialog({ onClose, onImported }: { onClose: () => void; onImported: (ids: string[]) => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const [source, setSource] = useState<Source>("chesscom");
  const [user, setUser] = useState("");
  const [months, setMonths] = useState("3");
  const [count, setCount] = useState("100");
  const [pgn, setPgn] = useState("");
  const [color, setColor] = useState<"" | "white" | "black">("");
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState("");
  const [result, setResult] = useState<ImportResult | null>(null);
  const [error, setError] = useState("");
  const abort = useRef<AbortController | null>(null);

  useEffect(() => {
    ref.current?.showModal();
    // The dialog would put the focus on the first tab; the name is what is missing.
    nameRef.current?.focus();
    void getSetting<Record<string, string>>("import.lastUser", {}).then((u) => setUser(u.chesscom ?? ""));
  }, []);

  const changeSource = async (s: Source) => {
    setSource(s);
    setResult(null);
    setError("");
    if (s !== "pgn") setUser((await getSetting<Record<string, string>>("import.lastUser", {}))[s] ?? "");
  };

  const run = async () => {
    setBusy(true);
    setError("");
    setResult(null);
    abort.current = new AbortController();
    const ids: string[] = [];
    const onBatch = async (games: GameAnalysis[]) => {
      ids.push(...games.map((g) => g.game_id));
      await storeImported(games);
    };
    try {
      let res: ImportResult;
      if (source === "pgn") {
        // A pasted game only shows up under "Meine Partien" once one of its player names is one of mine,
        // so the chosen colour tells us which name that is.
        const names = await getSetting<string[]>("usernames", []);
        const parsed = parsePgnTextDetailed(pgn).games;
        const known = (n: string) => names.some((x) => x.toLowerCase() === n.toLowerCase());
        const mine = new Set<string>();
        if (color) for (const g of parsed) mine.add((color === "white" ? g.metadata.white : g.metadata.black).trim());
        const anyKnown = parsed.some((g) => known(g.metadata.white) || known(g.metadata.black));
        if (!color && !anyKnown && parsed.length) {
          setError(t("Bitte wähle, mit welcher Farbe du gespielt hast, damit die Partie in „Meine Partien“ erscheint."));
          return;
        }
        const fresh = [...mine].filter((n) => n && n !== "?" && !known(n));
        if (fresh.length) await setSetting("usernames", [...names, ...fresh]);
        const batch = await importPgnText(pgn, gameExists, "file");
        await onBatch(batch.games);
        res = batch.result;
      } else {
        const done = await importAccount(source, user, {
          months: months === "all" ? null : Number(months),
          count: Number(count),
          signal: abort.current.signal,
          onProgress: setProgress,
        });
        ids.push(...done.games.map((g) => g.game_id));
        res = done.result;
      }
      setResult(res);
      onImported(ids);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
      setProgress("");
    }
  };

  const ready = !busy && Boolean(source === "pgn" ? pgn.trim() : user.trim());
  const readFile = async (f: File) => setPgn(await f.text());

  return (
    <dialog ref={ref} onClose={onClose}>
      <form
        class="gi-form"
        onSubmit={(e) => {
          e.preventDefault();
          if (ready) void run();
        }}
      >
      <h3>{t("Partien importieren")}</h3>
      <div class="segmented">
        {(
          [
            ["chesscom", "Chess.com"],
            ["lichess", "Lichess"],
            ["pgn", "PGN"],
          ] as const
        ).map(([k, l]) => (
          <button key={k} type="button" class={source === k ? "active" : ""} onClick={() => changeSource(k)} disabled={busy}>
            {l}
          </button>
        ))}
      </div>
      {source !== "pgn" ? (
        <>
          <label class="field">
            <span>{t("Benutzername auf {n}", { n: source === "chesscom" ? "Chess.com" : "Lichess" })}</span>
            <input ref={nameRef} type="text" autocapitalize="off" autocorrect="off" spellcheck={false} value={user} onInput={(e) => setUser(e.currentTarget.value)} />
          </label>
          {source === "chesscom" ? (
            <label class="field">
              <span>{t("Zeitraum")}</span>
              <select value={months} onChange={(e) => setMonths(e.currentTarget.value)}>
                <option value="1">{t("Letzter Monat")}</option>
                <option value="3">{t("Letzte 3 Monate")}</option>
                <option value="6">{t("Letzte 6 Monate")}</option>
                <option value="12">{t("Letztes Jahr")}</option>
                <option value="all">{t("Alle Partien")}</option>
              </select>
            </label>
          ) : (
            <label class="field">
              <span>{t("Anzahl der letzten Partien")}</span>
              <select value={count} onChange={(e) => setCount(e.currentTarget.value)}>
                {["20", "50", "100", "300", "1000"].map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </label>
          )}
        </>
      ) : (
        <>
          <label class="field">
            <span>{t("PGN einfügen (eine oder mehrere Partien)")}</span>
            <textarea value={pgn} onInput={(e) => setPgn(e.currentTarget.value)} placeholder='[Event "..."]' />
          </label>
          <div class="field">
            <span>{t("Mit welcher Farbe hast du gespielt?")}</span>
            <div class="segmented">
              {(
                [
                  ["white", t("Weiß")],
                  ["black", t("Schwarz")],
                ] as const
              ).map(([k, l]) => (
                <button key={k} type="button" class={color === k ? "active" : ""} onClick={() => setColor(color === k ? "" : k)} disabled={busy}>
                  {l}
                </button>
              ))}
            </div>
          </div>
          <label class="btn">
            {t("PGN-Datei wählen")}
            <input
              type="file"
              accept=".pgn,text/plain,application/x-chess-pgn"
              style={{ display: "none" }}
              onChange={(e) => {
                const f = e.currentTarget.files?.[0];
                if (f) void readFile(f);
              }}
            />
          </label>
        </>
      )}
      {progress && <p class="small muted">{progress}</p>}
      {error && <p class="error small" role="alert">{error}</p>}
      {result && (
        <div class="notice" role="status">
          {t("{n} importiert{n2}.{n3}{failedMonthsNote}", { n: result.imported === 1 ? t("1 neue Partie") : t("{imported} neue Partien", { imported: result.imported }), n2: result.already_known ? t(", {already_known} schon vorhanden", { already_known: result.already_known }) : "", n3: result.skipped.length > 0 &&
            t(" {0} in der App noch nicht unterstützt.", { 0: result.skipped.length === 1 ? t("1 Partie (Chess960 oder Variante) wird") : t("{length} Partien (Chess960 oder Varianten) werden", { length: result.skipped.length }) }), failedMonthsNote: failedMonthsNote(result.failed_months) })}
        </div>
      )}
      <div class="row gi-actions">
        {busy ? (
          <button type="button" class="btn" onClick={() => abort.current?.abort()}>
            {t("Abbrechen")}
          </button>
        ) : (
          <button type="button" class="btn" onClick={() => ref.current?.close()}>
            {result ? t("Fertig") : t("Schließen")}
          </button>
        )}
        <button type="submit" class="btn primary" disabled={!ready}>
          {busy ? t("Importiere …") : t("Importieren")}
        </button>
      </div>
      </form>
    </dialog>
  );
}
