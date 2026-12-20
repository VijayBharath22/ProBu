import { createContext, useContext } from "react";

/**
 * Immersive modules (the Canvas editor) hide the permanent sidebar. They use
 * this context to open the same workspace navigation as a temporary overlay
 * (desktop) or drawer (mobile) from an explicit, keyboard-reachable control.
 */
export type ImmersiveNavigation = {
  /** True when the shell is currently in immersive mode. */
  available: boolean;
  /** Open the temporary workspace navigation. */
  open: () => void;
};

export const ImmersiveNavigationContext =
  createContext<ImmersiveNavigation | null>(null);

export function useImmersiveNavigation() {
  return useContext(ImmersiveNavigationContext);
}
