// Lucena explains one page, fullscreen: what it shows, how to read it and
// what to do with it. It opens by itself on the first visit and again from
// the "Erklären" button in the page header.
import { IconInfo } from "../icons";
import { useContext, useEffect, useState } from "preact/hooks";

import { IconChevron } from "../icons";
import { ShellContext } from "../Layout";
import { type GuideId, PAGE_GUIDES } from "./guides";
import { Illus } from "./Illus";
import { Stage, StagePoint } from "./Stage";
import { hydrateSeen } from "./seenSync";
import { autoFree, currentShow, markSeen, openStage, takeAuto, wasSeen } from "./store";
import { t } from "../../i18n";

const seenId = (id: GuideId) => `page:${id}`;

export function PageGuide({ id, onClose }: { id: GuideId; onClose: () => void }) {
  const guide = PAGE_GUIDES[id];
  const [index, setIndex] = useState(0);
  const step = guide.steps[index];
  const last = index === guide.steps.length - 1;
  const close = () => {
    markSeen(seenId(id));
    onClose();
  };
  const next = () => (last ? close() : setIndex(index + 1));
  // Counted as seen as soon as it opens: a reload or a jump away mid-guide must not bring it back.
  useEffect(() => markSeen(seenId(id)), [id]);
  return (
    <Stage
      steps={guide.steps.length}
      step={index}
      stepKey={`${id}-${index}`}
      kicker={t("Lucena · {title}", { title: guide.title })}
      mood={step.mood ?? "happy"}
      layout={step.illus || step.points ? "split" : "center"}
      say={step.say}
      sub={<p>{step.sub}</p>}
      onBack={index > 0 ? () => setIndex(index - 1) : undefined}
      onNext={next}
      onClose={close}
      closeLabel={t("Schließen")}
      actions={
        <button class="btn primary" onClick={next}>
          {last ? t("Alles klar") : t("Weiter")}
          {!last && <IconChevron />}
        </button>
      }
    >
      {(step.illus || step.points) && (
        <>
          {step.illus && <Illus kind={step.illus} />}
          {step.points && (
            <div class="stage-points">
              {step.points.map((p) => (
                <StagePoint key={p.title} title={p.title}>
                  {p.text}
                </StagePoint>
              ))}
            </div>
          )}
        </>
      )}
    </Stage>
  );
}

/**
 * Opens the page's guide once, on the first visit with something to show,
 * and only if Lucena has not opened anything by herself in this visit yet.
 * `ready` stays false while the page is empty or loading: an explanation of
 * charts that are not there yet would only confuse.
 */
export function usePageGuide(id: GuideId, ready: boolean): void {
  // A hidden page that finishes loading must not explain itself over another one.
  const { active } = useContext(ShellContext);
  useEffect(() => {
    if (!ready || !active || wasSeen(seenId(id)) || currentShow() || !autoFree()) return;
    let alive = true;
    // A moment to see the page first; the guide then explains what is there.
    const tk = window.setTimeout(() => {
      // Read on another device? The synced settings may know by now.
      void hydrateSeen().then(() => {
        if (!alive || currentShow() || wasSeen(seenId(id)) || !takeAuto()) return;
        openStage({ kind: "page", subject: id });
      });
    }, 700);
    return () => {
      alive = false;
      window.clearTimeout(tk);
    };
  }, [id, ready, active]);
}

/** The button in a page header that brings the explanation back. */
export function GuideButton({ id }: { id: GuideId }) {
  return (
    <button class="btn ghost guide-btn" onClick={() => openStage({ kind: "page", subject: id })} title={t("Lucena erklärt dir diese Seite")}>
      <IconInfo />
      <span class="guide-btn-text">{t("Erklären")}</span>
    </button>
  );
}
