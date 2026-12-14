// The browser extension's link to one finished game: "#/partie/<site>/<user>/<id>" (opened by app/gameLink.ts).

export interface GameLink {
  site: "lichess" | "chesscom";
  user: string;
  id: string;
}

/** Link parts after "partie", checked here because anyone can craft such a link. */
export function parseGameLink([site, user, id]: string[]): GameLink | null {
  if (site !== "lichess" && site !== "chesscom") return null;
  // Both platforms allow only these characters in names, so nothing needs decoding.
  if (!/^[A-Za-z0-9_-]{2,30}$/.test(user ?? "")) return null;
  if (!(site === "lichess" ? /^[A-Za-z0-9]{8}$/ : /^\d{1,15}$/).test(id ?? "")) return null;
  return { site, user, id };
}
