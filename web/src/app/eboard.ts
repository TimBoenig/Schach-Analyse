// The connection to an electronic board (Millennium ChessLink: Supreme T2, eONE,
// Exclusive) over Bluetooth LE (Web Bluetooth) or a USB cable (Web Serial). One
// connection for the whole app, so it survives page changes. Pages read the
// state with useEboard() and light squares with showLights().
import {
  CHESSLINK_BLE,
  CHESSLINK_USB_VENDOR,
  Decoder,
  detectOrientation,
  encode,
  hex2,
  ledCommand,
  ledsFor,
  toReal,
  type Orientation,
  type Reply,
} from "../domain/eboard/chesslink";
import { waveLeds } from "../domain/eboard/sync";

// Minimal shapes of Web Bluetooth and Web Serial (not in TypeScript's DOM library yet).
interface BleCharacteristic extends EventTarget {
  value?: DataView;
  properties: { write: boolean; writeWithoutResponse: boolean };
  startNotifications(): Promise<unknown>;
  writeValueWithResponse(v: Uint8Array): Promise<void>;
  writeValueWithoutResponse(v: Uint8Array): Promise<void>;
}
interface BleDevice extends EventTarget {
  name?: string;
  gatt?: {
    connected: boolean;
    connect(): Promise<{ getPrimaryService(uuid: string): Promise<{ getCharacteristic(uuid: string): Promise<BleCharacteristic> }> }>;
    disconnect(): void;
  };
}
interface Bluetooth {
  getAvailability?(): Promise<boolean>;
  requestDevice(options: object): Promise<BleDevice>;
  getDevices?(): Promise<BleDevice[]>;
}
interface SerialPortLike extends EventTarget {
  readable: ReadableStream<Uint8Array> | null;
  writable: WritableStream<Uint8Array> | null;
  open(options: { baudRate: number; dataBits?: number; parity?: string; stopBits?: number }): Promise<void>;
  close(): Promise<void>;
  getInfo(): { usbVendorId?: number };
}
interface Serial extends EventTarget {
  requestPort(options?: { filters?: { usbVendorId: number }[] }): Promise<SerialPortLike>;
  getPorts(): Promise<SerialPortLike[]>;
}

const nav = (): { bluetooth?: Bluetooth; serial?: Serial } => (typeof navigator === "undefined" ? {} : (navigator as unknown as { bluetooth?: Bluetooth; serial?: Serial }));

export type LinkKind = "ble" | "usb";

export interface EboardState {
  status: "off" | "connecting" | "on" | "lost";
  kind: LinkKind | null;
  name: string;
  /** Firmware version, once the board answered. */
  version: string | null;
  /** What the board sees, in FEN order (a8 … h1), "." for empty; null before the first report. */
  real: string | null;
  orientation: Orientation;
  /** True once the orientation was read from the start position (or set by hand). */
  oriented: boolean;
  error: string | null;
}

const ORIENT_KEY = "schach.eboard.orientation";
const KIND_KEY = "schach.eboard.kind";
const BRIGHT_KEY = "schach.eboard.brightness";

const load = (key: string): string | null => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};
const store = (key: string, value: string | null) => {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // Not kept; the next visit asks again.
  }
};

const savedOrientation = Number(load(ORIENT_KEY));
let state: EboardState = {
  status: "off",
  kind: null,
  name: "",
  version: null,
  real: null,
  orientation: ([0, 1, 2, 3].includes(savedOrientation) ? savedOrientation : 0) as Orientation,
  oriented: load(ORIENT_KEY) !== null,
  error: null,
};
let raw: string | null = null;
const subs = new Set<() => void>();

function set(patch: Partial<EboardState>): void {
  state = { ...state, ...patch };
  for (const f of subs) f();
}

export const eboardState = (): EboardState => state;
export function subscribeEboard(f: () => void): () => void {
  subs.add(f);
  return () => subs.delete(f);
}

/** Which ways to connect this browser offers. */
export function eboardSupport(): { ble: boolean; usb: boolean; ios: boolean } {
  const ua = typeof navigator === "undefined" ? "" : navigator.userAgent;
  const ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && typeof document !== "undefined" && "ontouchend" in document);
  return { ble: Boolean(nav().bluetooth), usb: Boolean(nav().serial), ios };
}

// ---- reading -------------------------------------------------------------

const decoder = new Decoder();
let lastReport = 0;

