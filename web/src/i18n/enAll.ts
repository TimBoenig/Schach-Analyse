// Both dictionaries in one, for code that writes English whatever the page's
// language (video texts, the social CLI) and for tests.
import { EN as APP } from "./en";
import { EN_STUDIO } from "./enStudio";

export const EN: Record<string, string> = { ...APP, ...EN_STUDIO };
