import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const imports = (file: string) => [...readFileSync(new URL(`../../src/ui/${file}`, import.meta.url), "utf8").matchAll(/@import "([^"]+)"/g)].map((m) => m[1]);

// styleSheets.ts adds app.css after frontDoor.css; that changes nothing only while
// frontDoor.css holds the same files in the same order, minus some Nova files.
describe("front door stylesheets", () => {
  it("are app.css with a Nova subset in the same order", () => {
    const app = imports("app.css");
    const door = imports("frontDoor.css");
    expect(door.slice(0, -1)).toEqual(app.slice(0, -1));
    expect([app.at(-1), door.at(-1)]).toEqual(["./nova/index.css", "./nova/landing.css"]);
    const all = imports("nova/index.css");
    const some = imports("nova/landing.css");
    expect(all.filter((f) => some.includes(f))).toEqual(some);
  });
});
