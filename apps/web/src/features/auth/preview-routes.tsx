import { AuthPage } from "./auth-page";
import { Onboarding } from "../onboarding/onboarding";
import "./auth.css";

export const previewRoutes = [
  ...(
    ["sign-in", "sign-up", "forgot-password", "set-new-password"] as const
  ).map((path) => ({
    path,
    element: <AuthPage key={path} mode={path} />,
  })),
  { path: "onboarding", element: <Onboarding /> },
];
