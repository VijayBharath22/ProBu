import { apiOrigin } from "@/lib/api";
import { createAuthClient } from "better-auth/react";

export const authClient = createAuthClient({
  baseURL: apiOrigin,
  fetchOptions: { timeout: 12_000 },
  sessionOptions: {
    refetchInterval: apiOrigin ? 0 : 60,
    refetchOnWindowFocus: true,
  },
});
