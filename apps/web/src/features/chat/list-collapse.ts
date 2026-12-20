import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useState,
  type MouseEvent,
  type RefObject,
} from "react";

/**
 * Remembers whether the channel/DM list is collapsed. The preference belongs
 * to the browser only (no server state) and is independent of the workspace
 * sidebar. Reads and writes are guarded because storage can be unavailable.
 */
export function useListCollapsed(scope: string) {
  const key = "probu:chat-list-collapsed:" + scope;
  const [collapsed, set] = useState(() => {
    try {
      return window.localStorage.getItem(key) === "1";
    } catch {
      return false;
    }
  });
  const toggle = useCallback(() => {
    set((current) => {
      try {
        window.localStorage.setItem(key, current ? "0" : "1");
      } catch {
        /* the preference simply stays in memory */
      }
      return !current;
    });
  }, [key]);
  return [collapsed, toggle] as const;
}

/**
 * Keeps the composer reachable while an on-screen keyboard is open. Some
 * mobile browsers shrink only the visual viewport, so the layout viewport
 * (and the composer pinned to its bottom) would sit behind the keyboard.
 * While the visual viewport is much shorter than the window, the chat grid
 * is pinned to the visible area instead.
 */
export function useKeyboardFit<T extends HTMLElement>() {
  const [el, ref] = useState<T | null>(null);
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport || !el) return;
    const coarse = window.matchMedia("(pointer: coarse)");
    const fit = () => {
      const open = coarse.matches && viewport.height < window.innerHeight - 120;
      if (open) {
        el.dataset.keyboard = "open";
        el.style.setProperty("--chat-vv-top", viewport.offsetTop + "px");
        el.style.setProperty("--chat-vv-height", viewport.height + "px");
      } else {
        delete el.dataset.keyboard;
        el.style.removeProperty("--chat-vv-top");
        el.style.removeProperty("--chat-vv-height");
      }
    };
    fit();
    viewport.addEventListener("resize", fit);
    viewport.addEventListener("scroll", fit);
    return () => {
      viewport.removeEventListener("resize", fit);
      viewport.removeEventListener("scroll", fit);
    };
  }, [el]);
  return ref;
}

/**
 * Touch: tapping a message reveals its actions; tapping elsewhere hides them.
 * The id lives in state and is re-applied after every render because message
 * rows can remount (a plain DOM attribute would be lost).
 */
export function useTappedMessage(list: RefObject<HTMLElement | null>) {
  const [tapped, setTapped] = useState<string | null>(null);
  useLayoutEffect(() => {
    const root = list.current;
    if (!root) return;
    for (const el of root.querySelectorAll("[data-tapped]")) {
      if (el.getAttribute("data-message") !== tapped)
        el.removeAttribute("data-tapped");
    }
    if (tapped) {
      root
        .querySelector(`article[data-message="${CSS.escape(tapped)}"]`)
        ?.setAttribute("data-tapped", "");
    }
  });
  return (event: MouseEvent<HTMLElement>) => {
    const target = event.target as HTMLElement;
    if (target.closest(".chat-actions")) return;
    const id =
      target.closest<HTMLElement>("article[data-message]")?.dataset.message ??
      null;
    setTapped((current) => (id && id !== current ? id : null));
  };
}
