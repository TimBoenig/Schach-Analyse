// Which browser is this, and what to tell someone whose browser cannot (fully)
// reach a board. Pure: the page passes the user agent and what the browser offers.

export type BoardHint = "ios" | "brave" | "linux" | "firefox-old" | "firefox-usb" | "android-other" | "none";

/**
 * A hint for this browser, or null when it offers everything it can.
 * `ble` / `usb`: navigator.bluetooth / navigator.serial exist; `brave`: navigator.brave exists.
 */
export function boardHint(ua: string, ble: boolean, usb: boolean, brave = false, touchMac = false): BoardHint | null {
  const ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && touchMac);
  const android = /Android/.test(ua);
  const firefox = /Firefox\//.test(ua);
  if (ble && (usb || ios || android)) return null;
  if (ios) return ble ? null : "ios";
  // Brave ships Web Bluetooth switched off behind a flag.
  if (brave && !ble) return "brave";
  if (firefox && !android) return usb ? "firefox-usb" : "firefox-old";
  if (android) return ble || usb ? null : "android-other";
  // Chrome on Linux keeps Web Bluetooth behind a flag.
  if (/Linux/.test(ua) && /Chrome\//.test(ua) && !ble) return "linux";
  return ble || usb ? null : "none";
}
