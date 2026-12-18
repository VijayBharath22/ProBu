import nodemailer from "nodemailer";

export type AuthMail = (message: {
  to: string;
  purpose: "verify" | "reset" | "add-password";
  url: string;
}) => Promise<void>;

export function createAuthMailer(
  config: "mailpit" | URL,
  from: string,
): AuthMail {
  const options = {
    connectionTimeout: 5000,
    greetingTimeout: 5000,
    socketTimeout: 10000,
    disableFileAccess: true,
    disableUrlAccess: true,
  };
  const transport = nodemailer.createTransport(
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
  );
  const subjects = {
    verify: "Verify your ProBu email",
    reset: "Reset your ProBu password",
    "add-password": "Confirm adding a password to ProBu",
  };
  return async ({ to, purpose, url }) => {
    try {
      await transport.sendMail({
        from,
        to,
        subject: subjects[purpose],
        text: `${subjects[purpose]}: ${url}`,
      });
    } catch {
      // A recipient-specific delivery failure must not reveal account existence.
      console.error("Authentication mail transport failed.");
      if (purpose === "add-password")
        throw new Error("Authentication mail unavailable.");
    }
  };
}
