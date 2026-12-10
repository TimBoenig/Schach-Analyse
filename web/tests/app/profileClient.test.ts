// A finished profile is kept on the device: the next visit shows it without
// rebuilding, until a game changes.
// The profile worker must never leave a page waiting forever: when its code
// cannot load (a page from before a deploy, a phone that dropped the cached
// file) the waiting requests fail, and the next request starts a fresh worker.
import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Reply = { kind: "ready" } | { kind: "fatal"; error: string } | null;

class FakeWorker {
  static instances: FakeWorker[] = [];
  static next: Reply = { kind: "ready" };
  onmessage: ((e: { data: unknown }) => void) | null = null;
  onerror: ((e: { preventDefault: () => void }) => void) | null = null;
  terminated = false;
  constructor() {
    FakeWorker.instances.push(this);
  }
  static built = 0;
  postMessage(msg: { kind?: string; id?: number }): void {
    const reply = FakeWorker.next;
    if (msg.kind === "lang") {
      if (reply) queueMicrotask(() => this.onmessage?.({ data: reply }));
      return;
    }
    if (reply?.kind === "ready") {
      FakeWorker.built += 1;
      queueMicrotask(() => this.onmessage?.({ data: { id: msg.id, result: { built: true } } }));
    }
  }
  terminate(): void {
    this.terminated = true;
  }
}

const input = (n: number) => ({ games: [{ id: `g${n}`, updated_at: n }] as never, usernames: ["Tim"], format: "All", date: "All", color: "All" });

describe("profile worker client", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    FakeWorker.instances = [];
    FakeWorker.next = { kind: "ready" };
    vi.stubGlobal("Worker", FakeWorker);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("fails waiting requests when the worker's code cannot load, then starts over", async () => {
    const { buildProfileInWorker } = await import("../../src/app/profileClient");
    FakeWorker.next = { kind: "fatal", error: "Failed to fetch dynamically imported module: /assets/profile.worker-old.js" };
    await expect(buildProfileInWorker(input(1))).rejects.toThrow();
    expect(FakeWorker.instances[0].terminated).toBe(true);

    FakeWorker.next = { kind: "ready" };
    await expect(buildProfileInWorker(input(1))).resolves.toEqual({ built: true });
    expect(FakeWorker.instances).toHaveLength(2);
  });

  it("gives up on a worker that never reports ready", async () => {
    const { buildProfileInWorker } = await import("../../src/app/profileClient");
    FakeWorker.next = null;
    const p = buildProfileInWorker(input(2));
    const settled = expect(p).rejects.toThrow();
    // The worker starts once the stored-profile lookup came back empty.
    await vi.waitFor(() => expect(FakeWorker.instances).toHaveLength(1));
    await vi.advanceTimersByTimeAsync(60_000);
    await settled;
    expect(FakeWorker.instances[0].terminated).toBe(true);
  });

  it("reuses the stored profile on the next visit and rebuilds when a game changed", async () => {
    vi.useRealTimers();
    FakeWorker.built = 0;
    const first = await import("../../src/app/profileClient");
    await first.buildProfileInWorker(input(7));
    expect(FakeWorker.built).toBe(1);
    // The store write runs after the result is handed out.
    await new Promise((r) => setTimeout(r, 20));

    vi.resetModules();
    const second = await import("../../src/app/profileClient");
    await expect(second.buildProfileInWorker(input(7))).resolves.toEqual({ built: true });
    expect(FakeWorker.built).toBe(1);

    await second.buildProfileInWorker(input(8));
    expect(FakeWorker.built).toBe(2);
  });
});
