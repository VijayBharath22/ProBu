import { useLocation } from "react-router";
import type { Mode, Outcome } from "./forms";
import { AuthPage } from "./auth-page";
import { OnboardingPreview } from "../onboarding/preview";
import "./auth.css";
import { RefinementActivity } from "./refinement-activity";

function AuthPreview({ mode }: { mode: Mode }) {
  const { search } = useLocation();
  const state = new URLSearchParams(search).get("state");
  const initial: Outcome | undefined =
    state === "error" ||
    (state === "sent" && mode === "forgot-password") ||
    (state === "expired" && mode === "set-new-password") ||
    (state === "mismatch" && mode === "sign-in")
      ? state
      : undefined;
  return (
    <AuthPage
      key={search}
      mode={mode}
      initial={initial}
      preview
      illustration={<RefinementActivity />}
      previewBusy={state === "busy"}
      submit={async () => "unavailable"}
      emailEnabled
      providers={[{ name: "Google" }, { name: "GitHub" }]}
    />
  );
}

export const previewRoutes = [
  ...(
    ["sign-in", "sign-up", "forgot-password", "set-new-password"] as const
  ).map((path) => ({
    path,
    element: <AuthPreview key={path} mode={path} />,
  })),
  { path: "onboarding", element: <OnboardingPreview /> },
];
