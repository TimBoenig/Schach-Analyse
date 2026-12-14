// Which source files the app can load without the studio dictionary: everything
// reachable from main.tsx, except the code behind the studio/admin loaders
// (dynamic imports issued from ui/studio and ui/admin, which load EN_STUDIO first).
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";

const SRC = join(__dirname, "..", "..", "src");
const STATIC = /^\s*(?:import|export)\s+(?!type\b)[^;]*?from\s+"(\.[^"]+)"/gm;
const DYNAMIC = /(?:import\(|new URL\()\s*"(\.[^"]+)"/g;

function resolve(from: string, spec: string): string | null {
  const b = join(dirname(from), spec);
  for (const c of [b, `${b}.ts`, `${b}.tsx`, join(b, "index.ts"), join(b, "index.tsx")]) if (/\.tsx?$/.test(c) && existsSync(c)) return c;
  return null;
}

/** Paths relative to src/, like the i18n scan reports them. */
export function appFiles(): Set<string> {
  const seen = new Set<string>();
  const queue = [join(SRC, "main.tsx")];
  while (queue.length) {
    const f = queue.pop()!;
    if (seen.has(f)) continue;
    seen.add(f);
    const s = readFileSync(f, "utf8");
    const behindLoader = /^ui\/(studio|admin)\//.test(relative(SRC, f));
    for (const m of s.matchAll(STATIC)) queue.push(resolve(f, m[1]) ?? "");
    if (!behindLoader) for (const m of s.matchAll(DYNAMIC)) queue.push(resolve(f, m[1]) ?? "");
    queue.splice(0, queue.length, ...queue.filter(Boolean));
  }
  return new Set([...seen].map((f) => relative(SRC, f)));
}
