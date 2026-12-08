// Right-click menus for the studio. The browser's own menu is replaced only where the studio has something to offer
// (scene list, timeline, stage); on touch screens a long press opens the same menu, since there is no right button.
import type { ComponentChildren } from "preact";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";

export type MenuItem =
  | { sep: true }
  | { label: string; hint?: string; desc?: string; onClick: () => void; danger?: boolean; disabled?: boolean; checked?: boolean };

interface Open {
  x: number;
  y: number;
  items: MenuItem[];
}

const LONG_PRESS_MS = 520;
const MOVE_SLOP = 8;

/** Handlers to spread on an element, and the menu to render once at the end of the studio. */
export function useContextMenu() {
  const [open, setOpen] = useState<Open | null>(null);
  const press = useRef<{ id: number; x: number; y: number; timer: number } | null>(null);
  const close = useCallback(() => setOpen(null), []);

  /** Props for one area; `items` is read when the menu opens, so it can look at the clicked place. */
  const bind = useCallback((items: (e: MouseEvent | PointerEvent) => MenuItem[]) => {
    const clear = () => {
      if (press.current) window.clearTimeout(press.current.timer);
      press.current = null;
    };
    return {
      onContextMenu: (e: MouseEvent) => {
        const list = items(e);
        if (!list.length) return;
        e.preventDefault();
        e.stopPropagation();
        setOpen({ x: e.clientX, y: e.clientY, items: list });
      },
      onPointerDown: (e: PointerEvent) => {
        if (e.pointerType !== "touch" && e.pointerType !== "pen") return;
        clear();
        const [x, y] = [e.clientX, e.clientY];
        press.current = {
          id: e.pointerId,
          x,
          y,
          timer: window.setTimeout(() => {
            const list = items(e);
            if (list.length) setOpen({ x, y, items: list });
            press.current = null;
          }, LONG_PRESS_MS),
        };
      },
      onPointerMove: (e: PointerEvent) => {
        const p = press.current;
        if (p && Math.hypot(e.clientX - p.x, e.clientY - p.y) > MOVE_SLOP) clear();
      },
      onPointerUp: clear,
      onPointerCancel: clear,
    };
  }, []);

  const menu = open ? <ContextMenu x={open.x} y={open.y} items={open.items} onClose={close} /> : null;
  return { bind, menu, close };
}

function ContextMenu({ x, y, items, onClose }: Open & { onClose: () => void }): ComponentChildren {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ x, y });

  // Keeps the menu inside the window.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    setPos({ x: Math.max(6, Math.min(x, window.innerWidth - r.width - 6)), y: Math.max(6, Math.min(y, window.innerHeight - r.height - 6)) });
    el.querySelector<HTMLButtonElement>("button:not(:disabled)")?.focus({ preventScroll: true });
  }, [x, y]);

  useEffect(() => {
    const away = (e: Event) => {
      if (!ref.current?.contains(e.target as Node)) onClose();
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") return onClose();
      if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
      const btns = [...(ref.current?.querySelectorAll<HTMLButtonElement>("button:not(:disabled)") ?? [])];
      if (!btns.length) return;
      e.preventDefault();
      const at = btns.indexOf(document.activeElement as HTMLButtonElement);
      btns[(at + (e.key === "ArrowDown" ? 1 : -1) + btns.length) % btns.length].focus();
    };
    window.addEventListener("pointerdown", away, true);
    window.addEventListener("contextmenu", away, true);
    window.addEventListener("keydown", key);
    window.addEventListener("blur", onClose);
    window.addEventListener("resize", onClose);
    window.addEventListener("wheel", onClose, { passive: true });
    return () => {
      window.removeEventListener("pointerdown", away, true);
      window.removeEventListener("contextmenu", away, true);
      window.removeEventListener("keydown", key);
      window.removeEventListener("blur", onClose);
      window.removeEventListener("resize", onClose);
      window.removeEventListener("wheel", onClose);
    };
  }, [onClose]);

  return (
    <div class="studio-ctx" role="menu" ref={ref} style={{ left: `${pos.x}px`, top: `${pos.y}px` }} onContextMenu={(e) => e.preventDefault()}>
      {items.map((it, i) =>
        "sep" in it ? (
          <hr key={i} />
        ) : (
          <button
            key={i}
            role="menuitem"
            class={it.danger ? "danger" : ""}
            disabled={it.disabled}
            onClick={() => {
              onClose();
              it.onClick();
            }}
          >
            {items.some((x) => "checked" in x && x.checked !== undefined) && <span class="check">{it.checked ? "✓" : ""}</span>}
            <span class="lab">
              {it.label}
              {it.desc && <small>{it.desc}</small>}
            </span>
            {it.hint && <kbd>{it.hint}</kbd>}
          </button>
        ),
      )}
    </div>
  );
}

/** A button with a drop-down; closes on a click outside, on Escape and after a choice. `children` gets the closer. */
export function PopMenu(p: { label: ComponentChildren; title?: string; class?: string; align?: "left" | "right"; children: (close: () => void) => ComponentChildren }) {
  const [on, setOn] = useState(false);
  const [box, setBox] = useState<{ top: number; left?: number; right?: number } | null>(null);
  const root = useRef<HTMLDivElement>(null);
  // Scrolling containers (the tool bar has overflow-x: auto) clip absolutely placed drop-downs, so the
  // menu is positioned against the viewport from the button's rectangle.
  const place = () => {
    const r = root.current?.getBoundingClientRect();
    if (!r) return;
    setBox(p.align === "right" ? { top: r.bottom + 8, right: Math.max(8, window.innerWidth - r.right) } : { top: r.bottom + 8, left: Math.max(8, r.left) });
  };
  useEffect(() => {
    if (!on) return;
    place();
    const away = (e: Event) => {
      if (!root.current?.contains(e.target as Node)) setOn(false);
    };
    const key = (e: KeyboardEvent) => e.key === "Escape" && setOn(false);
    window.addEventListener("pointerdown", away, true);
    window.addEventListener("keydown", key);
    window.addEventListener("resize", place);
    return () => {
      window.removeEventListener("pointerdown", away, true);
      window.removeEventListener("keydown", key);
      window.removeEventListener("resize", place);
    };
  }, [on]);
  return (
    <div class="studio-pop" ref={root}>
      <button class={p.class ?? "btn ghost"} aria-haspopup="menu" aria-expanded={on} title={p.title} onClick={() => (on ? setOn(false) : (place(), setOn(true)))}>
        {p.label}
      </button>
      {on && box && (
        <div class={`studio-pop-menu ${p.align === "right" ? "right" : ""}`} role="menu" style={{ position: "fixed", top: `${box.top}px`, left: box.left === undefined ? "auto" : `${box.left}px`, right: box.right === undefined ? "auto" : `${box.right}px`, maxHeight: `${Math.max(160, window.innerHeight - box.top - 12)}px`, overflowY: "auto" }}>
          {p.children(() => setOn(false))}
        </div>
      )}
    </div>
  );
}

/** Menu entries as rows with a title and a one-line explanation. */
export function PopItems({ items, close }: { items: MenuItem[]; close: () => void }) {
  return (
    <>
      {items.map((it, i) =>
        "sep" in it ? (
          <hr key={i} />
        ) : (
          <button
            key={i}
            role="menuitem"
            class={it.danger ? "danger" : ""}
            disabled={it.disabled}
            onClick={() => {
              close();
              it.onClick();
            }}
          >
            <span class="lab">
              {it.label}
              {it.desc && <small>{it.desc}</small>}
            </span>
          </button>
        ),
      )}
    </>
  );
}
