# Electronic boards: Millennium ChessLink protocol

Used by Spielen > Echtes Brett (`web/src/domain/eboard/`, `web/src/app/eboard.ts`).
Spoken by the Millennium Supreme T2, eONE, Exclusive and the ChessLink module.

Sources: the protocol sheet "ChessLink: Magic Chessboard Communications Protocol"
(Dave Woodfield, 2017) as kept in [domschl/python-mchess](https://github.com/domschl/python-mchess/blob/master/mchess/magic-board.md),
and Millennium's Android sample in [ornicar/chesslink](https://github.com/ornicar/chesslink).
Not yet checked on a real Supreme T2: its Bluetooth name may differ from "MILLENNIUM CHESS"
(the picker also offers "Alle Geräte zeigen").

## Transport

- **USB-C:** FTDI serial port, 38400 baud, 7 data bits, odd parity, 1 stop bit.
  We open it as 8N1 and set the parity bit ourselves: the same frame on the wire,
  and a parity error never stops the browser's reader.
- **Bluetooth LE:** Microchip "transparent UART".
  Service `49535343-fe7d-4ae5-8fa9-9fafd205e455`,
  board → us notify `49535343-1e4d-4bd9-ba61-23c647249616`,
  us → board write `49535343-8841-43f4-a8d4-ecbe34729bb3`.
  Writes go in 20-byte pieces (as Millennium's own app does). Bytes carry the parity bit as on USB.

## Framing

Printable ASCII. Every command and reply ends with a check: XOR of all characters
before it, as two upper-case hex digits. Every byte has an odd parity bit in bit 7.
Replies start with the lower-case command letter. Status reports may arrive between
a command and its reply.

| Command | Meaning | Reply |
|---|---|---|
| `S` | board status | `s` + 64 squares + check (A8…H8, A7…H1 in the board's own frame; `KQRBNP`/`kqrbnp`, `.` empty) |
| `L` + slot + 81 × pattern | LEDs | `l` |
| `X` | all LEDs off | `x` |
| `V` | firmware version | `v` + 2 + 2 hex |
| `W` + addr + value | write EEPROM | `w` + addr + value |
| `R` + addr | read EEPROM | `r` + addr + value |
| `T` | reset (3 s, no reply) | – |

**LEDs:** 81 LEDs in the square corners (9 × 9). LED 1 is the A8 corner, LED 9 A1,
LED 73 H8, LED 81 H1: index = column × 9 + row, column from the A side, row from the
rank-8 side. Each LED gets an 8-bit pattern, one bit per time slot (b7 first);
the slot time is in units of 4.096 ms. A square lights its four corners, so neighbours share LEDs.

**EEPROM:** 00 = block parity on/off, 01 = scan time (× 2.048 ms, default 20),
02 = automatic reports (0 every scan, 1 off, 3 on change, 4–7 on change with 2–5 scans debounce),
03 = report interval, 04 = LED brightness (0 dim … 15). We only write 04 (brightness slider)
and leave the report mode as the board has it; when no report comes for 1.5 s we ask with `S`.

## Reading moves

The sensors see a piece held just above a square, and a piece slid across the board
passes squares that are legal moves. So a move counts only after the board has stood
still for the reaction time (extras: 0.45 s / 1 s default / 1.6 s); every new report
starts the wait again. The clock stops at the moment the move first appeared. Putting
the last move back (for the computer game: both moves) and leaving it takes it back,
but only once the board had shown that move. During a game the screen stays on (Screen
Wake Lock); board mode shows no board, only big clocks, evaluation and the last move.

## Orientation

The board reports in its own frame, which depends on how it lies on the table
(cable side). We look for the start position in four mappings (as is, turned round,
mirrored) and keep the one that matches; the same mapping places the LEDs.
Without a start position the person can turn it by hand.

## Browsers

Web Bluetooth: Chrome/Edge on Windows, macOS, Android, ChromeOS. Web Serial:
Chrome/Edge desktop, Firefox desktop 151+, Chrome Android 148+. iOS Safari has
neither; the Bluefy browser has Web Bluetooth. Without either, the two-player mode runs on screen.
