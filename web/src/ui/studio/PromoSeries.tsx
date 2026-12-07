// "Serie": many promo videos in one click. Pick how many and in which languages; every video is a different template, hook,
// colour theme and music style (promoSeries.ts). Exports them one after the other as MP4 files and adds one text file with all
// the post texts, the same way the video plan exports its week.
import { useMemo, useRef, useState } from "preact/hooks";

import { FILE_PREFIX } from "../../brand";
import { t } from "../../i18n";
import { exportProjectFile } from "./batchExport";
import { PROMOS } from "./promo";
import { promoSeries, seriesPool, seriesPosts, type SeriesItem } from "./promoSeries";
import { download } from "./record";
import { Seg } from "./studioUi";
import { compile } from "./timeline";

type Lang = "de" | "en";
type Langs = "en" | "de" | "both";
const COUNTS = [6, 12, 24, 36];

export function PromoSeries() {
  const [count, setCount] = useState(12);
  const [langs, setLangs] = useState<Langs>("en");
  const [busy, setBusy] = useState<{ n: number; k: number } | null>(null);
  const [note, setNote] = useState("");
  const cancel = useRef(false);
  const list: Lang[] = langs === "both" ? ["en", "de"] : [langs];
  const max = useMemo(() => seriesPool(list).length, [langs]);
  const items = useMemo(() => promoSeries(Math.min(count, max), list), [count, langs]);
  const label = (id: string) => PROMOS.find((p) => p.id === id)?.label() ?? id;

  const run = async () => {
    cancel.current = false;
    setNote("");
    const done: SeriesItem[] = [];
    for (const [i, it] of items.entries()) {
      if (cancel.current) break;
      setBusy({ n: i + 1, k: 0 });
      let blob: Blob | null = null;
      try {
        blob = await exportProjectFile(it.project, (k) => setBusy({ n: i + 1, k }), () => cancel.current);
      } catch {
        blob = null;
      }
      if (cancel.current) break;
      if (!blob) {
        setNote(t("Dieser Browser kann die Videos nicht im Schnellverfahren exportieren. Öffne sie einzeln (Bauen › Öffnen) und exportiere dort, am besten in Chrome."));
        break;
      }
      download(blob, it.file);
      done.push(it);
    }
    setBusy(null);
    if (done.length) {
      download(new Blob([seriesPosts(done)], { type: "text/plain" }), `${FILE_PREFIX}-promo-posts.txt`);
      setNote(t("{n} Videos und die Beitragstexte sind heruntergeladen. Der Browser fragt eventuell einmal, ob mehrere Downloads erlaubt sind.", { n: done.length }));
    }
  };

  const seconds = useMemo(() => Math.round(items.reduce((a, it) => a + compile(it.project).total, 0)), [items]);

  return (
    <div class="wz-body pm-series">
      <p class="wz-lead">{t("Viele Werbevideos auf einmal: jedes mit anderer Vorlage, anderem Hook, anderen Farben und anderer Musik. Das Ergebnis sind MP4-Dateien und eine Textdatei mit allen Beitragstexten.")}</p>
      <div class="pm-row">
        <span>{t("Anzahl")}</span>
        <Seg value={count} options={COUNTS.map((c) => [c, String(c)] as [number, string])} onChange={setCount} />
      </div>
      <div class="pm-row">
        <span>{t("Sprache im Video")}</span>
        <Seg
          value={langs}
          options={[
            ["en", t("Englisch")],
            ["de", t("Deutsch")],
            ["both", t("Beide")],
          ]}
          onChange={setLangs}
        />
      </div>
      <p class="pm-meta">{t("{n} Videos, zusammen etwa {s} Sekunden Material.", { n: items.length, s: seconds })}{count > max ? ` ${t("Mehr verschiedene gibt es mit dieser Auswahl nicht.")}` : ""}</p>
      <ol class="pm-series-list">
        {items.map((it) => (
          <li key={it.file} class={busy && busy.n === it.n ? "on" : ""}>
            <strong>{label(it.id)}</strong>
            <span>{it.hook.replace(/[*~]/g, "")}</span>
          </li>
        ))}
      </ol>
      {busy ? (
        <div class="ql-busy">
          <p>{t("Video {n} von {total}", { n: busy.n, total: items.length })}</p>
          <div class="studio-bar">
            <span style={{ width: `${Math.round(busy.k * 100)}%` }} />
          </div>
          <button class="btn ghost" onClick={() => (cancel.current = true)}>
            {t("Abbrechen")}
          </button>
        </div>
      ) : (
        <div class="pm-actions">
          <button class="btn primary" onClick={() => void run()} disabled={!items.length}>
            {t("Alle exportieren")}
          </button>
        </div>
      )}
      {note && <p class="pm-meta">{note}</p>}
    </div>
  );
}
