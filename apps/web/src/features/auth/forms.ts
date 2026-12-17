import { passwordLength } from "@probu/contracts";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useState } from "react";

export const passwordHint = `Use ${passwordLength.min}–${passwordLength.max} characters.`;
export const pages = {
  "sign-in": [
    "welcome back,",
    "Sign in",
    "Pick up where your project left off.",
    "Sign in",
    "Signing in…",
  ],
  "sign-up": [
    "new here?",
    "Create your account",
    "Start a project for your team and your coding agents.",
    "Create account",
    "Creating account…",
  ],
  "forgot-password": [
    "no worries,",
    "Reset your password",
    "Enter your email and we’ll send a reset link if an account exists.",
    "Send reset link",
    "Sending…",
  ],
  "set-new-password": [
    "fresh start,",
    "Set a new password",
    "Choose a new password for your account.",
    "Save password",
    "Saving…",
  ],
} as const;
export type Mode = keyof typeof pages;
const newPassword = z
  .string()
  .min(passwordLength.min, passwordHint)
  .max(passwordLength.max, passwordHint);
function schema(mode: Mode) {
  return z
    .object({
      name:
        mode === "sign-up"
          ? z.string().trim().min(1, "Enter your full name.")
          : z.string().optional(),
      email:
        mode === "set-new-password"
          ? z.string().optional()
          : z
              .string()
              .trim()
              .pipe(z.email("Enter your email, like you@team.dev.")),
      password:
        mode === "forgot-password"
          ? z.string().optional()
          : mode === "sign-in"
            ? z.string().min(1, "Enter your password.")
            : newPassword,
      confirmation:
        mode === "set-new-password"
          ? z.string().min(1, "Confirm your password.")
          : z.string().optional(),
    })
    .refine(
      (data) => !data.confirmation || data.confirmation === data.password,
      { path: ["confirmation"], message: "Passwords must match." },
    );
}
export type Values = z.input<ReturnType<typeof schema>>;
export type Outcome =
  | "unavailable"
  | "error"
  | "expired"
  | "mismatch"
  | "sent"
  | "verification"
  | "resetComplete"
  | "rateLimited";

export type Submit = (
  mode: Mode,
  values: Values,
) => Promise<Outcome | undefined>;
export function useAuthForm(mode: Mode, submit: Submit, initial?: Outcome) {
  const form = useForm<Values>({ resolver: zodResolver(schema(mode)) });
  const [feedback, setFeedback] = useState(initial);
  const onSubmit = form.handleSubmit(async (values) => {
    setFeedback(undefined);
    try {
      setFeedback(await submit(mode, values));
    } catch {
      setFeedback("error");
    }
  });
  return { form, onSubmit, feedback, clear: () => setFeedback(undefined) };
}
