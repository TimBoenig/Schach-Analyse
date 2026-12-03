// The studio's "On the beat" controls for an own song: what the analysis heard,
// the one-click fit, cut density, picture kick, loudness-driven effects, where
// the song starts, and a strip of the song with the video's window over it.
import { beatTime, type BeatMap } from "./beatDetect";
import { autoFlight, BEAT_EVERY, MOVE_FLIGHTS, type BeatEvery, type MoveFlight } from "./beatGrid";
import type { StudioVideo } from "./model";
import { Slider, Toggle } from "./studioUi";
import { t } from "../../i18n";

const EVERY_LABEL: Record<BeatEvery, () => string> = {
  1: () => t("Jeder Beat"),
  2: () => t("Jeder 2. Beat"),
  4: () => t("Nur auf die Eins"),
};

/** The whole song as loudness bars, the video's stretch of it lit, drops marked; a tap moves the video's start there. */
const FLIGHT_LABEL: Record<MoveFlight, () => string> = {
  0: () => t("Auto"),
  0.25: () => t("¼ Beat"),
  0.5: () => t("½ Beat"),
  1: () => t("1 Beat"),
  2: () => t("2 Beats"),
};

/** Steps of the fine adjustment of the grid, in milliseconds. */
const NUDGE_MS = 10;

export function SongStrip({ map, start, total, impact, onStart }: { map: BeatMap; start: number; total: number; impact?: number | null; onStart?: (sec: number) => void }) {
  const W = 600;
  const H = 56;
  const dur = Math.max(1, map.duration);
  const x = (sec: number) => (sec / dur) * W;
  const bw = Math.max(0.6, x(60 / map.bpm) - 0.4);
  const pick = (e: MouseEvent) => {
    if (!onStart) return;
    const r = (e.currentTarget as SVGElement).getBoundingClientRect();
    const sec = ((e.clientX - r.left) / r.width) * dur;
    // Snapped to the bar start nearest to the tap, so the video still starts on "the one".
    const bar = (60 / map.bpm) * 4;
    const k = Math.round((sec - beatTime(map, map.bar)) / bar);
    onStart(Math.max(0, Math.min(dur - 1, beatTime(map, map.bar) + k * bar)));
  };
  return (
    <svg class="studio-songstrip" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" onClick={pick} role="img" aria-label={t("Song mit Video-Ausschnitt")}>
      <rect class="win" x={x(start)} y={0} width={Math.max(2, x(Math.min(total, dur - start)))} height={H} rx={3} />
      {map.energy.map((e, i) => {
        const h = Math.max(1, e * (H - 8));
        return <rect key={i} class="bar" x={x(beatTime(map, i))} y={H - h - 2} width={bw} height={h} />;
      })}
      {map.drops.map((d) => (
        <line key={d} class="drop" x1={x(beatTime(map, d))} x2={x(beatTime(map, d))} y1={0} y2={H} />
      ))}
      {impact !== null && impact !== undefined && <line class="key" x1={x(start + impact)} x2={x(start + impact)} y1={0} y2={H} />}
    </svg>
  );
}

