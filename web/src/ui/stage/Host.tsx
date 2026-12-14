// Draws the show that is currently open on Lucena's stage, above everything
// else in the app.
import type { ComponentType } from "preact";
import { useEffect, useState } from "preact/hooks";

import type { WrappedPeriodKey } from "../../domain/profile/wrapped";

import { ErrorBoundary } from "../ErrorBoundary";
import type { GuideId } from "./guides";
import { closeStage, type Show, subscribeStage } from "./store";
import { lazyView } from "../lazyView";

// Lucena's shows open on a tap, not on the first screen: their code loads on demand (and is preloaded when idle).
const GoalsShow = lazyView(() => import("./Goals").then((m) => m.GoalsShow), null);
const Onboarding = lazyView(() => import("./Onboarding").then((m) => m.Onboarding), null);
// An unknown page id shows nothing (the guide texts load with the show).
const PageGuide = lazyView<{ id: GuideId; onClose: () => void }>(
  () => Promise.all([import("./PageGuide"), import("./guides")]).then(([m, g]) => (p) => (p.id in g.PAGE_GUIDES ? <m.PageGuide {...p} /> : null)),
  null,
);
const ReportStory = lazyView(() => import("./ReportStory").then((m) => m.ReportStory), null);
const Tour = lazyView(() => import("./Tour").then((m) => m.Tour), null);

type WrappedView = ComponentType<{ period: WrappedPeriodKey; onClose: () => void }>;
let wrappedView: WrappedView | null = null;

/** The player report is big and rarely opened, so its code comes in its own chunk. */
function WrappedShow({ period }: { period: WrappedPeriodKey }) {
  const [View, setView] = useState<WrappedView | null>(() => wrappedView);
  useEffect(() => {
    if (View) return;
    let alive = true;
    void import("../wrapped/Wrapped").then((m) => {
      wrappedView = m.Wrapped;
      if (alive) setView(() => m.Wrapped);
    });
    return () => {
      alive = false;
    };
  }, []);
  return View ? <View period={period} onClose={closeStage} /> : <div class="wr wr-boot" aria-hidden="true" />;
}

export function StageHost() {
  const [show, setShow] = useState<Show | null>(null);
  useEffect(() => subscribeStage(setShow), []);
  if (!show) return null;
  const key = `${show.kind}:${show.subject ?? ""}`;
  return (
    <ErrorBoundary area="Lucena" key={key}>
      {show.kind === "onboarding" && <Onboarding onClose={closeStage} prefill={show.prefill} />}
      {show.kind === "goals" && <GoalsShow onClose={closeStage} />}
      {show.kind === "tour" && <Tour onClose={closeStage} start={show.step} />}
      {show.kind === "page" && show.subject && <PageGuide id={show.subject as GuideId} onClose={closeStage} />}
      {show.kind === "report" && show.subject && <ReportStory gameId={show.subject} onClose={closeStage} />}
      {show.kind === "wrapped" && <WrappedShow period={(show.subject as WrappedPeriodKey) ?? "180"} />}
    </ErrorBoundary>
  );
}
