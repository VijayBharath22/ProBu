import type { HumanSessionProfile } from "@probu/contracts";
import { createContext, useContext } from "react";

export const SessionContext = createContext<{
  profile: HumanSessionProfile | null;
  refresh: () => Promise<void>;
  checking?: boolean;
  checkFailed?: boolean;
  apiPhase?: "checking" | "ready" | "unavailable";
  retryApi?: () => void;
}>({ profile: null, refresh: async () => {} });

export const useHumanSession = () => useContext(SessionContext);
