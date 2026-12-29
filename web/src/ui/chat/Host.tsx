// Lucena's chat in the shell. Her button sits in the navigation (Shell.tsx)
// and, on phones, in the page header (Layout.tsx).
import type { ComponentType } from "preact";
import { useEffect, useState } from "preact/hooks";

import { recoverFromChunkError } from "../../app/chunkReload";
import { ErrorBoundary } from "../ErrorBoundary";
import { setChatOpen, subscribeChat } from "./store";

type ChatView = ComponentType<{ onClose: () => void }>;
let chatView: ChatView | null = null;

export function ChatHost() {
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
  if (!open) return null;
  return <ErrorBoundary area="Lucena">{View && <View onClose={() => setChatOpen(false)} />}</ErrorBoundary>;
}
