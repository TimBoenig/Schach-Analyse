// Folders for the sound libraries and their permanent copy in a folder on the computer: folder maths, mirroring uploads, moves
// and deletes to disk, and getting everything back (with tags and favourites) after the browser's copy was wiped.
import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";

import { attachDiskHandle, syncWithDisk } from "../../src/ui/studio/diskSync";
import { allFolders, cleanPath, diskNameFor, freeName, inFolder, renamedFolder, subfolders } from "../../src/ui/studio/libFolders";
import { addSfxFiles, clearSfxLibrary, loadSfxLibrary, moveSfx, removeSfx, renameSfxFolder, sfxAdapter, updateSfx } from "../../src/ui/studio/sfxLibrary";

// ---- a folder on "disk" in memory, with the parts of the File System Access API the studio uses ----
class MemFile {
  constructor(
    readonly name: string,
    public data: Blob,
  ) {}
  readonly kind = "file" as const;
  getFile = async () => new File([this.data], this.name);
  createWritable = async () => {
    const chunks: Blob[] = [];
    return {
      write: async (b: Blob) => void chunks.push(b),
      close: async () => void (this.data = new Blob(chunks)),
    };
  };
}
class MemDir {
  readonly kind = "directory" as const;
  entries = new Map<string, MemDir | MemFile>();
  constructor(readonly name: string) {}
  queryPermission = async () => "granted" as const;
  getDirectoryHandle = async (name: string, o?: { create?: boolean }) => {
    const e = this.entries.get(name);
    if (e instanceof MemDir) return e;
    if (e || !o?.create) throw new Error("NotFound");
    const d = new MemDir(name);
    this.entries.set(name, d);
    return d;
  };
  getFileHandle = async (name: string, o?: { create?: boolean }) => {
    const e = this.entries.get(name);
    if (e instanceof MemFile) return e;
    if (e || !o?.create) throw new Error("NotFound");
    const f = new MemFile(name, new Blob([]));
    this.entries.set(name, f);
    return f;
  };
  removeEntry = async (name: string) => {
    if (!this.entries.delete(name)) throw new Error("NotFound");
  };
  async *values() {
    yield* this.entries.values();
  }
}
/** Every file on the fake disk as "folder/file" paths. */
const tree = (d: MemDir, prefix = ""): string[] => [...d.entries.values()].filter((e) => !e.name.startsWith(".")).flatMap((e) => (e instanceof MemDir ? tree(e, `${prefix}${e.name}/`) : [`${prefix}${e.name}`])).sort();

Object.assign(globalThis, { window: { showDirectoryPicker: () => undefined, dispatchEvent: () => true } });
Object.assign(globalThis, { OfflineAudioContext: class { decodeAudioData = async () => ({ duration: 1 }) } });
const decode = async () => ({ duration: 1 }) as AudioBuffer;
const file = (name: string, rel: string) => Object.assign(new File([new Uint8Array(20)], name, { type: "audio/wav" }), { webkitRelativePath: rel });

describe("folder maths", () => {
  it("cleans paths, counts items below, renames with everything inside, never clashes", () => {
    expect(cleanPath("..//A\\B:x/./ C ")).toBe("A/B_x/C");
    const items = [{ folder: "Pack/Impacts" }, { folder: "Pack" }, { folder: "" }];
    expect(allFolders(items, ["Empty"])).toEqual(["Empty", "Pack", "Pack/Impacts"]);
    expect(subfolders(items, ["Empty"], null).map((f) => [f.name, f.n])).toEqual([["Empty", 0], ["Pack", 2]]);
    expect(subfolders(items, [], "Pack").map((f) => f.name)).toEqual(["Impacts"]);
    expect(inFolder("Pack/Impacts", "Pack")).toBe(true);
    expect(inFolder("Packs", "Pack")).toBe(false);
    expect(renamedFolder("Pack/Impacts", "Pack", "Hits")).toBe("Hits/Impacts");
    expect(freeName(["Pack", "Pack 2"], "", "pack")).toBe("pack 3");
    expect(diskNameFor({ id: "x1", file: "a.wav" }, ["A.wav"])).toBe("x1_a.wav");
  });
});

describe("the library on the computer", () => {
  it("mirrors uploads, moves and deletes, and restores everything after the browser copy was wiped", async () => {
    await clearSfxLibrary();
    const root = new MemDir("Sounds");
    attachDiskHandle(root);

    const res = await addSfxFiles([file("hit_01.wav", "Pack/Impacts/hit_01.wav"), file("whoosh_1.wav", "Pack/whoosh_1.wav")], decode, undefined, undefined, { into: "Mine" });
    expect(res.added.map((s) => s.folder)).toEqual(["Mine/Pack/Impacts", "Mine/Pack"]);
    expect(tree(root)).toEqual(["Soundeffekte/Mine/Pack/Impacts/hit_01.wav", "Soundeffekte/Mine/Pack/whoosh_1.wav"]);

    // Renaming a folder moves its files on disk too.
    await renameSfxFolder("Mine/Pack", "Mine/Best");
    expect(tree(root)).toEqual(["Soundeffekte/Mine/Best/Impacts/hit_01.wav", "Soundeffekte/Mine/Best/whoosh_1.wav"]);
    const [hit] = (await loadSfxLibrary()).filter((s) => s.name === "hit 01");
    await updateSfx({ ...hit, fav: true, tags: ["impact", "mine"] });
    await moveSfx([hit.id], "");
    expect(tree(root)).toContain("Soundeffekte/hit_01.wav");

    // A file dropped into the folder by hand is picked up.
    const manual = await (await root.getDirectoryHandle("Soundeffekte")).getDirectoryHandle("Manual", { create: true });
    (await manual.getFileHandle("zap.wav", { create: true })).data = new Blob([new Uint8Array(5)]);
    const synced = await syncWithDisk(sfxAdapter);
    expect(synced.imported).toBe(1);
    expect((await loadSfxLibrary()).find((s) => s.name === "zap")?.folder).toBe("Manual");

    // The browser's copy is wiped (cleared site data): connecting the folder again brings it all back, tags and favourites included.
    await clearSfxLibrary();
    expect(await loadSfxLibrary()).toEqual([]);
    const back = await syncWithDisk(sfxAdapter);
    expect(back.imported).toBe(3);
    const restored = await loadSfxLibrary();
    expect(restored.map((s) => `${s.folder}|${s.file}`).sort()).toEqual(["Manual|zap.wav", "Mine/Best|whoosh_1.wav", "|hit_01.wav"].sort());
    expect(restored.find((s) => s.file === "hit_01.wav")).toMatchObject({ fav: true, tags: ["impact", "mine"] });

    // Deleting one effect removes its file from the computer too.
    await removeSfx(restored.find((s) => s.file === "zap.wav")!.id);
    expect(tree(root).some((p) => p.endsWith("zap.wav"))).toBe(false);
    await clearSfxLibrary();
    attachDiskHandle(null);
  });
});
