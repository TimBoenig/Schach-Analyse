// A chart you can ask: tap a bar and the line below says in plain words what
// it means; with nothing picked the line names the bar that stands out.
import type { ComponentChildren } from "preact";
import { useState } from "preact/hooks";

import type { Readout } from "../../domain/profile";
import { t } from "../../i18n";

export function Readable({ say, children }: { say: (picked: number | null) => Readout | null; children: (picked: number | null, onPick: (i: number) => void) => ComponentChildren }) {
  const [picked, setPicked] = useState<number | null>(null);
  // A bar without data has nothing to say: the line keeps the overall sentence.
  const own = picked !== null ? say(picked) : null;
  const r = own ?? say(null);
  return (
    <>
      {children(own ? picked : null, (i) => setPicked(picked === i ? null : i))}
      {r && (
        <p class={`readout small ${r.tone}`} role="status">
          {r.text}
          {!own && <span class="faint"> {t("Tippe einen Balken an, um mehr zu erfahren.")}</span>}
        </p>
      )}
    </>
  );
}
