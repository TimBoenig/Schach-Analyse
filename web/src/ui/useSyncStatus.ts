import { useEffect, useState } from "preact/hooks";

import type { SyncStatus } from "../storage/sync";
import { subscribeLater } from "./lazyView";

// Own file so the sidebar does not pull the whole account page into the first load.
export function useSyncStatus(): SyncStatus {
  const [s, setS] = useState<SyncStatus>({ phase: "off", email: null, lastAt: 0, error: null });
  useEffect(() => subscribeLater(import("../storage/sync").then((m) => m.subscribeSyncStatus), setS), []);
  return s;
}
