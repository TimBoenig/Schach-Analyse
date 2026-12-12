// Lucena's chat in the shell: the floating button on phones (tablets and
// desktops have her button in the rail) and the chat itself once it is open.
import type { ComponentType } from "preact";
import { useEffect, useState } from "preact/hooks";

import { recoverFromChunkError } from "../../app/chunkReload";
import { t } from "../../i18n";
import { ErrorBoundary } from "../ErrorBoundary";
import type { Route } from "../router";
import { setChatOpen, subscribeChat } from "./store";

type ChatView = ComponentType<{ onClose: () => void }>;
let chatView: ChatView | null = null;

/** Pages where the floating button would sit on a board or on a page's own bottom bar. */
const FAB_VIEWS: readonly Route["view"][] = ["home", "games", "profile", "development", "insights", "openings", "moves", "players", "trophies"];

export function ChatHost({ view }: { view: Route["view"] }) {
  const [open, setOpen] = useState(false);
  const [View, setView] = useState<ChatView | null>(() => chatView);
  useEffect(() => subscribeChat(setOpen), []);
  // The chat's code (answers, profile hooks) is only fetched when she is first asked.
  useEffect(() => {
    if (!open || View) return;
    let alive = true;
    import("./LucenaChat").then(
      (m) => {
        chatView = m.LucenaChat;
        if (alive) setView(() => m.LucenaChat);
      },
      (e) => {
        setChatOpen(false);
        recoverFromChunkError(e);
      },
    );
    return () => {
      alive = false;
    };
  }, [open, View]);
  if (!open)
    return FAB_VIEWS.includes(view) ? (
      <button class="chat-fab" onClick={() => setChatOpen(true)} aria-label={t("Lucena fragen")} title={t("Lucena fragen")}>
        <span class="orb-mini big" aria-hidden="true" />
      </button>
    ) : null;
  return <ErrorBoundary area="Lucena">{View && <View onClose={() => setChatOpen(false)} />}</ErrorBoundary>;
}
