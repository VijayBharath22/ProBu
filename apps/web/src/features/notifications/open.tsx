import { useEffect, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router";
import { notificationHint } from "@probu/contracts";
import { notificationRequest } from "./client";

export function NotificationOpen() {
  const { deliveryId } = useParams();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const reply = params.get("reply") === "1";
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    if (!deliveryId || !/^[a-f0-9-]{36}$/.test(deliveryId)) {
      setFailed(true);
      return;
    }
    void notificationRequest("deliveries/" + deliveryId)
      .then((raw) => {
        if (!active) return;
        const target = notificationHint.parse(raw);
        void navigate(
          `/projects/${target.projectId}/chat/${target.conversationId}/messages/${target.messageId}${reply ? "?reply=1" : ""}`,
          { replace: true },
        );
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
    };
  }, [deliveryId, navigate, reply]);
  return (
    <main className="entry">
      <p role="status">
        {failed ? "This notification is unavailable." : "Opening your message…"}
      </p>
      {failed && <Link to="/onboarding">Back to projects</Link>}
    </main>
  );
}
