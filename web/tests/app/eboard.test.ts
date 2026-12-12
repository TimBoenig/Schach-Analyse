// Electronic board link: browser hints, error codes, and that a dropped or stuck USB link comes back by itself.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { START_PLACEMENT, encode } from "../../src/domain/eboard/chesslink";
import { boardHint } from "../../src/domain/eboard/support";

const UA = {
  chromeWin: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/148.0 Safari/537.36",
  chromeLinux: "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/148.0 Safari/537.36",
  firefoxWin: "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:151.0) Gecko/20100101 Firefox/151.0",
  firefoxAndroid: "Mozilla/5.0 (Android 15; Mobile; rv:151.0) Gecko/151.0 Firefox/151.0",
  iphone: "Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.0 Mobile/15E148 Safari/604.1",
  safariMac: "Mozilla/5.0 (Macintosh; Intel Mac OS X 15_0) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.0 Safari/605.1.15",
};

describe("boardHint", () => {
  it("names the way out for each browser", () => {
    expect(boardHint(UA.chromeWin, true, true)).toBeNull();
    expect(boardHint(UA.iphone, false, false)).toBe("ios");
    expect(boardHint(UA.iphone, true, false)).toBeNull(); // Bluefy
    expect(boardHint(UA.safariMac, false, false, false, true)).toBe("ios"); // iPad asking for the desktop site
    expect(boardHint(UA.safariMac, false, false)).toBe("none");
    expect(boardHint(UA.chromeWin, false, true, true)).toBe("brave");
    expect(boardHint(UA.chromeLinux, false, true)).toBe("linux");
    expect(boardHint(UA.firefoxWin, false, true)).toBe("firefox-usb");
    expect(boardHint(UA.firefoxWin, false, false)).toBe("firefox-old");
    expect(boardHint(UA.firefoxAndroid, false, false)).toBe("android-other");
  });
});

/** A Millennium board on a USB cable: answers "S" with the start position; the cable can be pulled and writes can hang. */
function fakeBoard() {
  const board = {
    opened: 0,
    written: [] as string[],
    hang: false,
    plugged: true,
    readable: null as ReadableStream<Uint8Array> | null,
    writable: null as WritableStream<Uint8Array> | null,
    ctrl: null as ReadableStreamDefaultController<Uint8Array> | null,
    async open() {
      if (board.readable) throw new DOMException("already open", "InvalidStateError");
      board.opened++;
      board.readable = new ReadableStream({ start: (c) => void (board.ctrl = c) });
      board.writable = new WritableStream({
        write: (bytes: Uint8Array) => {
          if (board.hang) return new Promise<void>(() => undefined);
          const cmd = String.fromCharCode(...bytes.map((b) => b & 0x7f)).slice(0, -2);
          board.written.push(cmd);
          if (cmd === "S") board.ctrl?.enqueue(encode(`s${START_PLACEMENT}`));
        },
      });
    },
    async close() {
      board.readable = board.writable = null;
    },
    getInfo: () => ({ usbVendorId: 0x0403 }),
    addEventListener() {},
    pull() {
      board.plugged = false;
      board.ctrl?.error(new Error("cable pulled"));
      board.readable = board.writable = null;
    },
  };
  const serial = {
    requestPort: async () => board,
    getPorts: async () => (board.plugged ? [board] : []),
    addEventListener() {},
  };
  return { board, serial };
}

describe("USB link", () => {
  let eb: typeof import("../../src/app/eboard");
  let fake: ReturnType<typeof fakeBoard>;

  beforeEach(async () => {
    vi.useFakeTimers();
    vi.resetModules();
    fake = fakeBoard();
    vi.stubGlobal("navigator", { userAgent: UA.chromeWin, serial: fake.serial });
    eb = await import("../../src/app/eboard");
    await eb.connectEboard("usb");
    await vi.advanceTimersByTimeAsync(10);
  });
  afterEach(async () => {
    await eb.disconnectEboard();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("connects and reads the board", () => {
    expect(eb.eboardState().status).toBe("on");
    expect(eb.eboardState().real).not.toBeNull();
  });

  it("comes back after the cable is pulled and plugged in again", async () => {
    fake.board.pull();
    await vi.advanceTimersByTimeAsync(10);
    expect(eb.eboardState().status).toBe("lost");
    await vi.advanceTimersByTimeAsync(4000);
    expect(eb.eboardState().status).toBe("lost"); // still unplugged
    fake.board.plugged = true;
    await vi.advanceTimersByTimeAsync(9000);
    expect(eb.eboardState().status).toBe("on");
    expect(fake.board.opened).toBe(2);
  });

  it("treats a stuck write as a lost link and reopens the port", async () => {
    fake.board.hang = true;
    eb.setBrightness(8);
    await vi.advanceTimersByTimeAsync(4100);
    expect(eb.eboardState().status).toBe("lost");
    fake.board.hang = false;
    await vi.advanceTimersByTimeAsync(3000);
    expect(eb.eboardState().status).toBe("on");
  });

  it("gives up after about a minute, and a retry works later", async () => {
    fake.board.pull();
    await vi.advanceTimersByTimeAsync(70_000);
    expect(eb.eboardState()).toMatchObject({ status: "off", error: "lost" });
    fake.board.plugged = true;
    eb.retryEboard();
    await vi.advanceTimersByTimeAsync(1000);
    expect(eb.eboardState().status).toBe("on");
  });
});

describe("failReason", () => {
  it("turns browser errors into codes the page explains", async () => {
    const { failReason } = await import("../../src/app/eboard");
    expect(failReason(new DOMException("User cancelled the requestDevice() chooser.", "NotFoundError"), "ble")).toBeNull();
    expect(failReason(new DOMException("Bluetooth adapter not available.", "NotFoundError"), "ble")).toBe("bt-off");
    expect(failReason(new DOMException("Web Bluetooth API globally disabled.", "NotFoundError"), "ble")).toBe("blocked");
    expect(failReason(new DOMException("Failed to open serial port.", "NetworkError"), "usb")).toBe("busy");
    expect(failReason(new DOMException("GATT Server is disconnected.", "NetworkError"), "ble")).toBe("range");
  });
});
