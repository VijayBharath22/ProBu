import { createHash, randomInt, randomUUID } from "node:crypto";
import { count, eq } from "drizzle-orm";
import request from "supertest";
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { createApp } from "../src/app.js";
import { accountChangeWindowMs, createHumanAuth } from "../src/auth/service.js";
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
  const mail = async (
    to: string,
    purpose: Parameters<AuthMail>[0]["purpose"],
  ) => {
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

  it("supports split-origin password verification and secure sessions only at the API host", async () => {
    const webOrigin = "https://probu.test";
    const apiOrigin = "https://api.probu.test";
    const host = new URL(apiOrigin).host;
    const split = request(
      createApp({
        database,
        webOrigin,
        auth: createHumanAuth(database.db, {
          origin: apiOrigin,
          webOrigin,
          secret: "split-profile-disposable-auth-test-secret",
          mail: async (message) => {
            tokenizedMailbox.push(message);
          },
        }),
        capabilities: { email: true, google: false, github: false },
      }),
    );
    const email = address();

    await split
      .options("/api/auth/sign-up/email")
      .set("Host", host)
      .set("Origin", webOrigin)
      .set("Access-Control-Request-Method", "POST")
      .set("Access-Control-Request-Headers", "content-type")
      .expect(204)
      .expect("Access-Control-Allow-Origin", webOrigin)
      .expect("Access-Control-Allow-Credentials", "true");
    await split
      .options("/api/auth/sign-up/email")
      .set("Host", host)
      .set("Origin", "https://unauthorized.probu.test")
      .set("Access-Control-Request-Method", "POST")
      .expect(403);
    await split
      .get("/api/auth/get-session")
      .set("Host", "elsewhere.probu.test")
      .expect(421);

    const registration = { email, password, name: "Split Human" };
    await split
      .post("/api/auth/sign-up/email")
      .set("Host", host)
      .set("Origin", "https://unauthorized.probu.test")
      .send(registration)
      .expect(403);
    await split
      .post("/api/auth/sign-up/email")
      .set("Host", host)
      .set("Origin", webOrigin)
      .set("Sec-Fetch-Site", "same-site")
      .send({
        ...registration,
        callbackURL: webOrigin + "/verify-email?checked=1",
      })
      .expect(200);
    const verificationLink = await mail(email, "verify");
    expect(verificationLink.origin).toBe(apiOrigin);
    await split
      .get(verificationLink.pathname + verificationLink.search)
      .set("Host", host)
      .expect(302)
      .expect("Location", webOrigin + "/verify-email?checked=1");
    const signedIn = await split
      .post("/api/auth/sign-in/email")
      .set("Host", host)
      .set("Origin", webOrigin)
      .set("Sec-Fetch-Site", "same-site")
      .send({ email, password, rememberMe: true })
      .expect(200)
      .expect("Access-Control-Allow-Origin", webOrigin);
    const saved = cookie(signedIn);
    expect(setCookies(signedIn)[0]).toMatch(/; Secure(?:;|$)/i);
    expect(setCookies(signedIn)[0]).not.toMatch(/; Domain=/i);
    await split
      .get("/api/notifications/settings")
      .set({ Host: host, Origin: webOrigin, Cookie: saved })
      .expect(200)
      .expect("Access-Control-Allow-Origin", webOrigin)
      .expect("Access-Control-Allow-Credentials", "true");
    for (const origin of [webOrigin, "https://unauthorized.probu.test"]) {
      const preflight = await split
        .options("/api/notifications/settings")
        .set({
          Host: host,
          Origin: origin,
          "Access-Control-Request-Method": "PUT",
          "Access-Control-Request-Headers": "content-type",
        })
        .expect(origin === webOrigin ? 204 : 403);
      expect(preflight.headers["access-control-allow-origin"]).toBe(
        origin === webOrigin ? webOrigin : undefined,
      );
    }
    await split
      .get("/api/auth/get-session")
      .set("Host", host)
      .set("Origin", webOrigin)
      .set("Cookie", saved)
      .expect(200)
      .expect((response) => {
        expect(response.body.user.email).toBe(email);
      });
    await split
      .post("/api/auth/sign-out")
      .set("Host", host)
      .set("Origin", webOrigin)
      .set("Cookie", saved)
      .expect(200);
    await split
      .get("/api/me")
      .set("Host", host)
      .set("Cookie", saved)
      .expect(401);
  });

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
    expect(checked.body.user.id).toBe(record!.id);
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
    await post("link-social", { provider: "google" }).expect(400);
    await post("unlink-account", { providerId: "credential" }).expect(404);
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

  async function linkingFixture(deliver?: AuthMail) {
    const credentials = {
      clientId: "test-client",
      clientSecret: "test-secret",
    };
    const capture: AuthMail =
      deliver ??
      (async (message) => {
        tokenizedMailbox.push(message);
      });
    const linkingAuth = createHumanAuth(database.db, {
      origin,
      secret: "probu-disposable-auth-test-secret-never-use-in-production",
      mail: capture,
      google: credentials,
      github: credentials,
    });
    const identities = new Map<
      string,
      { email: string; verified: boolean; id: number; sub: string }
    >();
    for (const provider of await (
      await linkingAuth.$context
    ).socialProviders) {
      provider.validateAuthorizationCode = async ({ code }) => ({
        accessToken: code,
      });
      provider.getUserInfo = async ({ accessToken }) => {
        const profile = identities.get(accessToken ?? "");
        if (!profile) return null;
        return {
          user: {
            email: profile.email,
            name: "Linked test person",
            emailVerified: profile.verified,
          },
          data: { id: profile.id, sub: profile.sub },
        };
      };
    }
    const createClient = () =>
      request(
        createApp({
          database,
          auth: linkingAuth,
          mail: capture,
          capabilities: { email: true, google: true, github: true },
        }),
      );
    const app = createClient();
    const apiSession = (saved: string) =>
      linkingAuth.api.getSession({
        headers: new Headers({ cookie: saved }),
        query: { disableRefresh: true },
      });
    const findSessionCookie = (response: {
      headers: Record<string, unknown>;
    }) =>
      setCookies(response)
        .find((value) => value.startsWith("better-auth.session_token="))
        ?.split(";")[0];
    const authorize = (provider: "google" | "github", saved?: string) => {
      const start = app
        .post(saved ? "/api/auth/link-social" : "/api/auth/sign-in/social")
        .set("Origin", origin)
        .send(
          saved
            ? {
                provider,
                callbackURL: `/account/settings?linked=${provider}`,
                errorCallbackURL: "/account/settings?link=failed",
              }
            : {
                provider,
                callbackURL: "/onboarding",
                errorCallbackURL: "/sign-in?error=oauth",
              },
        );
      return saved ? start.set("Cookie", saved) : start;
    };
    const start = async (provider: "google" | "github", saved?: string) => {
      const result = await authorize(provider, saved).expect(200);
      const url = new URL(result.body.url);
      const oauthCookie = setCookies(result)[0]!.split(";")[0]!;
      const state = url.searchParams.get("state");
      return (
        query: { code?: string; error?: string; error_description?: string },
        sessionCookie = saved,
        callbackProvider = provider,
      ) =>
        app
          .get(`/api/auth/callback/${callbackProvider}`)
          .set(
            "Cookie",
            [oauthCookie, sessionCookie].filter(Boolean).join("; "),
          )
          .query({ state, ...query });
    };
    const identity = (email: string, verified = true) => {
      const code = randomUUID();
      identities.set(code, {
        email,
        verified,
        id: randomInt(2 ** 47),
        sub: randomUUID(),
      });
      return code;
    };
    return {
      app,
      createClient,
      apiSession,
      authorize,
      findSessionCookie,
      identities,
      identity,
      start,
    };
  }

  it("links both providers explicitly and all three methods keep the original user", async () => {
    const { app, apiSession, findSessionCookie, identity, start } =
      await linkingFixture();
    const email = await verified();
    const saved = cookie(await signin(email).expect(200));
    const original = (await apiSession(saved))!.user;
    const originalCount = await database.db
      .select({ users: count() })
      .from(user);
    await app.get("/api/account/methods").expect(401);
    await app
      .get("/api/account/methods")
      .set("Cookie", saved)
      .expect(200, {
        connected: { email: true, google: false, github: false },
        available: { email: true, google: true, github: true },
        recent: true,
        emailVerified: true,
      });
    for (const provider of ["google", "github"] as const) {
      const code = identity(email);
      const implicit = await start(provider);
      const blocked = await implicit({ code })
        .expect(302)
        .expect("Location", origin + "/sign-in?error=oauth");
      expect(findSessionCookie(blocked)).toBeUndefined();

      const explicit = await start(provider, saved);
      await explicit({ code })
        .expect(302)
        .expect("Location", `/account/settings?linked=${provider}`);
      const repeated = await start(provider, saved);
      await repeated({ code })
        .expect(302)
        .expect("Location", `/account/settings?linked=${provider}`);
      const login = await start(provider);
      const result = await login({ code })
        .expect(302)
        .expect("Location", "/onboarding");
      expect(
        (await apiSession(findSessionCookie(result)!))?.user,
      ).toMatchObject({ id: original.id, email, name: original.name });
    }
    const again = cookie(await signin(email).expect(200));
    expect((await apiSession(again))?.user.id).toBe(original.id);
    const result = await app
      .get("/api/account/methods")
      .set("Cookie", saved)
      .expect(200);
    expect(result.body.connected).toEqual({
      email: true,
      google: true,
      github: true,
    });
    expect(await database.db.select({ users: count() }).from(user)).toEqual(
      originalCount,
    );
    expect(
      await database.db
        .select({ provider: account.providerId })
        .from(account)
        .where(eq(account.userId, original.id)),
    ).toHaveLength(3);
    await app
      .post("/api/auth/unlink-account")
      .set("Cookie", saved)
      .set("Origin", origin)
      .send({ providerId: "credential" })
      .expect(404);
  });

  it("rejects unsafe link requests, provider mismatches, ownership conflicts and cancelled or changed sessions", async () => {
    const {
      app,
      createClient,
      apiSession,
      authorize,
      identity,
      identities,
      start,
    } = await linkingFixture();
    const email = await verified();
    const otherEmail = await verified();
    const saved = cookie(await signin(email).expect(200));
    const other = cookie(await signin(otherEmail).expect(200));
    const before = await database.db.select({ users: count() }).from(user);
    const originPath = origin + "/account/settings?link=failed";
    const payload = {
      provider: "google",
      callbackURL: "/account/settings?linked=google",
      errorCallbackURL: "/account/settings?link=failed",
    };
    const malformed = createClient();
    await malformed
      .post("/api/auth/link-social")
      .set("Origin", origin)
      .send(payload)
      .expect((result) => expect([401, 403]).toContain(result.status));
    await malformed
      .post("/api/auth/link-social")
      .set("Cookie", saved)
      .send(payload)
      .expect(403);
    await malformed
      .post("/api/auth/link-social")
      .set("Origin", origin)
      .set("Cookie", saved)
      .send({ ...payload, scopes: ["repo"] })
      .expect(400);
    await malformed
      .post("/api/auth/link-social")
      .set("Origin", origin)
      .set("Cookie", saved)
      .send({ ...payload, callbackURL: "https://example.test/" })
      .expect(400);

    for (const code of [identity(otherEmail), identity(email, false)]) {
      const callback = await start("google", saved);
      await callback({ code })
        .expect(302)
        .expect("Location", originPath + "&feedback=email");
    }
    const cancelled = await start("google", saved);
    await cancelled({
      error: "access_denied",
      error_description: "private details",
    })
      .expect(302)
      .expect("Location", originPath + "&feedback=cancelled");
    const switched = await start("google", saved);
    await switched({ code: identity(email) }, other)
      .expect(302)
      .expect("Location", originPath + "&feedback=expired");
    const wrongProvider = await start("google", saved);
    await wrongProvider({ code: identity(email) }, saved, "github")
      .expect(302)
      .expect("Location", originPath + "&feedback=expired");

    const owner = (await apiSession(other))!.user.id;
    const ownerCode = identity(otherEmail);
    const connectOwner = await start("github", other);
    await connectOwner({ code: ownerCode })
      .expect(302)
      .expect("Location", "/account/settings?linked=github");
    identities.get(ownerCode)!.email = email;
    const collision = await start("github", saved);
    await collision({ code: ownerCode })
      .expect(302)
      .expect("Location", originPath + "&feedback=conflict");

    const expired = await start("github", saved);
    const current = (await apiSession(saved))!;
    await database.db
      .update(session)
      .set({ createdAt: new Date(Date.now() - accountChangeWindowMs - 1000) })
      .where(eq(session.id, current.session.id));
    await expired({ code: identity(email) })
      .expect(302)
      .expect("Location", originPath + "&feedback=expired");
    await authorize("github", saved)
      .expect(403)
      .expect(({ body }) => expect(body.code).toBe("RECENT_SIGN_IN_REQUIRED"));
    const fresh = cookie(await signin(email).expect(200));
    const revoked = await start("github", fresh);
    await app
      .post("/api/auth/sign-out")
      .set("Origin", origin)
      .set("Cookie", fresh)
      .expect(200);
    await revoked({ code: identity(email) })
      .expect(302)
      .expect("Location", originPath);
    expect(await database.db.select({ users: count() }).from(user)).toEqual(
      before,
    );
    const linked = await database.db
      .select({ provider: account.providerId })
      .from(account)
      .where(eq(account.userId, current.user.id));
    expect(linked).toEqual([{ provider: "credential" }]);
    const owned = await database.db
      .select({ userId: account.userId })
      .from(account)
      .where(eq(account.accountId, String(identities.get(ownerCode)!.id)));
    expect(owned).toEqual([{ userId: owner }]);
  });

  it("keeps concurrent and replayed links on a single provider identity", async () => {
    const { apiSession, identity, start } = await linkingFixture();
    const email = await verified();
    const saved = cookie(await signin(email).expect(200));
    const anotherSession = cookie(await signin(email).expect(200));
    const userId = (await apiSession(saved))!.user.id;
    const code = identity(email);
    const switched = await start("github", saved);
    await switched({ code }, anotherSession)
      .expect(302)
      .expect(
        "Location",
        origin + "/account/settings?link=failed&feedback=expired",
      );
    const first = await start("github", saved);
    const second = await start("github", saved);
    const attempts = await Promise.all([first({ code }), second({ code })]);
    expect(
      attempts.some(
        (result) =>
          result.headers.location === "/account/settings?linked=github",
      ),
    ).toBe(true);
    const replay = await first({ code });
    expect(replay.headers.location).not.toBe("/account/settings?linked=github");
    const linked = await database.db
      .select({ provider: account.providerId })
      .from(account)
      .where(eq(account.userId, userId));
    expect(linked.map(({ provider }) => provider).sort()).toEqual([
      "credential",
      "github",
    ]);
  });

  it("keeps authenticated callback failures in Settings and logs only sanitized OAuth failures", async () => {
    const log = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      const { app, identity, start } = await linkingFixture();
      const email = await verified();
      const saved = cookie(await signin(email).expect(200));
      for (const provider of ["google", "github"] as const) {
        const path = `/api/auth/callback/${provider}`;
        await app
          .get(path)
          .set("Cookie", saved)
          .expect(302)
          .expect(
            "Location",
            origin + "/account/settings?link=failed&feedback=expired",
          );
        await app
          .get(path)
          .expect(302)
          .expect("Location", origin + "/sign-in?error=oauth&feedback=expired");

        const ordinary = await start(provider);
        await ordinary({ code: identity(email) })
          .expect(302)
          .expect("Location", origin + "/sign-in?error=oauth");
        const explicit = await start(provider, saved);
        await explicit({ code: identity(email, false) })
          .expect(302)
          .expect(
            "Location",
            origin + "/account/settings?link=failed&feedback=email",
          );
        const approved = await start(provider, saved);
        await approved({ code: identity(email) })
          .expect(302)
          .expect("Location", `/account/settings?linked=${provider}`);
        const rejected = await start(provider, saved);
        await rejected({
          error: "private_provider_value",
          error_description: "private provider description",
        })
          .expect(302)
          .expect("Location", origin + "/account/settings?link=failed");
        const events = log.mock.calls
          .filter(([prefix]) => prefix === "[probu oauth] Callback failed")
          .map(([, event]) => event)
          .filter((event) => event.provider === provider);
        expect(events.map((event) => event.code)).toEqual([
          "state_not_found",
          "state_not_found",
          "account_not_linked",
          "link_email_mismatch",
          "unclassified",
        ]);
        expect(JSON.stringify(events)).not.toContain(email);
        expect(JSON.stringify(events)).not.toContain(saved);
        expect(JSON.stringify(events)).not.toContain("private_provider_value");
        expect(JSON.stringify(events)).not.toContain(
          "private provider description",
        );
      }
    } finally {
      log.mockRestore();
    }
  });

  it("adds a password to a social account only after a matching, single-use confirmation", async () => {
    const { app, apiSession, findSessionCookie, identity, start } =
      await linkingFixture();
    const email = address();
    const code = identity(email);
    const login = await start("google");
    const saved = findSessionCookie(await login({ code }).expect(302))!;
    const userId = (await apiSession(saved))!.user.id;
    const repeat = await start("google");
    const otherSession = findSessionCookie(await repeat({ code }).expect(302))!;
    const requestPassword = (sessionCookie: string) =>
      app
        .post("/api/account/password/request")
        .set("Origin", origin)
        .set("Cookie", sessionCookie)
        .send({});
    const setPassword = (
      sessionCookie: string,
      token: string,
      secret = password,
    ) =>
      app
        .post("/api/account/password")
        .set("Origin", origin)
        .set("Cookie", sessionCookie)
        .send({ token, password: secret });
    await app
      .post("/api/account/password/request")
      .set("Origin", origin)
      .send({})
      .expect(403);
    await requestPassword(saved).expect(200);
    const confirmation = await mail(email, "add-password");
    expect(confirmation.pathname + confirmation.search).toBe(
      "/account/settings",
    );
    const token = new URLSearchParams(confirmation.hash.slice(1)).get(
      "passwordConfirmation",
    )!;
    const proofs = await database.db
      .select({
        identifier: verification.identifier,
        value: verification.value,
      })
      .from(verification);
    expect(proofs.some((proof) => JSON.stringify(proof).includes(token))).toBe(
      false,
    );
    await setPassword(otherSession, token).expect(400, {
      code: "INVALID_TOKEN",
    });
    await setPassword(saved, token, "short").expect(400);
    await setPassword(saved, token, "a".repeat(129)).expect(400);
    const submissions = await Promise.all([
      setPassword(saved, token),
      setPassword(saved, token, nextPassword),
    ]);
    expect(
      submissions.filter((response) => response.status === 200),
    ).toHaveLength(1);
    const selectedPassword =
      submissions[0]!.status === 200 ? password : nextPassword;
    await setPassword(saved, token).expect(409);
    await requestPassword(saved).expect(409);
    const withPassword = cookie(
      await signin(email, selectedPassword).expect(200),
    );
    expect((await apiSession(withPassword))?.user.id).toBe(userId);
    const result = await app
      .get("/api/account/methods")
      .set("Cookie", withPassword)
      .expect(200);
    expect(result.body.connected).toEqual({
      email: true,
      google: true,
      github: false,
    });
  });

  it("declines expired password proofs and proofs from a revoked initiating session", async () => {
    const { app, findSessionCookie, identity, start } = await linkingFixture();
    const email = address();
    const login = await start("google");
    const saved = findSessionCookie(
      await login({ code: identity(email) }).expect(302),
    )!;
    await app
      .post("/api/account/password/request")
      .set("Origin", origin)
      .set("Cookie", saved)
      .send({})
      .expect(200);
    const confirmation = await mail(email, "add-password");
    const token = new URLSearchParams(confirmation.hash.slice(1)).get(
      "passwordConfirmation",
    )!;
    const identifier =
      "probu:add-password:" + createHash("sha256").update(token).digest("hex");
    await database.db
      .update(verification)
      .set({ expiresAt: new Date(Date.now() - 1000) })
      .where(eq(verification.identifier, identifier));
    const submit = () =>
      app
        .post("/api/account/password")
        .set("Origin", origin)
        .set("Cookie", saved)
        .send({ token, password });
    await submit().expect(400, { code: "INVALID_TOKEN" });
    await app
      .post("/api/auth/sign-out")
      .set("Origin", origin)
      .set("Cookie", saved)
      .expect(200);
    await submit().expect(403, { code: "RECENT_SIGN_IN_REQUIRED" });
  });

  it("gates password setup on email delivery and invalidates a failed delivery proof", async () => {
    const { app, findSessionCookie, identity, start } = await linkingFixture(
      async (message) => {
        tokenizedMailbox.push(message);
        throw new Error("Disposable mail delivery failure");
      },
    );
    const email = address();
    const login = await start("google");
    const saved = findSessionCookie(
      await login({ code: identity(email) }).expect(302),
    )!;
    await app
      .post("/api/account/password/request")
      .set("Origin", origin)
      .set("Cookie", saved)
      .send({})
      .expect(503);
    const confirmation = await mail(email, "add-password");
    const token = new URLSearchParams(confirmation.hash.slice(1)).get(
      "passwordConfirmation",
    )!;
    await app
      .post("/api/account/password")
      .set("Origin", origin)
      .set("Cookie", saved)
      .send({ token, password })
      .expect(400, { code: "INVALID_TOKEN" });
    const noMail = await api
      .get("/api/account/methods")
      .set("Cookie", saved)
      .expect(200);
    expect(noMail.body.available.email).toBe(false);
    await api
      .post("/api/account/password/request")
      .set("Origin", origin)
      .set("Cookie", saved)
      .send({})
      .expect(503);
  });
});
