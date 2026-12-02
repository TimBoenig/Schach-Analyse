// Faces in the player report: the player's and opponents' chess.com pictures
// and the portraits of the famous players, each with a plain fallback.
import { createContext } from "preact";
import { useContext, useState } from "preact/hooks";

import { type Account, useAvatar } from "../../app/avatars";
import { commonsPage, LEGEND_PHOTOS } from "../../domain/profile/legendPhotos";
import { t } from "../../i18n";

/** The player's own account for the whole report. */
export const MeContext = createContext<Account | null>(null);

export const legendSrc = (id: string) => `${import.meta.env.BASE_URL}legends/${id}.webp`;

const initial = (name: string) => (name.trim()[0] ?? "?").toUpperCase();

/** A round picture of an account; the initial when it has none (Lichess, file imports, offline). */
export function Face({ account, name, size = 56, cls = "" }: { account: Account | null | undefined; name: string; size?: number; cls?: string }) {
  const url = useAvatar(account);
  return (
    <span class={`wr-face ${cls}${url ? " photo" : ""}`} style={{ "--s": `${size}px` }} aria-hidden="true">
      {url ? <img src={url} alt="" decoding="async" referrerpolicy="no-referrer" /> : initial(name)}
    </span>
  );
}

/** The player's face, or nothing at all when there is no picture (callers keep their own art then). */
export function useMyPicture(): string | null {
  return useAvatar(useContext(MeContext));
}

/** Portrait of a famous player; a missing file falls back to the initial. */
export function LegendFace({ id, name, size = 120, cls = "" }: { id: string; name: string; size?: number; cls?: string }) {
  const [broken, setBroken] = useState(!LEGEND_PHOTOS[id]);
  return (
    <span class={`wr-face legend ${cls}${broken ? "" : " photo"}`} style={{ "--s": `${size}px` }}>
      {broken ? initial(name) : <img src={legendSrc(id)} alt={name} decoding="async" onError={() => setBroken(true)} />}
    </span>
  );
}

export const licenseName = (l: string) => (l === "PD" ? t("gemeinfrei") : l);

/** Author and licence of a portrait, as its licence asks for. */
export function PhotoCredit({ id }: { id: string }) {
  const p = LEGEND_PHOTOS[id];
  if (!p) return null;
  return (
    <span class="wr-credit">
      {t("Foto: {author}", { author: p.author ?? t("unbekannt") })} ·{" "}
      <a href={commonsPage(p.file)} target="_blank" rel="noopener" onPointerDown={(e) => e.stopPropagation()} onPointerUp={(e) => e.stopPropagation()}>
        {licenseName(p.license)}
      </a>
      {t(", Wikimedia Commons, zugeschnitten")}
    </span>
  );
}
