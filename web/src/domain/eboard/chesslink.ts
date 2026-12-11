// The Millennium "ChessLink" protocol, spoken by the Supreme T2, the eONE, the
// Exclusive and the ChessLink module (docs/eboard-chesslink.md). Pure: commands
// in, bytes out; bytes in, replies out. The transports live in app/eboard.ts.

/** Microchip "transparent UART" over Bluetooth LE: the board notifies on one characteristic and is written on the other. */
export const CHESSLINK_BLE = {
  service: "49535343-fe7d-4ae5-8fa9-9fafd205e455",
  notify: "49535343-1e4d-4bd9-ba61-23c647249616",
  write: "49535343-8841-43f4-a8d4-ecbe34729bb3",
} as const;

/** FTDI chip behind the USB-C socket (38400 baud, 7 data bits, odd parity). */
export const CHESSLINK_USB_VENDOR = 0x0403;

export const hex2 = (n: number): string => (n & 0xff).toString(16).toUpperCase().padStart(2, "0");

const withOddParity = (b: number): number => {
  let ones = 0;
  for (let v = b & 0x7f; v; v >>= 1) ones += v & 1;
  return ones % 2 ? b & 0x7f : (b & 0x7f) | 0x80;
};

/**
 * Bytes of one command: the text, its XOR check as two hex digits, and an odd
 * parity bit on every byte. Sent as 8N1 this is exactly the board's 7O1 frame,
 * so USB and Bluetooth share one encoding.
 */
export function encode(cmd: string): Uint8Array {
  let x = 0;
  for (const c of cmd) x ^= c.charCodeAt(0);
  return Uint8Array.from(cmd + hex2(x), (c) => withOddParity(c.charCodeAt(0)));
}

export type ReplyKind = "s" | "l" | "x" | "v" | "w" | "r";
export interface Reply {
  kind: ReplyKind;
  /** The characters between the reply letter and the check digits (for "s": 64 squares). */
  data: string;
}

const REPLY_LEN: Record<ReplyKind, number> = { s: 67, l: 3, x: 3, v: 7, w: 7, r: 7 };

const checkOk = (msg: string): boolean => {
  let x = 0;
  for (const c of msg.slice(0, -2)) x ^= c.charCodeAt(0);
  return msg.slice(-2) === hex2(x);
};

/** Splits the byte stream (in pieces of any size) into checked replies; garbage and broken replies are skipped. */
export class Decoder {
  private buf = "";

  push(bytes: Uint8Array): Reply[] {
    for (const b of bytes) this.buf += String.fromCharCode(b & 0x7f);
    const out: Reply[] = [];
    for (;;) {
      let i = 0;
      while (i < this.buf.length && !(this.buf[i] in REPLY_LEN)) i++;
      this.buf = this.buf.slice(i);
      const len = REPLY_LEN[this.buf[0] as ReplyKind];
      if (!len || this.buf.length < len) break;
      const msg = this.buf.slice(0, len);
      if (checkOk(msg)) {
        out.push({ kind: msg[0] as ReplyKind, data: msg.slice(1, -2) });
        this.buf = this.buf.slice(len);
      } else {
        // A letter inside a broken status ("r" is also a rook): resync one character later.
        this.buf = this.buf.slice(1);
      }
    }
    if (this.buf.length > 256) this.buf = this.buf.slice(-128);
    return out;
  }
}

/**
 * How the board lies on the table. The board reports squares in its own frame;
 * 0 = as printed, 1 = turned round, 2/3 = mirrored (in case a firmware counts
 * the other way). Found from the start position.
 */
export type Orientation = 0 | 1 | 2 | 3;

/** FEN-order index (0 = a8, 63 = h1) of the board's own index `i`; each mapping is its own inverse. */
export function realIndex(i: number, o: Orientation): number {
  const f = i % 8;
  const r = i >> 3;
  const rf = o === 1 || o === 2 ? 7 - f : f;
  const rr = o === 1 || o === 3 ? 7 - r : r;
  return rr * 8 + rf;
}

/** The 64 squares of a status reply in FEN order (a8 … h1), "." for empty. */
export function toReal(raw: string, o: Orientation): string {
  const out = new Array<string>(64);
  for (let i = 0; i < 64; i++) out[realIndex(i, o)] = raw[i] ?? ".";
  return out.join("");
}

export const START_PLACEMENT = "rnbqkbnrpppppppp................................PPPPPPPPRNBQKBNR";

/** The orientation in which the board shows the start position, null when it does not. */
export function detectOrientation(raw: string): Orientation | null {
  for (const o of [0, 1, 2, 3] as const) if (toReal(raw, o) === START_PLACEMENT) return o;
  return null;
}

const squareIndex = (sq: string): number => (8 - Number(sq[1])) * 8 + (sq.charCodeAt(0) - 97);

/**
 * The 81 corner LEDs for lit squares: each square has a pattern (8 bits, one per
 * time slot, b7 first). Neighbouring squares share corners, so patterns are ORed.
 * LED k sits at column k/9 (a side first) and row k%9 (rank-8 side first).
 */
export function ledsFor(lights: Record<string, number>, o: Orientation): number[] {
  const leds = new Array<number>(81).fill(0);
  for (const [sq, pattern] of Object.entries(lights)) {
    if (!/^[a-h][1-8]$/.test(sq) || !pattern) continue;
    const n = realIndex(squareIndex(sq), o);
    const f = n % 8;
    const r = n >> 3;
    for (const [dx, dy] of [
      [0, 0],
      [1, 0],
      [0, 1],
      [1, 1],
    ])
      leds[(f + dx) * 9 + r + dy] |= pattern;
  }
  return leds;
}

/** The LED command: slot time in units of 4.096 ms, then 81 patterns. All dark = "X". */
export function ledCommand(leds: number[], slot = 0x20): string {
  return leds.some(Boolean) ? `L${hex2(slot)}${leds.map(hex2).join("")}` : "X";
}

/** Squares in FEN order of a FEN's piece placement, "." for empty (same shape as `toReal`). */
export function placementOf(fen: string): string {
  return fen
    .split(" ")[0]
    .split("/")
    .map((row) => row.replace(/\d/g, (d) => ".".repeat(Number(d))))
    .join("");
}

export const squareName = (i: number): string => `${String.fromCharCode(97 + (i % 8))}${8 - (i >> 3)}`;

/** A FEN for showing what the board reads (side to move and rights unknown). */
export function placementFen(real: string): string {
  const rows: string[] = [];
  for (let r = 0; r < 8; r++) rows.push(real.slice(r * 8, r * 8 + 8).replace(/\.+/g, (m) => String(m.length)));
  return `${rows.join("/")} w - - 0 1`;
}
