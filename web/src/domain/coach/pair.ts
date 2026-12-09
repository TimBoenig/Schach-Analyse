// A coach line in both languages. Coach lines are written as German/English
// pairs right here instead of going through t(): there are several hundred of
// them, they are picked at random, and a pair keeps both versions next to each
// other so neither language falls behind. The i18n scanner skips this folder;
// tests/domain/coachLines.test.ts checks that every pair is complete instead.
export type Pair = readonly [de: string, en: string];

export type Pool = readonly Pair[];

/** Fills {name} placeholders; unknown ones stay visible so a typo is easy to spot. */
export function fillPair(text: string, params?: Record<string, string | number>): string {
  if (!params) return text;
  return text.replace(/\{([A-Za-z0-9_]+)\}/g, (m, k: string) => (k in params ? String(params[k]) : m));
}
