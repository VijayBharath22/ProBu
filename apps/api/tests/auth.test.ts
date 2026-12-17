import { randomInt, randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { createHumanAuth } from "../src/auth/service.js";
import type { AuthMail } from "../src/auth/email.js";
import { createDatabase } from "../src/db/client.js";
import { account, session, user, verification } from "../src/db/schema/auth.js";

const origin = "http://localhost:5173";
const password = "a b c de";
const nextPassword = "new pass";
const address = () => `${randomUUID()}@example.test`;
const configured = process.env.PROBU_AUTH_TEST_DATABASE_URL;

describe.skipIf(!configured)("web authentication against PostgreSQL", () => {
  const tokenizedMailbox: Parameters<AuthMail>[0][] = [];
  let database: ReturnType<typeof createDatabase>;
  let api: ReturnType<typeof request>;
  let auth: ReturnType<typeof createHumanAuth>;

  beforeAll(() => {
    const url = new URL(configured!);
    if (
      !["127.0.0.1", "localhost", "[::1]"].includes(url.hostname) ||
      url.pathname !== "/probu_plan10_test"
    ) {
      throw new Error(
        "Set PROBU_AUTH_TEST_DATABASE_URL to the disposable local probu_plan10_test database.",
      );
    }
    database = createDatabase(url, {});
    auth = createHumanAuth(database.db, {
      origin,
      secret: "probu-disposable-auth-test-secret-never-use-in-production",
      mail: async (message) => {
        tokenizedMailbox.push(message);
      },
    });
  });

  beforeEach(() => {
    api = request(
      createApp({
        database,
        auth,
        capabilities: { email: true, google: false, github: false },
      }),
    );
  });

  afterAll(async () => {
    await database?.close();
  });

  const post = (path: string, data: object) =>
    api
      .post("/api/auth/" + path)
      .set("Origin", origin)
      .send(data);
  const signup = (email: string, secret = password, name = "Test Human") =>
    post("sign-up/email", { email, password: secret, name });
  const signin = (email: string, secret = password) =>
    post("sign-in/email", { email, password: secret, rememberMe: true });
  const mail = async (to: string, purpose: "verify" | "reset") => {
    await expect
      .poll(() =>
        tokenizedMailbox.some((m) => m.to === to && m.purpose === purpose),
      )
      .toBe(true);
    return new URL(
      tokenizedMailbox.find((m) => m.to === to && m.purpose === purpose)!.url,
    );
  };
  const follow = (url: URL) => api.get(url.pathname + url.search);
  const setCookies = (response: { headers: Record<string, unknown> }) =>
    response.headers["set-cookie"] as string[];
  const cookie = (response: { headers: Record<string, unknown> }) => {
    const cookies = setCookies(response);
    expect(cookies[0]).toMatch(/HttpOnly/i);
    expect(cookies[0]).toMatch(/SameSite=Lax/i);
    expect(cookies[0]).toMatch(/Max-Age=2592000/i);
    return cookies[0]!.split(";")[0]!;
  };
  async function verified() {
    const email = address();
    await signup(email).expect(200, { status: true });
    const link = await mail(email, "verify");
    const confirmation = await follow(link).expect(302);
    expect(confirmation.headers.location).toBe(
      origin + "/verify-email?checked=1",
    );
    return email;
  }

  it("requires a verified account, bounds new passwords and projects a safe session response", async () => {
    await api.get("/api/me").expect(401);
    await api.get("/api/auth/get-session").expect(200, "null");
    await signup(address(), "1234567").expect(400);
    await signup(address(), "a".repeat(129)).expect(400);
    const email = address();
    await signup(email).expect(200, { status: true });
    await signup(email, "different").expect(200, { status: true });
    await signin(email).expect(403);
    await signin(email, "wrong password").expect(401);
    const [record] = await database.db
      .select()
      .from(user)
      .where(eq(user.email, email));
    const [credential] = await database.db
      .select()
      .from(account)
      .where(eq(account.userId, record!.id));
    expect(record?.emailVerified).toBe(false);
    expect(credential?.password).toBeTruthy();
    expect(credential?.password === password).toBe(false);
    const link = await mail(email, "verify");
    const badLink = new URL(link);
    badLink.searchParams.set("token", "invalid");
    const rejected = await follow(badLink).expect(302);
    expect(new URL(rejected.headers.location!).searchParams.has("error")).toBe(
      true,
    );
    await follow(link).expect(302);
    const response = await signin(email).expect(200, { status: true });
    const saved = cookie(response);
    await api.get("/api/me").set("Cookie", saved).expect(200, {
      email,
      name: "Test Human",
      emailVerified: true,
      image: null,
    });
    const checked = await api
      .get("/api/auth/get-session")
      .set("Cookie", saved)
      .expect(200);
    expect(Object.keys(checked.body.session)).toEqual(["expiresAt"]);
    expect(checked.body.user.email).toBe(email);
    expect(checked.headers["cache-control"]).toBe("no-store");
  });

  it("renews active sessions, revokes on sign-out and rejects expired sessions", async () => {
    const email = await verified();
    const [record] = await database.db
      .select()
      .from(user)
      .where(eq(user.email, email));
    const first = cookie(await signin(email).expect(200));
    const aged = new Date(Date.now() + 28 * 86400_000);
    await database.db
      .update(session)
      .set({ expiresAt: aged })
      .where(eq(session.userId, record!.id));
    const renewed = await api
      .get("/api/auth/get-session")
      .set("Cookie", first)
      .expect(200);
    expect(new Date(renewed.body.session.expiresAt).getTime()).toBeGreaterThan(
      aged.getTime(),
    );
    const second = cookie(await signin(email).expect(200));
    await post("sign-out", {}).set("Cookie", first).expect(200);
    await api.get("/api/me").set("Cookie", first).expect(401);
    await api.get("/api/me").set("Cookie", second).expect(200);
    await database.db
      .update(session)
      .set({ expiresAt: new Date(0) })
      .where(eq(session.userId, record!.id));
    await api.get("/api/me").set("Cookie", second).expect(401);
  });

  it("keeps recovery generic and resets once, revoking both device sessions", async () => {
    const email = await verified();
    const first = cookie(await signin(email).expect(200));
    const second = cookie(await signin(email).expect(200));
    for (const target of [email, address()]) {
      await post("request-password-reset", {
        email: target,
        redirectTo: "/set-new-password",
      }).expect(200, { status: true });
    }
    const link = await mail(email, "reset");
    expect(link.pathname).toBe("/set-new-password");
    expect(link.search).toBe("");
    const token = new URLSearchParams(link.hash.slice(1)).get("token");
    if (!token)
      throw new Error("Reset callback did not provide a usable link.");
    await post("reset-password", { token, newPassword: "short" }).expect(400);
    const reset = await Promise.all([
      post("reset-password", { token, newPassword: nextPassword }),
      post("reset-password", { token, newPassword: nextPassword }),
    ]);
    expect(reset.map((result) => result.status).sort()).toEqual([200, 400]);
    for (const saved of [first, second])
      await api.get("/api/me").set("Cookie", saved).expect(401);
    await signin(email).expect(401);
    await signin(email, nextPassword).expect(200);
  });

  it("rejects expired recovery links and prevents duplicate account rows", async () => {
    const email = address();
    const results = await Promise.all([signup(email), signup(email)]);
    expect(results.some((result) => result.status === 200)).toBe(true);
    const records = await database.db
      .select()
      .from(user)
      .where(eq(user.email, email));
    expect(records).toHaveLength(1);
    await follow(await mail(email, "verify")).expect(302);
    await post("request-password-reset", {
      email,
      redirectTo: "/set-new-password",
    }).expect(200);
    const link = await mail(email, "reset");
    const token = new URLSearchParams(link.hash.slice(1)).get("token");
    if (!token) throw new Error("Reset email did not provide a usable link.");
    const identifier = "reset-password:" + token;
    await database.db
      .update(verification)
      .set({ expiresAt: new Date(0) })
      .where(eq(verification.identifier, identifier));
    const expired = await post("reset-password", {
      token,
      newPassword: nextPassword,
    }).expect(400);
    expect(expired.body.code).toBe("INVALID_TOKEN");
  });

  it("disables unconfigured methods and uses Secure cookies on HTTPS", async () => {
    const email = await verified();
    const secureOrigin = "https://probu.example.test";
    const secureAuth = createHumanAuth(database.db, {
      origin: secureOrigin,
      secret: "probu-disposable-auth-test-secret-never-use-in-production",
      mail: async () => {},
    });
    const secure = request(
      createApp({
        auth: secureAuth,
        capabilities: { email: true, google: false, github: false },
      }),
    );
    const response = await secure
      .post("/api/auth/sign-in/email")
      .set("Origin", secureOrigin)
      .send({ email, password })
      .expect(200, { status: true });
    expect(cookie(response)).toMatch(/^__Secure-/);
    expect(response.headers["set-cookie"]).toEqual(
      expect.arrayContaining([expect.stringMatching(/; Secure(?:;|$)/)]),
    );
    const unavailable = request(createApp({ auth }));
    await unavailable
      .post("/api/auth/sign-up/email")
      .set("Origin", origin)
      .send({ email, password, name: "Someone else" })
      .expect(503);
  });

  it("returns unavailable when the session database fails", async () => {
    const email = await verified();
    const saved = cookie(await signin(email).expect(200));
    const closed = createDatabase(new URL(configured!), {});
    const unavailable = request(
      createApp({
        auth: createHumanAuth(closed.db, {
          origin,
          secret: "probu-disposable-auth-test-secret-never-use-in-production",
        }),
      }),
    );
    await closed.close();
    await unavailable
      .get("/api/me")
      .set("Cookie", saved)
      .expect(503, { code: "AUTH_UNAVAILABLE" });
    await unavailable
      .get("/api/auth/get-session")
      .set("Cookie", saved)
      .expect(503);
  });

  it("rejects foreign origins and redirects, hides missing providers and throttles spoofed IPs", async () => {
    await api
      .get("/api/auth-capabilities")
      .expect(200, { email: true, google: false, github: false });
    await api.get("/api/auth/callback/google").expect(404);
    await post("link-social", { provider: "google" }).expect(404);
    await post("request-password-reset", {
      email: address(),
      redirectTo: "//example.org",
    }).expect(400);
    const email = await verified();
    const saved = cookie(await signin(email).expect(200));
    await api
      .post("/api/auth/sign-out")
      .set("Origin", "https://example.org")
      .set("Cookie", saved)
      .send({})
      .expect(403);
    await api.get("/api/me").set("Cookie", saved).expect(200);
    const other = request(
      createApp({
        database,
        auth,
        capabilities: { email: true, google: false, github: false },
      }),
    );
    for (let i = 0; i < 11; i++) {
      await other
        .post("/api/auth/sign-in/email")
        .set("Origin", origin)
        .set("X-Forwarded-For", "192.0.2." + (i + 1))
        .send({ email: address(), password })
        .expect(i === 10 ? 429 : 401);
    }
  });

  it.each(["google", "github"] as const)(
    "returns safe callback feedback and creates a session after %s authorization",
    async (provider) => {
      const credentials = {
        clientId: "test-client",
        clientSecret: "test-secret",
      };
      const socialAuth = createHumanAuth(database.db, {
        origin,
        secret: "probu-disposable-auth-test-secret-never-use-in-production",
        [provider]: credentials,
      });
      const [configuredProvider] = await (
        await socialAuth.$context
      ).socialProviders;
      const email = address();
      configuredProvider!.validateAuthorizationCode = async () => ({
        accessToken: "disposable-oauth-token",
      });
      configuredProvider!.getUserInfo = async () => ({
        user: { email, emailVerified: true, name: "OAuth test" },
        data: { id: randomInt(2 ** 47), sub: email },
      });
      const browser = request(
        createApp({
          auth: socialAuth,
          capabilities: {
            email: false,
            google: provider === "google",
            github: provider === "github",
          },
        }),
      );
      const callback = "/api/auth/callback/" + provider;
      const start = async () => {
        const response = await browser
          .post("/api/auth/sign-in/social")
          .set("Origin", origin)
          .send({
            provider,
            callbackURL: "/onboarding",
            errorCallbackURL: "/sign-in?error=oauth",
          })
          .expect(200);
        const url = new URL(response.body.url);
        expect(url.searchParams.get("redirect_uri")).toBe(origin + callback);
        return {
          state: url.searchParams.get("state")!,
          cookie: setCookies(response)[0]!.split(";")[0]!,
        };
      };

      await browser
        .get(callback)
        .expect(302)
        .expect("Location", origin + "/sign-in?error=oauth&feedback=expired");
      const cancelled = await start();
      await browser
        .get(callback)
        .set("Cookie", cancelled.cookie)
        .query({
          state: cancelled.state,
          error: "access_denied",
          error_description: "private provider details",
        })
        .expect(302)
        .expect("Location", origin + "/sign-in?error=oauth&feedback=cancelled");
      const approved = await start();
      const completed = await browser
        .get(callback)
        .set("Cookie", approved.cookie)
        .query({ state: approved.state, code: "disposable-code" })
        .expect(302)
        .expect("Location", "/onboarding");
      const sessionCookie = setCookies(completed).find((value) =>
        value.startsWith("better-auth.session_token="),
      );
      expect(sessionCookie).toBeDefined();
      const profile = await browser
        .get("/api/me")
        .set("Cookie", sessionCookie!.split(";")[0]!)
        .expect(200);
      expect(profile.body.email).toBe(email);
    },
  );
});
