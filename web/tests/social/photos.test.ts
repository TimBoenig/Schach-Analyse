import { describe, expect, it } from "vitest";

import { eventTerms, findPhoto, parseCommons } from "../../social/photos";

const page = (title: string, licence: string, o: { mime?: string; width?: number } = {}) => ({
  title,
  imageinfo: [{ thumburl: `https://upload.wikimedia.org/${title}`, descriptionurl: `https://commons.wikimedia.org/wiki/${title}`, mime: o.mime ?? "image/jpeg", width: o.width ?? 4000, height: 3000, extmetadata: { LicenseShortName: { value: licence }, Artist: { value: '<a href="x">Jane &amp; Co</a>' } } }],
});
const answer = (...pages: ReturnType<typeof page>[]) => JSON.stringify({ query: { pages: Object.fromEntries(pages.map((p, i) => [i, p])) } });

describe("news photos", () => {
  it("keeps only free, big photos and builds the credit", () => {
    const list = parseCommons(JSON.parse(answer(page("File:A.jpg", "CC BY-SA 4.0"), page("File:B.jpg", "CC BY-NC 2.0"), page("File:C.jpg", "Fair use"), page("File:D.svg", "CC0", { mime: "image/svg+xml" }), page("File:E.jpg", "CC0", { width: 500 }), page("File:F.jpg", "Public domain"))));
    expect(list.map((p) => p.page.split("/").pop())).toEqual(["File:A.jpg", "File:F.jpg"]);
    expect(list[0].credit).toBe("Photo: Jane & Co, CC BY-SA 4.0, Wikimedia Commons");
  });
  it("search terms: tournament of a broadcast, names of a headline", () => {
    expect(eventTerms("Live on Lichess: Tata Steel Chess 2027, Round 5")).toEqual(["Tata", "Steel", "2027"]);
    expect(eventTerms("Gukesh beats Carlsen in Norway")).toEqual(["Gukesh", "Carlsen", "Norway"]);
  });
  it("event photo first, but only when the file name has the name; else stock; else none", async () => {
    const event = answer(page("File:Gukesh at Tata Steel.jpg", "CC BY 4.0"), page("File:Someone else.jpg", "CC0"));
    expect((await findPhoto("Gukesh beats Carlsen", async (u) => (u.includes("Gukesh") ? event : answer())))).toMatchObject({ event: true, page: expect.stringContaining("Gukesh") });
    const wrong = answer(page("File:Someone else.jpg", "CC0"));
    expect(await findPhoto("Gukesh beats Carlsen", async (u) => (u.includes("Gukesh") ? wrong : answer(page("File:Chess pieces.jpg", "CC0"))))).toMatchObject({ event: false });
    expect(await findPhoto("Gukesh beats Carlsen", async () => { throw new Error("down"); })).toBeUndefined();
  });
  it("does not reuse a photo already in the post", async () => {
    const stock = answer(page("File:Chess pieces.jpg", "CC0"));
    expect(await findPhoto("quiet day", async () => stock, ["https://upload.wikimedia.org/File:Chess pieces.jpg"])).toBeUndefined();
  });
});
