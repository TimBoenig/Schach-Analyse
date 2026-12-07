// "Meine Ziele": Lucena's three questions again, opened from the start page
// when the player wants to change a name, a goal or the training time.
import { useEffect, useState } from "preact/hooks";

import { cleanName, EMPTY_COACH_PROFILE } from "../../domain/coachProfile";
import { loadCoachProfile, saveCoachProfile } from "./coachStore";
import { type AskKind, AskStage } from "./Questions";
import { t } from "../../i18n";

const ORDER: AskKind[] = ["goal", "time", "call"];

export function GoalsShow({ onClose }: { onClose: () => void }) {
  const [profile, setProfile] = useState(EMPTY_COACH_PROFILE);
  const [ready, setReady] = useState(false);
  const [index, setIndex] = useState(0);
  useEffect(() => {
    void loadCoachProfile().then((p) => {
      setProfile(p);
      setReady(true);
    });
  }, []);
  if (!ready) return null;
  const last = index === ORDER.length - 1;
  const finish = () => {
    void saveCoachProfile({ ...profile, name: cleanName(profile.name) });
    onClose();
  };
  const next = () => (last ? finish() : setIndex(index + 1));
  return (
    <AskStage
      kind={ORDER[index]}
      profile={profile}
      onChange={setProfile}
      frame={{ steps: ORDER.length, step: index, stepKey: `goals-${index}`, onBack: index > 0 ? () => setIndex(index - 1) : undefined, onNext: next, onClose: finish, closeLabel: t("Schließen") }}
      onNext={next}
      nextLabel={last ? t("Fertig") : t("Weiter")}
    />
  );
}
