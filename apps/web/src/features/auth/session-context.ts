import type { HumanSessionProfile } from "@probu/contracts";
import { createContext, useContext } from "react";

export const SessionContext = createContext<{
  profile: HumanSessionProfile | null;
  refresh: () => Promise<void>;
}>({ profile: null, refresh: async () => {} });

export const useHumanSession = () => useContext(SessionContext);
