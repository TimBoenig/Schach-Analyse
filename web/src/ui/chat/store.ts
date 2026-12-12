// Whether Lucena's chat is open. Opened from the Lucena button in the rail
// (phones: the floating one) and drawn by ChatHost in the shell.
type Listener = (open: boolean) => void;

let open = false;
const listeners = new Set<Listener>();

export function setChatOpen(next: boolean): void {
  if (open === next) return;
  open = next;
  listeners.forEach((l) => l(open));
}

export function subscribeChat(l: Listener): () => void {
  listeners.add(l);
  l(open);
  return () => {
    listeners.delete(l);
  };
}
