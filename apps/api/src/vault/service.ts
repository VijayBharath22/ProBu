import { randomUUID, timingSafeEqual } from "node:crypto";
import { and, asc, desc, eq, gt, inArray, isNull, or, sql } from "drizzle-orm";
import type { VaultCommand } from "@probu/contracts";
import type { Database, Transaction } from "../tasks/provision.js";
import {
  projects,
  projectMemberships,
  session,
  user,
  vaultActivity as events,
  vaultEnvironments as envs,
  vaultKeyState,
  vaultNonces,
  vaultReceipts,
  vaultSecrets as secrets,
  vaultVersions as versions,
} from "../db/schema/index.js";
import { ProjectError } from "../projects/service.js";
import { type Context, type VaultCrypto, vaultUnavailable } from "./crypto.js";
import { dotenvAssignment, parseVaultDotenv } from "./dotenv.js";

type Scope = {
  projectId: string;
  actor: { kind: "human"; id: string; sessionId: string };
};
const missing = () => new ProjectError(404, "NOT_FOUND");
const conflict = (code = "VAULT_CHANGED") => new ProjectError(409, code);
const badImport = () => new ProjectError(400, "INVALID_VAULT_IMPORT");
const activeVersion = or(
  isNull(versions.supersededAt),
  gt(versions.supersededAt, sql`clock_timestamp() - interval '30 days'`),
);
const same = (left: string, right: string) =>
  Buffer.byteLength(left) === Buffer.byteLength(right) &&
  timingSafeEqual(Buffer.from(left), Buffer.from(right));
const versionProjection = {
  number: versions.number,
  actor: user.name,
  at: versions.createdAt,
};
const dto = (row: { number: number; actor: string; at: Date }) => ({
  ...row,
  at: row.at.toISOString(),
});
const createdKey = 1;
const recentMs = 15 * 60 * 1000;

