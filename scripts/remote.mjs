/* global AbortSignal, fetch */
import console from "node:console";
import process from "node:process";
import { execFileSync, spawnSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import {
  lstatSync,
  mkdirSync,
  readFileSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { resolve } from "node:path";
import { fileURLToPath, URL } from "node:url";
import { parseEnv } from "node:util";
import { setTimeout as delay } from "node:timers/promises";

const root = fileURLToPath(new URL("../", import.meta.url));
const remoteConfig = resolve(root, ".env.remote");
const uid = process.getuid();
const account = process.env.XDG_RUNTIME_DIR ?? `/run/user/${uid}`;
const workspace = createHash("sha256").update(root).digest("hex").slice(0, 12);
const runtime = resolve(account, `probu-remote-${workspace}`);
const stateFile = resolve(runtime, "session.json");
const unitPrefix = `probu-remote-${uid}-${workspace}`;
const appUnit = unitPrefix + "-app.service";
const funnelUnit = unitPrefix + "-funnel.service";
const tailscale = "/usr/bin/tailscale";
const target = "http://127.0.0.1:43114";

function output(command, args) {
  return execFileSync(command, args, {
    encoding: "utf8",
    timeout: 8000,
    stdio: ["ignore", "pipe", "pipe"],
  });
}

function consoleCommand(command, args) {
  execFileSync(command, args, { stdio: "inherit" });
}

function ready(unit) {
  const options = [
    "show",
    unit,
    "--property=LoadState,ActiveState,Description",
  ];
  let value;
  try {
    value = output("systemctl", options);
  } catch (error) {
    if (
      typeof error.stdout !== "string" ||
      !error.stdout.includes("LoadState=not-found")
    )
      throw error;
    value = error.stdout;
  }
  return parseEnv(value);
}

function configuration() {
  return JSON.parse(output(tailscale, ["serve", "status", "--json"]));
}

function configurations(config) {
  return [config, ...Object.values(config.Foreground ?? {})];
}

function portInUse(config) {
  return configurations(config).some(
    (entry) =>
      entry.TCP?.["443"] ||
      Object.keys(entry.Web ?? {}).some((address) =>
        address.endsWith(":443"),
      ) ||
      Object.entries(entry.AllowFunnel ?? {}).some(
        ([address, enabled]) => enabled && address.endsWith(":443"),
      ),
  );
}

function configuredFunnel(config, origin) {
  const address = new URL(origin).hostname + ":443";
  return configurations(config).some(
    (entry) =>
      entry.AllowFunnel?.[address] === true &&
      entry.Web?.[address]?.Handlers?.["/"]?.Proxy === target,
  );
}

function configuredOrigin() {
  let raw;
  try {
    raw = parseEnv(readFileSync(remoteConfig, "utf8")).PROBU_REMOTE_ORIGIN;
  } catch (error) {
    if (error.code === "ENOENT")
      throw new Error(
        "Set PROBU_REMOTE_ORIGIN in .env.remote. See the README.",
        { cause: error },
      );
    throw error;
  }
  if (!/^https:\/\/[a-z0-9-]+\.[a-z0-9-]+\.ts\.net$/.test(raw ?? ""))
    throw new Error(
      "PROBU_REMOTE_ORIGIN must be the exact HTTPS Tailscale hostname without a port or path.",
    );
  return raw;
}

function checkTailnet(origin) {
  const status = JSON.parse(output(tailscale, ["status", "--json"]));
  const dns = status.Self?.DNSName?.replace(/\.$/, "");
  if (
    status.BackendState !== "Running" ||
    status.Self?.Online !== true ||
    `https://${dns}` !== origin
  )
    throw new Error(
      "Tailscale must be online with the hostname configured in .env.remote.",
    );
  if (!status.CertDomains?.includes(dns))
    throw new Error(
      "Enable HTTPS Certificates in the Tailscale DNS console before starting. See the README.",
    );
  const capabilities = [
    ...(status.Self.Capabilities ?? []),
    ...Object.keys(status.Self.CapMap ?? {}),
  ];
  if (
    !capabilities.some((value) =>
      /^https:\/\/tailscale\.com\/cap\/funnel(?:[?-]|$)/.test(value),
    )
  )
    throw new Error(
      "Funnel permission is missing. Enable HTTPS and grant Funnel on the tailnet before starting. See the README.",
    );
}

function checkDatabase() {
  let pooled, direct;
  try {
    const env = parseEnv(readFileSync(resolve(root, "apps/api/.env"), "utf8"));
    pooled = new URL(env.DATABASE_URL);
    direct = new URL(env.DATABASE_URL_DIRECT);
  } catch {
    throw new Error(
      "Configure the existing Neon ProBu-dev pooled and direct URLs in apps/api/.env.",
    );
  }
  if (
    !/-pooler\..*\.neon\.tech$/.test(pooled.hostname) ||
    pooled.hostname.replace("-pooler.", ".") !== direct.hostname ||
    pooled.pathname !== direct.pathname
  ) {
    throw new Error(
      "The pooled and direct Neon development targets in apps/api/.env do not match.",
    );
  }
}

function readState() {
  try {
    const state = JSON.parse(readFileSync(stateFile, "utf8"));
    if (
      !/^[0-9a-f-]{36}$/.test(state.id) ||
      !/^https:\/\/[a-z0-9-]+\.[a-z0-9-]+\.ts\.net$/.test(state.origin)
    )
      throw new Error(
        "Remote session state is invalid. Inspect the two ProBu remote units before removing it.",
      );
    return state;
  } catch (error) {
    if (error.code === "ENOENT") return undefined;
    throw error;
  }
}

function description(state, unit) {
  return `ProBu remote ${unit === appUnit ? "app" : "Funnel"} ${state.id}`;
}

function ownedStatus(state, unit) {
  const data = ready(unit);
  return data.LoadState === "not-found"
    ? "inactive"
    : data.Description === description(state, unit)
      ? data.ActiveState
      : "foreign";
}

async function waitFor(probe, failure, ms = 15000) {
  const deadline = Date.now() + ms;
  do {
    if (await probe()) return;
    await delay(250);
  } while (Date.now() < deadline);
  throw new Error(failure);
}

async function stop(state) {
  if (!state) {
    console.log("No ProBu remote session recorded.");
    return;
  }
  for (const unit of [funnelUnit, appUnit]) {
    const status = ownedStatus(state, unit);
    if (status === "foreign")
      throw new Error(
        `Refusing to stop ${unit}: its ownership marker differs.`,
      );
    if (status !== "inactive")
      consoleCommand("sudo", ["systemctl", "stop", unit]);
    if (unit === funnelUnit)
      await waitFor(
        () => !configuredFunnel(configuration(), state.origin),
        "The ProBu Funnel is still present. Inspect tailscale serve status before retrying.",
        5000,
      );
  }
  unlinkSync(stateFile);
  console.log("ProBu remote app and Funnel are stopped.");
}

async function start() {
  if (readState())
    throw new Error(
      "A ProBu remote session is recorded. Run pnpm remote:status or pnpm remote:stop first.",
    );
  const origin = configuredOrigin();
  checkTailnet(origin);
  checkDatabase();
  if (portInUse(configuration()))
    throw new Error(
      "Tailscale port 443 already has a binding. Existing services were left alone.",
    );
  for (const unit of [appUnit, funnelUnit])
    if (ready(unit).LoadState !== "not-found")
      throw new Error(`System unit already exists: ${unit}`);
  consoleCommand("pnpm", ["build"]);
  consoleCommand("sudo", ["-v"]);
  const state = { id: randomUUID(), origin };
  writeFileSync(stateFile, JSON.stringify(state), { flag: "wx", mode: 0o600 });

  try {
    consoleCommand("sudo", [
      "systemd-run",
      "--collect",
      "--unit=" + appUnit,
      "--description=" + description(state, appUnit),
      "--property=Type=exec",
      "--uid=" + uid,
      "--working-directory=" + resolve(root, "apps/api"),
      "--setenv=HOME=" + homedir(),
      "--setenv=NODE_ENV=production",
      "--setenv=PROBU_REMOTE_TEST=1",
      "--setenv=PORT=43114",
      "--setenv=BETTER_AUTH_URL=" + origin,
      process.execPath,
      "--env-file=.env",
      "dist/index.js",
    ]);
    await waitFor(async () => {
      if (ownedStatus(state, appUnit) !== "active")
        throw new Error(
          `Remote app stopped during startup. Inspect sudo journalctl -u ${appUnit}.`,
        );
      try {
        const response = await fetch(target + "/api/auth-capabilities", {
          signal: AbortSignal.timeout(1000),
        });
        return response.ok && (await response.json()).remoteGoogleOnly === true;
      } catch {
        return false;
      }
    }, "Remote app did not become ready on loopback.");
    if (portInUse(configuration()))
      throw new Error(
        "A Tailscale binding on port 443 appeared during startup.",
      );
    consoleCommand("sudo", [
      "systemd-run",
      "--collect",
      "--unit=" + funnelUnit,
      "--description=" + description(state, funnelUnit),
      "--property=Type=exec",
      "--property=BindsTo=" + appUnit,
      "--property=After=" + appUnit,
      tailscale,
      "funnel",
      "--https=443",
      target,
    ]);
    await waitFor(() => {
      if (ownedStatus(state, funnelUnit) !== "active")
        throw new Error(
          `Funnel stopped during startup. Inspect sudo journalctl -u ${funnelUnit}.`,
        );
      return configuredFunnel(configuration(), origin);
    }, "Tailscale did not report the expected foreground Funnel.");
    console.log(`Remote testing is enabled at ${origin}`);
    console.log(
      "Run pnpm remote:stop to close access. First-time public DNS can take a few minutes.",
    );
  } catch (error) {
    try {
      await stop(state);
    } catch (cleanup) {
      console.error(cleanup.message);
    }
    throw error;
  }
}

function status() {
  const state = readState();
  if (!state) {
    console.log("ProBu remote testing is stopped.");
    return;
  }
  console.log(`URL: ${state.origin}`);
  console.log(`App: ${ownedStatus(state, appUnit)}`);
  console.log(
    `Funnel: ${configuredFunnel(configuration(), state.origin) ? "public binding present" : "off"}`,
  );
}

async function main() {
  const [action, locked] = process.argv.slice(2);
  if (!["start", "stop", "status"].includes(action))
    throw new Error("Use pnpm remote:start, remote:stop, or remote:status.");
  if (!uid || lstatSync(account).uid !== uid)
    throw new Error("Run remote testing as the logged-in desktop user.");
  mkdirSync(runtime, { mode: 0o700, recursive: true });
  const dir = lstatSync(runtime);
  if (!dir.isDirectory() || dir.uid !== uid || dir.mode & 0o077)
    throw new Error(
      "The ProBu runtime directory must be private and owned by the desktop user.",
    );
  if (!locked) {
    const result = spawnSync(
      "flock",
      [
        "--nonblock",
        "--no-fork",
        resolve(runtime, "lock"),
        process.execPath,
        fileURLToPath(import.meta.url),
        action,
        "--locked",
      ],
      { stdio: "inherit" },
    );
    if (result.error) throw result.error;
    process.exitCode = result.status ?? 1;
    return;
  }
  if (action === "start") await start();
  else if (action === "stop") await stop(readState());
  else status();
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
