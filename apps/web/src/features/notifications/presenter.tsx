import "./notifications.css";
import { claimPresentation } from "./presentation-store";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { Link } from "react-router";
import { notificationAlert, notificationHint } from "@probu/contracts";
import type { Socket } from "socket.io-client";
import {
  installationId,
  notificationRequest,
  notificationWorker,
} from "./client";

type Alert = ReturnType<typeof notificationAlert.parse> & { expires: number };
export function NotificationPresenter({ socket }: { socket: Socket | null }) {
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const claims = useRef(new Set<string>());
  const paused = useRef(false);
  useEffect(() => {
    if (!socket) return;
    let active = true;
    let generation = 0;
    async function receive(raw: unknown) {
      const parsed = notificationHint.safeParse(raw);
      if (
        !parsed.success ||
        document.visibilityState !== "visible" ||
        !document.hasFocus()
      )
        return;
      const observed = generation;
      const hint = parsed.data;
      if (claims.current.has(hint.messageId)) return;
      claims.current.add(hint.messageId);
      if (claims.current.size > 256)
        claims.current.delete(claims.current.values().next().value!);
      const path = `/projects/${hint.projectId}/chat/${hint.conversationId}`;
      const history = document.querySelector<HTMLElement>(
        hint.threadRootId
          ? `.chat-history[data-reading="true"][data-thread-root="${CSS.escape(hint.threadRootId)}"]`
          : '.chat-history[data-reading="true"]:not([data-thread-root])',
      );
      const viewing =
        location.pathname === path &&
        Boolean(
          history &&
          history.scrollHeight - history.scrollTop - history.clientHeight < 20,
        );
      const present = async () => {
        if (!active || observed !== generation) return;
        const value = await notificationRequest("present", "POST", {
          ...hint,
          active: viewing,
          installationId: installationId() ?? undefined,
        });
        if (!active || observed !== generation) return;
        if (!value) {
          if (viewing && installationId())
            void notificationRequest("acknowledge", "POST", {
              installationId: installationId(),
              messageId: hint.messageId,
            }).catch(() => {});
          return;
        }
        if (!(await claimPresentation(hint.messageId))) return;
        if (!active || observed !== generation) return;
        const alert = notificationAlert.parse(value);
        setAlerts((previous) => [
          ...previous.slice(-2),
          { ...alert, expires: Date.now() + 8000 },
        ]);
        if (active && installationId()) {
          void notificationRequest("acknowledge", "POST", {
            installationId: installationId(),
            messageId: hint.messageId,
          }).catch(() => {});
        }
        if (alert.sound && navigator.userActivation.hasBeenActive) {
          const audio = new AudioContext();
          const oscillator = audio.createOscillator();
          const gain = audio.createGain();
          gain.gain.value = 0.03;
          oscillator.frequency.value = 660;
          oscillator.connect(gain).connect(audio.destination);
          oscillator.start();
          oscillator.stop(audio.currentTime + 0.12);
          oscillator.onended = () => {
            void audio.close();
          };
        }
      };
      try {
        await present();
      } catch {
        /* Counts recover independently when alerts cannot be delivered. */
      }
    }
    const reset = () => {
      generation++;
      setAlerts([]);
      claims.current.clear();
    };
    socket.on("notifications:message", receive);
    socket.on("notifications:reset", reset);
    socket.on("disconnect", reset);
    return () => {
      active = false;
      socket.off("notifications:message", receive);
      socket.off("notifications:reset", reset);
      socket.off("disconnect", reset);
      setAlerts([]);
      claims.current.clear();
    };
  }, [socket]);
  useEffect(() => {
    const timer = setInterval(() => {
      if (paused.current)
        setAlerts((items) =>
          items.map((item) => ({ ...item, expires: item.expires + 1000 })),
        );
      else
        setAlerts((items) => items.filter((item) => item.expires > Date.now()));
    }, 1000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    if ("serviceWorker" in navigator && installationId())
      void notificationWorker().catch(() => {});
  }, []);
  const dismiss = (id: string) =>
    setAlerts((items) => items.filter((item) => item.messageId !== id));
  return (
    <aside
      className="notification-stack"
      aria-label="Message notifications"
      aria-live="polite"
      onMouseEnter={() => {
        paused.current = true;
      }}
      onMouseLeave={() => {
        paused.current = false;
      }}
      onFocus={() => {
        paused.current = true;
      }}
      onBlur={() => {
        paused.current = false;
      }}
    >
      {alerts.map((alert) => (
        <NotificationToast
          key={alert.messageId}
          alert={alert}
          dismiss={dismiss}
        />
      ))}
    </aside>
  );
}

export function NotificationToast({
  alert,
  dismiss,
}: {
  alert: ReturnType<typeof notificationAlert.parse>;
  dismiss: (id: string) => void;
}) {
  const swipe = useRef<{
    pointer: number;
    x: number;
    y: number;
    dx: number;
  } | null>(null);
  const suppressClick = useRef(false);
  const [offset, setOffset] = useState(0);
  const [dragging, setDragging] = useState(false);
  return (
    <div
      className="notification-toast"
      style={{ "--notification-offset": `${offset}px` } as CSSProperties}
      data-dragging={dragging || undefined}
      onClickCapture={(event) => {
        if (suppressClick.current) {
          event.preventDefault();
          event.stopPropagation();
          suppressClick.current = false;
        }
      }}
      onPointerDown={(event) => {
        suppressClick.current = false;
        if (event.pointerType !== "touch" || !event.isPrimary) return;
        swipe.current = {
          pointer: event.pointerId,
          x: event.clientX,
          y: event.clientY,
          dx: 0,
        };
      }}
      onPointerMove={(event) => {
        const start = swipe.current;
        if (!start || start.pointer !== event.pointerId) return;
        const dx = event.clientX - start.x;
        const dy = event.clientY - start.y;
        if (!dragging && Math.abs(dy) > 12 && Math.abs(dy) >= Math.abs(dx)) {
          swipe.current = null;
          return;
        }
        if (Math.abs(dx) > 12 && Math.abs(dx) > Math.abs(dy) * 1.5) {
          event.currentTarget.setPointerCapture(event.pointerId);
          suppressClick.current = true;
          setDragging(true);
          start.dx = dx;
          setOffset(dx);
        }
      }}
      onPointerUp={(event) => {
        const start = swipe.current;
        swipe.current = null;
        setOffset(0);
        setDragging(false);
        if (start?.pointer === event.pointerId && Math.abs(start.dx) > 60) {
          event.preventDefault();
          dismiss(alert.messageId);
        }
      }}
      onPointerCancel={() => {
        swipe.current = null;
        setOffset(0);
        setDragging(false);
      }}
    >
      <Link
        to={`/projects/${alert.projectId}/chat/${alert.conversationId}/messages/${alert.messageId}`}
        onClick={() => dismiss(alert.messageId)}
      >
        <strong>{alert.title}</strong>
        {alert.preview && <p>{alert.preview}</p>}
      </Link>
      <button
        type="button"
        aria-label="Dismiss notification"
        onClick={() => dismiss(alert.messageId)}
      >
        ×
      </button>
    </div>
  );
}
