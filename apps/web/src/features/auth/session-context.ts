import type { HumanProfile } from "@probu/contracts";
import { createContext, useContext } from "react";

export const SessionContext = createContext<{
  profile: HumanProfile | null;
  refresh: () => Promise<void>;
}>({ profile: null, refresh: async () => {} });

export const useHumanSession = () => useContext(SessionContext);
