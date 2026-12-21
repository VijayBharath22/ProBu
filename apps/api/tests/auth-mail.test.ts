import { afterEach, expect, it, vi } from "vitest";
import { createAuthMailer } from "../src/auth/email.js";
import { readAuthEnv } from "../src/env.js";

const environment = {
  NODE_ENV: "production",
  BETTER_AUTH_URL: "https://api.probu.test",
  BETTER_AUTH_SECRET: "disposable-auth-mail-test-secret-only",
  AUTH_EMAIL_MODE: "resend-api",
  AUTH_RESEND_API_KEY: "resend-fixture-key",
  AUTH_EMAIL_FROM: "no-reply@probu.test",
};
const url = "https://api.probu.test/api/auth/verify-email?token=synthetic";
const to = "test@example.test";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("sends the verification URL through Resend using the configured sender", async () => {
  const fetch = vi
    .fn<typeof globalThis.fetch>()
    .mockResolvedValue(
      Response.json({ id: "2d036ef0-167f-4067-b8bf-05cb65459c4f" }),
    );
  vi.stubGlobal("fetch", fetch);
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  const { email } = readAuthEnv(environment)!;
  const send = createAuthMailer(email!.transport, email!.from);

  await send({ to, url, purpose: "verify" });

  expect(fetch).toHaveBeenCalledOnce();
  const [endpoint, request] = fetch.mock.calls[0]!;
  expect(endpoint).toBe("https://api.resend.com/emails");
  expect(request).toMatchObject({
    method: "POST",
    redirect: "error",
    headers: { authorization: "Bearer resend-fixture-key" },
  });
  expect(request?.body).toBeTypeOf("string");
  expect(JSON.parse(String(request?.body))).toEqual({
    from: "ProBu <no-reply@probu.test>",
    to: [to],
    subject: "Verify your ProBu email",
    text: `Verify your ProBu email: ${url}`,
  });
  expect(log).not.toHaveBeenCalled();
});

it("keeps provider errors private and fails an explicit add-password request", async () => {
  vi.stubGlobal(
    "fetch",
    vi
      .fn()
      .mockImplementation(() =>
        Promise.resolve(
          Response.json({ message: `Rejected ${to}` }, { status: 403 }),
        ),
      ),
  );
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  const send = createAuthMailer(
    { apiKey: "resend-fixture-key" },
    environment.AUTH_EMAIL_FROM,
  );

  await expect(send({ to, url, purpose: "reset" })).resolves.toBeUndefined();
  await expect(send({ to, url, purpose: "add-password" })).rejects.toThrow(
    "Authentication mail unavailable.",
  );
  expect(log.mock.calls).toEqual([
    ["Authentication mail transport failed."],
    ["Authentication mail transport failed."],
  ]);
});

it("requires a Resend key before enabling the production transport", () => {
  expect(() =>
    readAuthEnv({ ...environment, AUTH_RESEND_API_KEY: undefined }),
  ).toThrow("AUTH_RESEND_API_KEY");
});
