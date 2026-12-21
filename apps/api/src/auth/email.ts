import nodemailer from "nodemailer";
import { z } from "zod";

export type AuthMail = (message: {
  to: string;
  purpose: "verify" | "reset" | "add-password";
  url: string;
}) => Promise<void>;

export function createAuthMailer(
  config: "mailpit" | URL | { apiKey: string },
  from: string,
): AuthMail {
  const options = {
    connectionTimeout: 5000,
    greetingTimeout: 5000,
    socketTimeout: 10000,
    disableFileAccess: true,
    disableUrlAccess: true,
  };
  const smtp =
    config === "mailpit" || config instanceof URL
      ? nodemailer.createTransport(
          config === "mailpit"
            ? { ...options, host: "127.0.0.1", port: 1025, ignoreTLS: true }
            : {
                ...options,
                host: config.hostname,
                port: config.port
                  ? Number(config.port)
                  : config.protocol === "smtps:"
                    ? 465
                    : 587,
                secure: config.protocol === "smtps:",
                requireTLS: config.protocol === "smtp:",
                tls: { rejectUnauthorized: true },
                auth: {
                  user: decodeURIComponent(config.username),
                  pass: decodeURIComponent(config.password),
                },
              },
        )
      : undefined;
  const subjects = {
    verify: "Verify your ProBu email",
    reset: "Reset your ProBu password",
    "add-password": "Confirm adding a password to ProBu",
  };
  return async ({ to, purpose, url }) => {
    try {
      const subject = subjects[purpose];
      const text = `${subject}: ${url}`;
      if (smtp) {
        await smtp.sendMail({ from, to, subject, text });
      } else if (typeof config === "object" && "apiKey" in config) {
        const result = await fetch("https://api.brevo.com/v3/smtp/email", {
          method: "POST",
          redirect: "error",
          headers: {
            "api-key": config.apiKey,
            "content-type": "application/json",
          },
          body: JSON.stringify({
            sender: { email: from },
            to: [{ email: to }],
            subject,
            textContent: text,
          }),
          signal: AbortSignal.timeout(10_000),
        });
        if (!result.ok) {
          await result.body?.cancel();
          throw new Error("Mail provider rejected the request.");
        }
        z.object({ messageId: z.string().min(1) }).parse(await result.json());
      }
    } catch {
      // A recipient-specific delivery failure must not reveal account existence.
      console.error("Authentication mail transport failed.");
      if (purpose === "add-password")
        throw new Error("Authentication mail unavailable.");
    }
  };
}
