import { invitationCodeSchema } from "@probu/contracts";

const key = "probu.pending-invitation";
let current: string | null | undefined;

export function readInvitation() {
  if (current !== undefined) return current;
  try {
    const stored = invitationCodeSchema.safeParse(sessionStorage.getItem(key));
    return (current = stored.success ? stored.data : null);
  } catch {
    return (current = null);
  }
}

export function storeInvitation(code: string | null) {
  current = code;
  try {
    if (code) sessionStorage.setItem(key, code);
    else sessionStorage.removeItem(key);
  } catch {
    // Keep the invitation in memory if storage is unavailable.
  }
}

export function invitationLink(code: string) {
  return new URL("/join#token=" + code, location.origin).href;
}

export function parseInvitation(input: string) {
  const value = input.trim();
  const code = invitationCodeSchema.safeParse(value);
  if (code.success) return code.data;
  const url = URL.parse(value, location.origin);
  if (url?.origin !== location.origin || url.pathname !== "/join" || url.search)
    return null;
  const fragment = invitationCodeSchema.safeParse(
    new URLSearchParams(url.hash.slice(1)).get("token"),
  );
  return fragment.success ? fragment.data : null;
}

export function captureInvitation(url: Location | URL = location) {
  if (url.pathname !== "/join" || !url.hash) return false;
  storeInvitation(parseInvitation(url.href));
  return true;
}