function handle(m: Reply): void {
  if (m.kind === "s" && m.data.length === 64) {
    lastReport = performance.now();
    if (m.data === raw) return;
    raw = m.data;
    const found = detectOrientation(raw);
    if (found !== null && (found !== state.orientation || !state.oriented)) {
      store(ORIENT_KEY, String(found));
      set({ orientation: found, oriented: true, real: toReal(raw, found) });
      showLights(wanted);
    } else set({ real: toReal(raw, state.orientation) });
  } else if (m.kind === "v") {
    set({ version: `${parseInt(m.data.slice(0, 2), 16)}.${parseInt(m.data.slice(2, 4), 16)}` });
  }
}

const onBytes = (bytes: Uint8Array) => {
  for (const m of decoder.push(bytes)) handle(m);
};

/** Turns the board round by hand (when it has never seen the start position). */
export function turnBoard(): void {
  const o = (state.orientation ^ 1) as Orientation;
  store(ORIENT_KEY, String(o));
  set({ orientation: o, oriented: true, real: raw ? toReal(raw, o) : null });
  showLights(wanted);
}

// ---- writing -------------------------------------------------------------

interface Link {
  write(bytes: Uint8Array): Promise<void>;
  close(): Promise<void>;
}

let link: Link | null = null;
let queue: string[] = [];
let leds: string = "X";
let sentLeds: string | null = null;
let busy = false;
let poll: number | null = null;

async function pump(): Promise<void> {
  if (busy || !link) return;
  busy = true;
  try {
    for (;;) {
      const cmd = queue.shift() ?? (leds !== sentLeds ? leds : null);
      if (cmd === null || !link) break;
      // The light frame is sent once; a newer one waiting replaces an older one.
      if (cmd === leds) sentLeds = leds;
      await link.write(encode(cmd));
    }
  } catch {
    lost();
  } finally {
    busy = false;
  }
}

function send(cmd: string): void {
  queue.push(cmd);
  void pump();
}

let effectUntil = 0;
let wanted: Record<string, number> = {};

/** The squares to light now, with a pattern each (see LED in domain/eboard/sync). */
export function showLights(lights: Record<string, number>): void {
  wanted = lights;
  if (performance.now() < effectUntil) return;
  leds = ledCommand(ledsFor(lights, state.orientation));
  void pump();
}

/** A short light show (a raw 81-LED frame) that then gives the board back to the normal lights. */
export function flashLeds(frame: number[], ms: number, slot = 0x10): void {
  if (!link) return;
  effectUntil = performance.now() + ms;
  leds = ledCommand(frame, slot);
  void pump();
  window.setTimeout(() => {
    if (performance.now() >= effectUntil) showLights(wanted);
  }, ms + 20);
}

/** Squares flickering for a moment (a blunder, the winner's king). */
export const flashSquares = (squares: string[], ms: number): void =>
  flashLeds(ledsFor(Object.fromEntries(squares.map((s) => [s, 0xaa])), state.orientation), ms, 0x08);

/** Lights every square once in a wave: shows the lights work and which way the board lies. */
export const testLights = (): void => flashLeds(waveLeds(), 2500);

/** LED brightness 0 (dim) … 15 (full); kept on the board itself. */
export function setBrightness(level: number): void {
  const v = Math.max(0, Math.min(15, Math.round(level)));
  store(BRIGHT_KEY, String(v));
  send(`W04${hex2(v)}`);
}
export const brightness = (): number => {
  const v = Number(load(BRIGHT_KEY));
  return Number.isFinite(v) && load(BRIGHT_KEY) !== null ? v : 15;
};

// ---- connecting ----------------------------------------------------------

function started(kind: LinkKind, name: string, l: Link): void {
  link = l;
  closing = false;
  queue = [];
  sentLeds = null;
  store(KIND_KEY, kind);
  set({ status: "on", kind, name, error: null });
  send("V");
  send("S");
  if (poll === null)
    // Boards set to "report only on request" still answer: ask when nothing came for a while.
    poll = window.setInterval(() => {
      if (link && performance.now() - lastReport > 1500) send("S");
    }, 1000);
}

let bleDevice: BleDevice | null = null;
// After a reconnect the browser may hand out the same characteristic again: listen only once.
const listening = new WeakSet<BleCharacteristic>();
let serialPort: SerialPortLike | null = null;
let closing = false;

function lost(): void {
  if (closing || state.status === "off") return;
  link = null;
  set({ status: "lost" });
  void reconnect();
}

async function reconnect(): Promise<void> {
  for (const wait of [800, 2000, 4000]) {
    await new Promise((r) => window.setTimeout(r, wait));
    if (state.status !== "lost") return;
    try {
      if (state.kind === "ble" && bleDevice) await openBle(bleDevice);
      else if (state.kind === "usb" && serialPort) await openSerial(serialPort);
      return;
    } catch {
      // Next try.
    }
  }
  if (state.status === "lost") set({ status: "off", error: "lost" });
}

