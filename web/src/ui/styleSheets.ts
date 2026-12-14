// New visitors land on the front door, which needs half of the app's CSS. The full set loads
// with the first app page or Lucena show (lazyView), or before the shell renders (App).
let app: Promise<unknown> | null = null;
let appReady = false;

export const loadAppStyles = (): Promise<unknown> =>
  (app ??= import("./app.css").then(() => {
    appReady = true;
  }));

export const appStylesReady = (): boolean => appReady;

// Never after the full set: its copies would then come after rules of the full set that override them.
export const loadLandingStyles = (): Promise<unknown> => app ?? import("./frontDoor.css");
