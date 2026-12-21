import {
  useLayoutEffect,
  useRef,
  type MouseEvent,
  type PointerEvent,
} from "react";

const tapWindow = 300;
const holdTime = 500;
const movement = 10;
const replyDistance = 56;
const interactive = [
  "a",
  "button",
  "input",
  "textarea",
  "select",
  "label",
  "summary",
  "[contenteditable]",
  "[role=button]",
  "[role=link]",
  ".chat-file",
  ".chat-artifact",
  ".chat-quote",
  ".chat-code",
  ".chat-reaction-chips",
].join(",");

function ignored(target: EventTarget | null) {
  return target instanceof Element && Boolean(target.closest(interactive));
}

function selecting() {
  return Boolean(window.getSelection()?.toString());
}

type Tap = { time: number; x: number; y: number; scroll: number };
type Touch = {
  pointer: number;
  row: HTMLElement;
  history: Element | null;
  start: Tap;
  hold: number;
  cleanup: AbortController;
  swipe: boolean;
  offset: number;
  held: boolean;
};

export function useMessageGestures({
  enabled,
  scope,
  onReact,
  onReply,
}: {
  enabled: boolean;
  scope: string;
  onReact: () => void;
  onReply: () => void;
}) {
  const touch = useRef<Touch | null>(null);
  const tap = useRef<Tap | null>(null);
  const selection = useRef(false);
  const pendingPicker = useRef<number | undefined>(undefined);

  function resetTouch() {
    const state = touch.current;
    if (!state) return;
    touch.current = null;
    clearTimeout(state.hold);
    state.cleanup.abort();
    delete state.row.dataset.swiping;
    state.row.style.removeProperty("--chat-swipe");
    state.row.style.removeProperty("--chat-swipe-progress");
  }

  useLayoutEffect(() => {
    return () => {
      resetTouch();
      tap.current = null;
      selection.current = false;
      window.clearTimeout(pendingPicker.current);
      pendingPicker.current = undefined;
    };
  }, [enabled, scope]);

  function cancel() {
    window.clearTimeout(pendingPicker.current);
    pendingPicker.current = undefined;
    tap.current = null;
    resetTouch();
  }

  function onPointerDown(event: PointerEvent<HTMLElement>) {
    if (event.pointerType === "mouse") {
      if (event.detail <= 1) selection.current = selecting();
      return;
    }
    if (
      !enabled ||
      event.pointerType !== "touch" ||
      !event.isPrimary ||
      ignored(event.target) ||
      selecting() ||
      event.clientX < 20 ||
      event.clientX > window.innerWidth - 20
    ) {
      cancel();
      return;
    }
    const row = event.currentTarget;
    const history = row.closest(".chat-history");
    const cleanup = new AbortController();
    const state: Touch = {
      pointer: event.pointerId,
      row,
      history,
      start: {
        x: event.clientX,
        y: event.clientY,
        time: performance.now(),
        scroll: history?.scrollTop ?? 0,
      },
      hold: window.setTimeout(() => {
        if (selecting() || !row.isConnected) {
          cancel();
          return;
        }
        state.held = true;
        tap.current = null;
        onReact();
      }, holdTime),
      cleanup,
      swipe: false,
      offset: 0,
      held: false,
    };
    resetTouch();
    touch.current = state;
    const options = { signal: cleanup.signal };
    window.addEventListener("blur", cancel, options);
    history?.addEventListener("scroll", cancel, options);
    document.addEventListener(
      "selectionchange",
      () => {
        if (selecting()) cancel();
      },
      options,
    );
    document.addEventListener(
      "pointerdown",
      (next) => {
        if (next.pointerId !== state.pointer) cancel();
      },
      { ...options, capture: true },
    );
  }

  function onPointerMove(event: PointerEvent<HTMLElement>) {
    const state = touch.current;
    if (!state || state.held || state.pointer !== event.pointerId) return;
    const x = event.clientX - state.start.x;
    const y = Math.abs(event.clientY - state.start.y);
    if (!state.swipe) {
      if (Math.hypot(x, y) < movement) return;
      if (x <= 0 || x < y * 1.4 || selecting()) {
        cancel();
        return;
      }
      clearTimeout(state.hold);
      tap.current = null;
      state.swipe = true;
      state.row.dataset.swiping = "";
      state.row.setPointerCapture(event.pointerId);
    }
    state.offset = x;
    const offset = Math.max(0, Math.min(85, x));
    state.row.style.setProperty("--chat-swipe", `${offset}px`);
    state.row.style.setProperty(
      "--chat-swipe-progress",
      String(Math.min(1, offset / replyDistance)),
    );
  }

  function onPointerUp(event: PointerEvent<HTMLElement>) {
    const state = touch.current;
    if (!state || state.pointer !== event.pointerId) return;
    resetTouch();
    if (state.held || selecting()) return;
    const x = event.clientX - state.start.x;
    const y = Math.abs(event.clientY - state.start.y);
    if (state.swipe) {
      if (state.offset >= replyDistance && state.offset >= y * 1.4) onReply();
      return;
    }
    const next = {
      time: performance.now(),
      x: event.clientX,
      y: event.clientY,
      scroll: state.history?.scrollTop ?? 0,
    };
    const previous = tap.current;
    tap.current = null;
    if (
      Math.hypot(x, y) > movement ||
      next.scroll !== state.start.scroll ||
      next.time - state.start.time > tapWindow
    )
      return;
    if (
      previous &&
      next.time - previous.time <= tapWindow &&
      next.scroll === previous.scroll &&
      Math.hypot(next.x - previous.x, next.y - previous.y) <= 24
    ) {
      // The same touch normally emits a compatibility click. Open after that
      // click so the menu's outside-dismiss handling does not consume it.
      pendingPicker.current = window.setTimeout(() => {
        pendingPicker.current = undefined;
        onReact();
      }, 100);
    } else tap.current = next;
  }

  function onClickCapture(event: MouseEvent<HTMLElement>) {
    if (pendingPicker.current === undefined) return;
    window.clearTimeout(pendingPicker.current);
    pendingPicker.current = undefined;
    event.stopPropagation();
    if (!selecting()) window.setTimeout(onReact, 0);
  }

  function onMouseDown(event: MouseEvent<HTMLElement>) {
    if (event.detail === 1) selection.current = selecting();
  }

  function onDoubleClick(event: MouseEvent<HTMLElement>) {
    if (
      !enabled ||
      selection.current ||
      event.altKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.metaKey ||
      ignored(event.target)
    )
      return;
    const native = event.nativeEvent;
    if ("pointerType" in native && native.pointerType === "touch") return;
    const source = (
      native as MouseEvent["nativeEvent"] & {
        sourceCapabilities?: { firesTouchEvents?: boolean };
      }
    ).sourceCapabilities;
    if (source?.firesTouchEvents) return;
    onReply();
  }

  return {
    onPointerDown,
    onPointerMove,
    onPointerUp,
    onPointerCancel: cancel,
    onLostPointerCapture: (event: PointerEvent<HTMLElement>) => {
      if (
        event.target === event.currentTarget &&
        touch.current?.pointer === event.pointerId
      )
        cancel();
    },
    onClickCapture,
    onMouseDown,
    onDoubleClick,
  };
}
