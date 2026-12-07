// Lucena's walk through the four areas, opened from the sidebar at any time.
// The first start (Onboarding.tsx) plays the same stops after the import.
import { useEffect, useState } from "preact/hooks";

import { IconChevron } from "../icons";
import { navigate } from "../router";
import { Illus } from "./Illus";
import { orderStops, stopLine } from "../../domain/coachProfile";
import { useCoachProfile } from "./coachStore";
import { TOUR_STOPS } from "./script";
import { Stage, StagePoint } from "./Stage";
import { markSeen } from "./store";
import { t } from "../../i18n";

export function Tour({ onClose, start = 0 }: { onClose: () => void; start?: number }) {
  const [index, setIndex] = useState(Math.min(Math.max(start, 0), TOUR_STOPS.length - 1));
  // The stops that belong to the player's goals come first.
  const coach = useCoachProfile();
  const stops = orderStops(TOUR_STOPS.map((s) => s.id), coach.goals).map((id) => TOUR_STOPS.find((s) => s.id === id)!);
  const stop = stops[index];
  const mine = stopLine(stop.id, coach);
  const last = index === TOUR_STOPS.length - 1;
  const next = () => (last ? onClose() : setIndex(index + 1));
  // The stop introduced its page, so that page's guide does not open by itself later.
  useEffect(() => markSeen(`page:${stop.guide}`), [stop.id]);
  return (
    <Stage
      steps={TOUR_STOPS.length}
      step={index}
      stepKey={stop.id}
      mood="happy"
      say={stop.say}
      sub={<p>{stop.sub}</p>}
      onBack={index > 0 ? () => setIndex(index - 1) : undefined}
      onNext={next}
      onClose={onClose}
      closeLabel={t("Schließen")}
      actions={
        <>
          <button
            class="btn"
            onClick={() => {
              onClose();
              navigate(stop.go.route);
            }}
          >
            {stop.go.label}
          </button>
          <button class="btn primary" onClick={next}>
            {last ? t("Fertig") : t("Weiter")}
            {!last && <IconChevron />}
          </button>
        </>
      }
    >
      <Illus kind={stop.illus} />
      <div class="stage-points">
        {mine && <StagePoint title={mine.title}>{mine.text}</StagePoint>}
        {stop.points.map((p) => (
          <StagePoint key={p.title} title={p.title}>
            {p.text}
          </StagePoint>
        ))}
      </div>
    </Stage>
  );
}
