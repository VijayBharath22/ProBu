import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { authClient } from "../auth/client";
import { useHumanSession } from "../auth/session-context";
import { storeInvitation } from "./invite-intent";

export function useProjectSignOut() {
  const { refresh } = useHumanSession();
  const query = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  async function signOut() {
    setBusy(true);
    setFailed(false);
    try {
      const { error } = await authClient.signOut();
      if (error) {
        setFailed(true);
        return;
      }
      storeInvitation(null);
      query.clear();
      await refresh();
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  return { signOut, busy, failed };
}