async function openBle(device: BleDevice): Promise<void> {
  if (!device.gatt) throw new Error("no gatt");
  const server = await device.gatt.connect();
  const service = await server.getPrimaryService(CHESSLINK_BLE.service);
  const rx = await service.getCharacteristic(CHESSLINK_BLE.notify);
  const tx = await service.getCharacteristic(CHESSLINK_BLE.write);
  if (!listening.has(rx)) {
    listening.add(rx);
    rx.addEventListener("characteristicvaluechanged", (e) => {
      const v = (e.target as BleCharacteristic).value;
      if (v) onBytes(new Uint8Array(v.buffer, v.byteOffset, v.byteLength));
    });
  }
  await rx.startNotifications();
  if (bleDevice !== device) device.addEventListener("gattserverdisconnected", lost);
  bleDevice = device;
  started("ble", device.name || "Bluetooth", {
    // 20 bytes is what every Bluetooth LE link carries in one write (Millennium's own app sends the same pieces).
    async write(bytes) {
      for (let i = 0; i < bytes.length; i += 20) {
        const part = bytes.slice(i, i + 20);
        if (tx.properties.write) await tx.writeValueWithResponse(part);
        else await tx.writeValueWithoutResponse(part);
      }
    },
    async close() {
      device.gatt?.disconnect();
    },
  });
}

async function openSerial(port: SerialPortLike): Promise<void> {
  // 8N1 with our own parity bit is the board's 7O1 on the wire, and a parity error never stops the reader.
  await port.open({ baudRate: 38400, dataBits: 8, parity: "none", stopBits: 1 });
  serialPort = port;
  const reader = port.readable!.getReader();
  started("usb", "USB", {
    async write(bytes) {
      const w = port.writable!.getWriter();
      try {
        await w.write(bytes);
      } finally {
        w.releaseLock();
      }
    },
    async close() {
      await reader.cancel().catch(() => undefined);
      await port.close().catch(() => undefined);
    },
  });
  void (async () => {
    try {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        if (value) onBytes(value);
      }
    } catch {
      // Cable pulled.
    }
    reader.releaseLock();
    lost();
  })();
}

const message = (e: unknown): string | null => {
  // The person closed the picker: no error to show.
  if (e instanceof DOMException && (e.name === "NotFoundError" || e.name === "AbortError")) return null;
  return e instanceof Error ? e.message : String(e);
};

/** Opens the browser's device picker. `all` lists every device, for boards with an unexpected name. */
export async function connectEboard(kind: LinkKind, all = false): Promise<void> {
  await disconnectEboard();
  closing = false;
  set({ status: "connecting", kind, error: null, version: null, real: null });
  raw = null;
  try {
    if (kind === "ble") {
      const bt = nav().bluetooth;
      if (!bt) throw new Error("Web Bluetooth");
      const filters = [{ namePrefix: "MILLENNIUM" }, { services: [CHESSLINK_BLE.service] }];
      await openBle(await bt.requestDevice(all ? { acceptAllDevices: true, optionalServices: [CHESSLINK_BLE.service] } : { filters, optionalServices: [CHESSLINK_BLE.service] }));
    } else {
      const serial = nav().serial;
      if (!serial) throw new Error("Web Serial");
      await openSerial(await serial.requestPort(all ? {} : { filters: [{ usbVendorId: CHESSLINK_USB_VENDOR }] }));
    }
  } catch (e) {
    set({ status: "off", error: message(e) });
  }
}

/** Reconnects without a picker to a board this site was allowed before (USB always, Bluetooth where the browser remembers). */
export async function resumeEboard(): Promise<void> {
  if (state.status !== "off") return;
  const kind = load(KIND_KEY);
  try {
    if (kind === "usb") {
      const port = (await nav().serial?.getPorts())?.find((p) => p.getInfo().usbVendorId === CHESSLINK_USB_VENDOR);
      if (port) {
        set({ status: "connecting", kind: "usb" });
        await openSerial(port);
      }
    } else if (kind === "ble") {
      const device = (await nav().bluetooth?.getDevices?.())?.[0];
      if (device) {
        set({ status: "connecting", kind: "ble" });
        await openBle(device);
      }
    }
  } catch {
    set({ status: "off" });
  }
}

export async function disconnectEboard(): Promise<void> {
  closing = true;
  const l = link;
  link = null;
  if (l) {
    // Dark board before leaving.
    await l.write(encode("X")).catch(() => undefined);
    await l.close().catch(() => undefined);
  }
  if (poll !== null) window.clearInterval(poll);
  poll = null;
  store(KIND_KEY, null);
  set({ status: "off", version: null, real: null });
}