export function BeatPanel(p: {
  video: StudioVideo;
  total: number;
  /** Video second of the key move, for the marker on the strip. */
  impact: number | null;
  analysing: boolean;
  note: string;
  onVideo: (patch: Partial<StudioVideo>) => void;
  onAnalyse: () => void;
  onFit: () => void;
  onRetime: (f: 0.5 | 2) => void;
  onShiftBar: () => void;
  onNudge: (ms: number) => void;
}) {
  const v = p.video;
  const map = v.beatMap;
  const beat = map ? 60 / map.bpm : 0.5;
  const nudge = (beats: number) => map && p.onVideo({ musicStart: Math.round(Math.max(0, Math.min(map.duration - 1, v.musicStart + beats * beat)) * 1000) / 1000 });
  const songLeft = map ? map.duration - v.musicStart : 0;
  // What "auto" flies at this tempo (the studio's move speed, see timeline.ts), so the chip can say it.
  const autoBeats = autoFlight(beat, 0.85 / Math.max(0.3, v.tempo * Math.max(0.3, v.speed || 1)));
  const flightSec = (v.moveFlight || autoBeats) * beat;
  return (
    <div class="studio-beat">
      <h4 class="studio-sub">{t("Auf den Beat")}</h4>
      {!map ? (
        <>
          <p class="studio-hint">{t("Das Studio hört sich deinen Song an: Tempo, Beats, Takte, Lautstärke und Drops. Danach schneidet es das Edit darauf.")}</p>
          <button class="btn primary" onClick={p.onAnalyse} disabled={p.analysing}>
            {p.analysing ? t("Song wird angehört …") : t("Beat erkennen")}
          </button>
        </>
      ) : (
        <>
          <p class="studio-hint">
            {t("{bpm} BPM, erkannte Drops: {drops}.", { bpm: Math.round(map.bpm), drops: map.drops.length })}
            {map.confidence < 0.35 ? ` ${t("Der Beat ist schwer zu hören, prüf das Tempo unten.")}` : ""}
          </p>
          <button class="btn primary" onClick={p.onFit} disabled={p.analysing}>
            {t("Edit auf den Song schneiden")}
          </button>
          <p class="studio-hint">{t("Schnitte, Züge, Kamerawinkel und Untertitel fallen auf den Beat, der Schlüsselzug landet auf dem Drop.")}</p>
          <SongStrip map={map} start={v.musicStart} total={p.total} impact={p.impact} onStart={(musicStart) => p.onVideo({ musicStart })} />
          <div class="studio-speed wrap">
            <button class="btn ghost small" onClick={() => nudge(-4)}>{t("− 1 Takt")}</button>
            <button class="btn ghost small" onClick={() => nudge(-1)}>{t("− 1 Beat")}</button>
            <button class="btn ghost small" onClick={() => nudge(1)}>{t("+ 1 Beat")}</button>
            <button class="btn ghost small" onClick={() => nudge(4)}>{t("+ 1 Takt")}</button>
          </div>
          <p class="studio-hint">{t("Song-Start bei {s} s. Tipp auf den Streifen, um das Video an einer anderen Stelle des Songs beginnen zu lassen.", { s: v.musicStart.toFixed(2) })}</p>
          {v.beatSync && songLeft < p.total - 0.05 && <p class="studio-warn">{t("Der Song endet vor dem Video. Leg den Start früher oder kürze das Edit.")}</p>}
          <Toggle label={t("Schnitte auf den Beat")} checked={v.beatSync} onChange={(beatSync) => p.onVideo({ beatSync })} />
          {v.beatSync && (
            <>
              <div class="studio-speed wrap">
                {BEAT_EVERY.map((e) => (
                  <button key={e} class={v.beatEvery === e ? "on" : ""} onClick={() => p.onVideo({ beatEvery: e })}>
                    {EVERY_LABEL[e]()}
                  </button>
                ))}
              </div>
              <Slider label={t("Beat-Puls im Bild")} value={v.beatPulse} min={0} max={1} step={0.05} unit="" onChange={(beatPulse) => p.onVideo({ beatPulse })} />
              <Toggle label={t("Effekte folgen der Lautstärke")} checked={v.beatEnergy} onChange={(beatEnergy) => p.onVideo({ beatEnergy })} />
              <Toggle label={t("Züge landen auf dem Beat")} checked={v.beatMoves} onChange={(beatMoves) => p.onVideo({ beatMoves })} />
              {v.beatMoves && (
                <>
                  <p class="studio-hint">{t("Die Figur hebt so ab, dass sie genau auf dem Beat aufs Feld knallt. Die Flugzeit zählt in Beats, also wird der Zug bei schnellen Songs schneller.")}</p>
                  <span class="studio-label">{t("Flugzeit der Figur")}</span>
                  <div class="studio-speed wrap">
                    {MOVE_FLIGHTS.map((f) => (
                      <button key={f} class={v.moveFlight === f ? "on" : ""} onClick={() => p.onVideo({ moveFlight: f })}>
                        {f === 0 ? `${FLIGHT_LABEL[0]()} (${FLIGHT_LABEL[autoBeats as MoveFlight]()})` : FLIGHT_LABEL[f]()}
                      </button>
                    ))}
                  </div>
                  <p class="studio-hint">{t("Eine Figur fliegt {s} s.", { s: flightSec.toFixed(2) })}</p>
                  <Toggle label={t("Jeder Beat ein Zug")} checked={v.movePerBeat} onChange={(movePerBeat) => p.onVideo({ movePerBeat })} />
                  <p class="studio-hint">{v.movePerBeat ? t("Auf jedem Beat landet eine Figur, eine nach der anderen. Jede Szene ist so lang, wie ihre Züge brauchen, das Video wird schnell und sauber.") : t("Aus: Züge landen nur auf den Beats unten, harte Schläge bevorzugt.")}</p>
                  {!v.movePerBeat && (
                    <>
                      <span class="studio-label">{t("Züge landen auf")}</span>
                      <div class="studio-speed wrap">
                        {BEAT_EVERY.map((e) => (
                          <button key={e} class={v.moveEvery === e ? "on" : ""} onClick={() => p.onVideo({ moveEvery: e })}>
                            {EVERY_LABEL[e]()}
                          </button>
                        ))}
                      </div>
                    </>
                  )}
                </>
              )}
            </>
          )}
          <details class="studio-beat-fix">
            <summary>{t("Tempo stimmt nicht?")}</summary>
            <div class="studio-speed wrap">
              <button class="btn ghost small" onClick={() => p.onRetime(0.5)}>{t("Halbes Tempo")}</button>
              <button class="btn ghost small" onClick={() => p.onRetime(2)}>{t("Doppeltes Tempo")}</button>
              <button class="btn ghost small" onClick={p.onShiftBar}>{t("Eins einen Beat weiter")}</button>
              <button class="btn ghost small" onClick={p.onAnalyse} disabled={p.analysing}>{t("Neu anhören")}</button>
            </div>
            <p class="studio-hint">{t("Schnitte kommen einen Tick zu früh oder zu spät? Schieb das Raster in kleinen Schritten.")}</p>
            <div class="studio-speed wrap">
              <button class="btn ghost small" onClick={() => p.onNudge(-NUDGE_MS)}>{t("Beat früher")}</button>
              <button class="btn ghost small" onClick={() => p.onNudge(NUDGE_MS)}>{t("Beat später")}</button>
              <span class="studio-hint">{t("Verschoben: {ms} ms", { ms: (map.nudge ?? 0) > 0 ? `+${map.nudge}` : String(map.nudge ?? 0) })}</span>
            </div>
          </details>
        </>
      )}
      {p.note && <p class="studio-hint">{p.note}</p>}
    </div>
  );
}
