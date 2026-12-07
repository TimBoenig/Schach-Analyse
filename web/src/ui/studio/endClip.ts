// The closing clip: five seconds at the end of any video that show what the site does and send people to it. A bare "free analysis,
// endgameking.com" card asks for a visit and gives no reason; this one first shows the thing (a search that types itself, an
// accuracy ring, a list of typical mistakes, a league table) and only then the address. The statistic cards carry their
// "Example data" tag (offboard.ts): they illustrate how the app presents a number and never claim real figures.
// Pure: builds scenes, tested headless.
import { BRAND_DOMAIN } from "../../brand";
import { t, tr } from "../../i18n";
import { scene, type Scene, type StudioProject } from "./model";

type Lang = "de" | "en";

export const END_CLIP_IDS = ["search", "accuracy", "mistakes", "league"] as const;
export type EndClipId = (typeof END_CLIP_IDS)[number];

/** Seconds the closing clip aims for (the sum of its scenes). */
export const END_CLIP_SECONDS = 5;

export const END_CLIP_LABEL: Record<EndClipId, () => string> = {
  search: () => t("Suchleiste"),
  accuracy: () => t("Genauigkeit"),
  mistakes: () => t("Häufige Fehler"),
  league: () => t("Rangliste"),
};

/** The address card that closes every variant: the reason in a line, the address big. */
const address = (l: Lang, title: string, duration: number): Scene =>
  scene({ card: "outro", title, text: tr(l, "Kostenlos auf *{site}*", { site: BRAND_DOMAIN }), duration, camera: "corner", mood: "wow", transition: "zoom" });

/** The scenes of one closing clip, about END_CLIP_SECONDS long, in the language `l`. */
export function endClipScenes(id: EndClipId, l: Lang): Scene[] {
  switch (id) {
    case "search":
      return [
        scene({ card: "search", title: tr(l, "schach genauigkeit"), options: [tr(l, "wie genau spiele ich"), tr(l, "partie analysieren gratis")], text: `*${BRAND_DOMAIN}*`, duration: 3, mood: "think" }),
        address(l, tr(l, "Finde es in deinen Partien"), 2),
      ];
    case "accuracy":
      return [
        scene({ card: "ring", title: tr(l, "Deine *Genauigkeit*"), label: "74%", text: tr(l, "Jede Partie, Zug für Zug."), options: [tr(l, "+6 diesen Monat")], duration: 2.4, mood: "wow" }),
        address(l, tr(l, "Sieh deine Zahl"), 2.6),
      ];
    case "mistakes":
      return [
        scene({
          card: "bars",
          title: tr(l, "Deine häufigsten *Fehler*"),
          options: [tr(l, "!Gabeln übersehen | 38%"), tr(l, "Figuren einstellen | 27%"), tr(l, "Zu spät rochiert | 19%")],
          duration: 2.6,
          mood: "think",
        }),
        address(l, tr(l, "Finde dein Muster"), 2.4),
      ];
    case "league":
      return [
        scene({ card: "table", title: tr(l, "Wo stehst du?"), options: [tr(l, "Alex | 1640"), tr(l, "Sam | 1585"), tr(l, "Robin | 1530"), tr(l, "> Du | 1510"), tr(l, "Kim | 1475")], duration: 2.5, mood: "wow" }),
        address(l, tr(l, "Klettere in der Liga"), 2.5),
      ];
  }
}

/** The variant a project gets when it is left to chance: always the same for the same project, different between neighbours. */
export function pickEndClip(seed: string): EndClipId {
  const n = [...seed].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 11);
  return END_CLIP_IDS[n % END_CLIP_IDS.length];
}

/** Whether a project already ends on a closing clip (so it is replaced, never stacked). */
export const hasEndClip = (project: StudioProject): boolean => project.scenes.some((s) => s.endClip);

/**
 * The project with a closing clip at its end: an outro card (and any earlier closing clip) is replaced by it. `id` "auto" picks by the
 * project's id. The scenes carry `endClip` so the clip can be swapped or removed later without touching the video before it.
 */
export function withEndClip(project: StudioProject, id: EndClipId | "auto", l: Lang = project.lang ?? "en"): StudioProject {
  const body = removeEndClip(project).scenes;
  let n = body.length;
  while (n > 1 && body[n - 1].card === "outro") n--;
  const picked = id === "auto" ? pickEndClip(project.id) : id;
  const clip = endClipScenes(picked, l).map((s) => ({ ...s, endClip: true }));
  return { ...project, scenes: [...body.slice(0, n), ...clip] };
}

/** The project without its closing clip. */
export function removeEndClip(project: StudioProject): StudioProject {
  return hasEndClip(project) ? { ...project, scenes: project.scenes.filter((s) => !s.endClip) } : project;
}

/** The variant after the one a project has now (so repeated clicks walk through all of them). */
export function nextEndClip(project: StudioProject): EndClipId {
  const now = project.scenes.find((s) => s.endClip);
  const cur = END_CLIP_IDS.findIndex((id) => endClipScenes(id, project.lang ?? "en")[0].card === now?.card);
  return END_CLIP_IDS[(cur + 1) % END_CLIP_IDS.length];
}
