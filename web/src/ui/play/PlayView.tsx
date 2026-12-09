import { t } from "../../i18n";

/** Play against bots (work in progress). */
export function PlayView({ bot }: { bot?: string }) {
  return <div data-bot={bot ?? ""}>{t("Spielen")}</div>;
}