export function vaultService(
  db: Database,
  crypto?: VaultCrypto,
  publish?: (projectId: string) => void,
) {
  async function access(tx: Transaction, scope: Scope, write: boolean) {
    if (scope.actor.kind !== "human" || !scope.actor.sessionId) throw missing();
    const membership = and(
      eq(projectMemberships.projectId, scope.projectId),
      eq(projectMemberships.userId, scope.actor.id),
    );
    const [candidate] = await tx
      .select({ id: projectMemberships.userId })
      .from(projectMemberships)
      .where(membership);
    if (!candidate) throw missing();
    const [project] = await tx
      .select({ id: projects.id })
      .from(projects)
      .where(eq(projects.id, scope.projectId))
      .for(write ? "update" : "share");
    if (!project) throw missing();
    const [current] = await tx
      .select({
        createdAt: session.createdAt,
        now: sql<Date>`clock_timestamp()`.mapWith((value) => new Date(value)),
      })
      .from(projectMemberships)
      .innerJoin(
        session,
        and(
          eq(session.userId, projectMemberships.userId),
          eq(session.id, scope.actor.sessionId),
          gt(session.expiresAt, sql`clock_timestamp() at time zone 'UTC'`),
        ),
      )
      .where(membership)
      .for("share");
    if (!current) throw missing();
    return current;
  }
  async function key(tx: Transaction, initialize: boolean) {
    if (!crypto) throw vaultUnavailable();
    let [record] = await tx
      .select()
      .from(vaultKeyState)
      .where(eq(vaultKeyState.id, createdKey));
    if (!record && initialize) {
      await tx.execute(sql`select pg_advisory_xact_lock(563281417)`);
      [record] = await tx
        .select()
        .from(vaultKeyState)
        .where(eq(vaultKeyState.id, createdKey));
      if (!record) {
        const [encrypted] = await tx
          .select({ number: versions.number })
          .from(versions)
          .limit(1);
        if (encrypted) throw vaultUnavailable();
        [record] = await tx
          .insert(vaultKeyState)
          .values({ id: createdKey, keyId: crypto.keyId })
          .returning();
      }
    }
    if (record?.keyId !== crypto.keyId) throw vaultUnavailable();
    return crypto;
  }
  function run<T>(
    scope: Scope,
    write: boolean,
    work: (
      tx: Transaction,
      clock: Awaited<ReturnType<typeof access>>,
    ) => Promise<T>,
  ) {
    return db.transaction(async (tx) =>
      work(tx, await access(tx, scope, write)),
    );
  }
  async function environment(tx: Transaction, projectId: string, id: string) {
    const [row] = await tx
      .select()
      .from(envs)
      .where(and(eq(envs.projectId, projectId), eq(envs.id, id)));
    if (!row) throw missing();
    return row;
  }
  async function secret(
    tx: Transaction,
    projectId: string,
    environmentId: string,
    id: string,
  ) {
    const [row] = await tx
      .select()
      .from(secrets)
      .where(
        and(
          eq(secrets.projectId, projectId),
          eq(secrets.environmentId, environmentId),
          eq(secrets.id, id),
        ),
      );
    if (!row) throw missing();
    return row;
  }
  async function audit(
    tx: Transaction,
    scope: Scope,
    type: string,
    targetId?: string,
  ) {
    await tx.insert(events).values({
      projectId: scope.projectId,
      actorId: scope.actor.id,
      type,
      targetId,
    });
  }
  const scopeVersion = ({
    projectId,
    environmentId,
    secretId,
  }: Omit<Context, "number">) =>
    and(
      eq(versions.projectId, projectId),
      eq(versions.environmentId, environmentId),
      eq(versions.secretId, secretId),
    );

  async function append(
    tx: Transaction,
    scope: Scope,
    ctx: Context,
    value: string,
    cipher: VaultCrypto,
  ) {
    for (let attempt = 0; attempt < 4; attempt++) {
      const nonce = cipher.nonce();
      const reserved = await tx
        .insert(vaultNonces)
        .values({ keyId: cipher.keyId, nonce })
        .onConflictDoNothing()
        .returning({ keyId: vaultNonces.keyId });
      if (!reserved.length) continue;
      await tx.insert(versions).values({
        ...ctx,
        actorId: scope.actor.id,
        ...cipher.encrypt(ctx, value, nonce),
      });
      return;
    }
    throw vaultUnavailable();
  }
  async function save(
    tx: Transaction,
    scope: Scope,
    env: typeof envs.$inferSelect,
    name: string,
    value: string | undefined,
    cipher: VaultCrypto,
    current?: typeof secrets.$inferSelect,
  ) {
    if (value !== undefined) dotenvAssignment(name, value);
    const { projectId, actor } = scope;
    const names = await tx
      .select({ id: secrets.id, name: secrets.name })
      .from(secrets)
      .where(
        and(
          eq(secrets.projectId, projectId),
          eq(secrets.environmentId, env.id),
        ),
      );
    if (names.some((row) => row.name === name && row.id !== current?.id))
      throw conflict("VAULT_NAME_IN_USE");
    if (!current && names.length >= 250) throw conflict("VAULT_LIMIT");
    const id = current?.id ?? randomUUID();
    const next = current ? current.currentVersion + 1 : 1;
    if (current) {
      await tx
        .update(secrets)
        .set({
          name,
          revision: current.revision + 1,
          updatedBy: actor.id,
          updatedAt: sql`clock_timestamp()`,
          currentVersion: value === undefined ? current.currentVersion : next,
        })
        .where(eq(secrets.id, id));
    } else {
      await tx.insert(secrets).values({
        id,
        projectId,
        environmentId: env.id,
        name,
        createdBy: actor.id,
        updatedBy: actor.id,
      });
    }
    if (value !== undefined) {
      const ctx = {
        projectId,
        environmentId: env.id,
        secretId: id,
        number: next,
      };
      if (current)
        await tx
          .update(versions)
          .set({ supersededAt: sql`clock_timestamp()` })
          .where(
            and(scopeVersion(ctx), eq(versions.number, current.currentVersion)),
          );
      await append(tx, scope, ctx, value, cipher);
      await tx
        .delete(versions)
        .where(and(scopeVersion(ctx), sql`${versions.number} < ${next - 10}`));
    }
  }

  function previewToken(
    cipher: VaultCrypto,
    scope: Scope,
    env: typeof envs.$inferSelect,
    text: string,
    expires: number,
  ) {
    return (
      expires +
      "." +
      cipher.mac(
        "preview",
        JSON.stringify([
          scope.actor.id,
          scope.actor.sessionId,
          scope.projectId,
          env.id,
          env.revision,
          expires,
          text,
        ]),
      )
    );
  }
  return {
    async validateKey() {
      if (!crypto) throw vaultUnavailable();
      await db.transaction(
        async (tx) => {
          const [record] = await tx
            .select({ id: vaultKeyState.id })
            .from(vaultKeyState)
            .where(eq(vaultKeyState.id, createdKey));
          if (record) {
            await key(tx, false);
            return;
          }
          const [encrypted] = await tx
            .select({ number: versions.number })
            .from(versions)
            .limit(1);
          if (encrypted) throw vaultUnavailable();
        },
        { accessMode: "read only" },
      );
    },
    snapshot(scope: Scope) {
      return run(scope, false, async (tx) => {
        await key(tx, true);
        const environments = await tx
          .select({ id: envs.id, name: envs.name, revision: envs.revision })
          .from(envs)
          .where(eq(envs.projectId, scope.projectId))
          .orderBy(asc(envs.createdAt), asc(envs.name));
        const rows = await tx
          .select({
            id: secrets.id,
            environmentId: secrets.environmentId,
            name: secrets.name,
            revision: secrets.revision,
            currentVersion: secrets.currentVersion,
            latest: versionProjection,
          })
          .from(secrets)
          .innerJoin(
            versions,
            and(
              eq(versions.projectId, secrets.projectId),
              eq(versions.environmentId, secrets.environmentId),
              eq(versions.secretId, secrets.id),
              eq(versions.number, secrets.currentVersion),
            ),
          )
          .innerJoin(user, eq(user.id, versions.actorId))
          .where(eq(secrets.projectId, scope.projectId))
          .orderBy(asc(secrets.createdAt), asc(secrets.name));
        return {
          environments,
          variables: rows.map((row) => ({ ...row, latest: dto(row.latest) })),
        };
      });
    },
    history(scope: Scope, environmentId: string, secretId: string) {
      return run(scope, false, async (tx) => {
        await secret(tx, scope.projectId, environmentId, secretId);
        const rows = await tx
          .select(versionProjection)
          .from(versions)
          .innerJoin(user, eq(user.id, versions.actorId))
          .where(
            and(
              scopeVersion({
                projectId: scope.projectId,
                environmentId,
                secretId,
              }),
              activeVersion,
            ),
          )
          .orderBy(desc(versions.number))
          .limit(11);
        return rows.map(dto);
      });
    },
    activity(scope: Scope, before?: Date) {
      return run(scope, false, (tx) =>
        tx
          .select({
            id: events.id,
            type: events.type,
            actor: user.name,
            at: events.at,
            targetId: events.targetId,
          })
          .from(events)
          .innerJoin(user, eq(user.id, events.actorId))
          .where(
            and(
              eq(events.projectId, scope.projectId),
              sql`${events.at} > clock_timestamp() - interval '90 days'`,
              before
                ? sql`${events.at} < ${before.toISOString()}::timestamptz`
                : undefined,
            ),
          )
          .orderBy(desc(events.at), desc(events.id))
          .limit(100),
      );
    },
    reveal(scope: Scope, input: Omit<Context, "projectId">) {
      return run(scope, false, async (tx) => {
        const cipher = await key(tx, false);
        const ctx = { ...input, projectId: scope.projectId };
        const [row] = await tx
          .select()
          .from(versions)
          .where(
            and(
              scopeVersion(ctx),
              eq(versions.number, ctx.number),
              activeVersion,
            ),
          );
        if (!row) throw missing();
        const value = cipher.decrypt(ctx, row);
        await audit(tx, scope, "reveal", ctx.secretId);
        return { value };
      });
    },
    preview(scope: Scope, input: { environmentId: string; text: string }) {
      return run(scope, false, async (tx, clock) => {
        const cipher = await key(tx, true);
        const env = await environment(tx, scope.projectId, input.environmentId);
        const parsed = parseVaultDotenv(input.text);
        const existing = await tx
          .select({ name: secrets.name })
          .from(secrets)
          .where(eq(secrets.environmentId, env.id));
        return {
          token: previewToken(
            cipher,
            scope,
            env,
            input.text,
            clock.now.getTime() + 5 * 60_000,
          ),
          rows: parsed.map(({ name, line }) => ({
            name,
            line,
            conflict: existing.some((row) => row.name === name),
          })),
        };
      });
    },
    async change(scope: Scope, input: VaultCommand) {
      const applied = await run(scope, true, async (tx, clock) => {
        const cipher = await key(tx, true);
        const { projectId, actor } = scope;
        const fingerprint = cipher.mac("receipt", JSON.stringify(input));
        const receiptWhere = and(
          eq(vaultReceipts.projectId, projectId),
          eq(vaultReceipts.actorId, actor.id),
          eq(vaultReceipts.operationId, input.operationId),
        );
        const [receipt] = await tx
          .select()
          .from(vaultReceipts)
          .where(receiptWhere);
        if (
          receipt &&
          clock.now.getTime() - receipt.at.getTime() < 86_400_000
        ) {
          if (fingerprint !== receipt.fingerprint)
            throw conflict("VAULT_OPERATION_CONFLICT");
          return false;
        }
        if (receipt) await tx.delete(vaultReceipts).where(receiptWhere);
        let targetId: string;
        if (input.kind === "createEnvironment") {
          const rows = await tx
            .select({ id: envs.id })
            .from(envs)
            .where(eq(envs.projectId, projectId));
          if (rows.length >= 20) throw conflict("VAULT_LIMIT");
          targetId = randomUUID();
          await tx.insert(envs).values({
            id: targetId,
            projectId,
            name: input.name,
            createdBy: actor.id,
          });
        } else {
          const env = await environment(tx, projectId, input.environmentId);
          targetId = env.id;
          switch (input.kind) {
            case "renameEnvironment":
              if (input.revision !== env.revision) throw conflict();
              await tx
                .update(envs)
                .set({ name: input.name })
                .where(eq(envs.id, env.id));
              break;
            case "deleteEnvironment": {
              if (
                input.revision !== env.revision ||
                input.confirmation !== env.name
              )
                throw conflict();
              const others = await tx
                .select({ id: envs.id })
                .from(envs)
                .where(eq(envs.projectId, projectId))
                .limit(2);
              if (others.length < 2) throw conflict("VAULT_LAST_ENVIRONMENT");
              await tx.delete(envs).where(eq(envs.id, env.id));
              break;
            }
            case "createVariable":
              await save(tx, scope, env, input.name, input.value, cipher);
              break;
            case "updateVariable":
            case "deleteVariable": {
              const current = await secret(
                tx,
                projectId,
                env.id,
                input.secretId,
              );
              targetId = current.id;
              if (input.revision !== current.revision) throw conflict();
              if (input.kind === "updateVariable")
                await save(
                  tx,
                  scope,
                  env,
                  input.name,
                  input.value,
                  cipher,
                  current,
                );
              else await tx.delete(secrets).where(eq(secrets.id, current.id));
              break;
            }
            case "applyImport": {
              const expiry = Number(input.token.split(".")[0]);
              if (
                !Number.isSafeInteger(expiry) ||
                expiry <= clock.now.getTime() ||
                !same(
                  previewToken(cipher, scope, env, input.text, expiry),
                  input.token,
                )
              )
                throw conflict("VAULT_PREVIEW_EXPIRED");
              const parsed = parseVaultDotenv(input.text);
              const selected = parsed.filter((row) =>
                input.lines.includes(row.line),
              );
              if (
                selected.length !== input.lines.length ||
                new Set(selected.map((row) => row.name)).size !==
                  selected.length
              )
                throw badImport();
              const previous = await tx
                .select()
                .from(secrets)
                .where(
                  and(
                    eq(secrets.environmentId, env.id),
                    inArray(
                      secrets.name,
                      selected.map((row) => row.name),
                    ),
                  ),
                );
              for (const row of selected)
                await save(
                  tx,
                  scope,
                  env,
                  row.name,
                  row.value,
                  cipher,
                  previous.find((old) => old.name === row.name),
                );
              break;
            }
          }
          if (input.kind !== "deleteEnvironment")
            await tx
              .update(envs)
              .set({ revision: env.revision + 1 })
              .where(eq(envs.id, env.id));
        }
        await audit(tx, scope, input.kind, targetId);
        await tx.insert(vaultReceipts).values({
          projectId,
          actorId: actor.id,
          operationId: input.operationId,
          fingerprint,
        });
        return true;
      }).catch((error: unknown) => {
        if (error instanceof ProjectError) throw error;
        if (
          typeof error === "object" &&
          error &&
          "cause" in error &&
          typeof error.cause === "object" &&
          error.cause &&
          "code" in error.cause &&
          error.cause.code === "23505"
        )
          throw conflict("VAULT_NAME_IN_USE");
        throw error;
      });
      if (applied) publish?.(scope.projectId);
    },
    export(
      scope: Scope,
      input: { environmentId: string; examples: boolean },
      passwordProofAt?: Date,
    ) {
      return run(scope, false, async (tx, clock) => {
        await environment(tx, scope.projectId, input.environmentId);
        const age =
          clock.now.getTime() -
          Math.max(clock.createdAt.getTime(), passwordProofAt?.getTime() ?? 0);
        if (
          !input.examples &&
          (!Number.isFinite(age) || age < -5_000 || age >= recentMs)
        )
          throw new ProjectError(403, "VAULT_RECENT_SIGN_IN_REQUIRED");
        const filter = and(
          eq(secrets.projectId, scope.projectId),
          eq(secrets.environmentId, input.environmentId),
        );
        let lines: string[];
        if (input.examples) {
          const names = await tx
            .select({ name: secrets.name })
            .from(secrets)
            .where(filter)
            .orderBy(asc(secrets.name));
          lines = names.map(({ name }) => name + "=");
        } else {
          const cipher = await key(tx, false);
          const rows = await tx
            .select({ name: secrets.name, envelope: versions })
            .from(secrets)
            .innerJoin(
              versions,
              and(
                eq(versions.projectId, secrets.projectId),
                eq(versions.environmentId, secrets.environmentId),
                eq(versions.secretId, secrets.id),
                eq(versions.number, secrets.currentVersion),
              ),
            )
            .where(filter)
            .orderBy(asc(secrets.name));
          lines = rows.map(({ name, envelope }) =>
            dotenvAssignment(name, cipher.decrypt(envelope, envelope)),
          );
        }
        await audit(
          tx,
          scope,
          input.examples ? "exportExample" : "export",
          input.environmentId,
        );
        return lines.length ? lines.join("\n") + "\n" : "";
      });
    },
    async cleanup() {
      await db.transaction(async (tx) => {
        await tx.execute(
          sql`delete from vault_secret_versions where ctid in (select ctid from vault_secret_versions where superseded_at <= clock_timestamp() - interval '30 days' limit 500 for update skip locked)`,
        );
        await tx.execute(
          sql`delete from vault_activity where ctid in (select ctid from vault_activity where at <= clock_timestamp() - interval '90 days' limit 500 for update skip locked)`,
        );
        await tx.execute(
          sql`delete from vault_mutation_receipts where ctid in (select ctid from vault_mutation_receipts where at <= clock_timestamp() - interval '24 hours' limit 500 for update skip locked)`,
        );
      });
    },
  };
}
