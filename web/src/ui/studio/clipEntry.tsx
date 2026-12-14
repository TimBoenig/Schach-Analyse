// The door to the clip maker on the analysis page. Tiny on purpose: the maker
// (3D board, encoder, studio styles) is a separate chunk, loaded on the first tap.
import type { FunctionComponent } from "preact";
import { useEffect, useState } from "preact/hooks";

import { loadStudioDict, t } from "../../i18n";
import type { StoredGame } from "../../domain/types";
import { studioUnlocked } from "./access";
import type { Side } from "./model";

/** Whether every visitor gets the clip maker, or only devices with the studio unlocked. */
const CLIPS_FOR_ALL = true;

export const clipsAvailable = () => CLIPS_FOR_ALL || studioUnlocked();

type Maker = FunctionComponent<{ game: StoredGame; side: Side | null; onClose: () => void }>;
let chunk: Promise<Maker> | null = null;
// English texts of this area come first: its modules build label tables with t() when they load.
const load = () => (chunk ??= loadStudioDict().then(() => Promise.all([import("./ClipMaker"), import("./studio.css")]).then(([m]) => m.ClipMaker)));

export function ClipLauncher({ game, side, onClose }: { game: StoredGame; side: Side | null; onClose: () => void }) {
  const [Maker, setMaker] = useState<Maker | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    load()
      .then((m) => setMaker(() => m))
      .catch(() => setFailed(true));
  }, []);
  if (failed) {
    return (
      <div class="clip-loading" onClick={onClose}>
        {t("Der Clip-Editor konnte nicht geladen werden. Bist du offline?")}
      </div>
    );
  }
  return Maker ? <Maker game={game} side={side} onClose={onClose} /> : <div class="clip-loading">{t("Clip-Editor lädt …")}</div>;
}
