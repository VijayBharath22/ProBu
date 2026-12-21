import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  createSecretKey,
  hkdfSync,
  randomBytes,
} from "node:crypto";
import { constants } from "node:fs";
import { open } from "node:fs/promises";
import { ProjectError } from "../projects/service.js";

export const vaultUnavailable = () =>
  new ProjectError(503, "VAULT_UNAVAILABLE");

export async function readVaultKey(path: string | undefined) {
  if (!path) return;
  try {
    const file = await open(
      path,
      constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
    );
    try {
      const stat = await file.stat();
      if (
        !stat.isFile() ||
        (stat.mode & 0o077) !== 0 ||
        stat.uid !== process.getuid?.() ||
        stat.size !== 32
      )
        throw vaultUnavailable();
      const key = await file.readFile();
      try {
        return vaultCrypto(key);
      } finally {
        key.fill(0);
      }
    } finally {
      await file.close();
    }
  } catch {
    return undefined;
  }
}

export function readVaultEnvironmentKey(value: string) {
  const raw = Buffer.from(value, "base64");
  try {
    if (raw.length !== 32 || raw.toString("base64") !== value)
      throw new Error("PROBU_VAULT_KEY_BASE64 must encode exactly 32 bytes.");
    return vaultCrypto(raw);
  } finally {
    raw.fill(0);
  }
}

export type Context = {
  projectId: string;
  environmentId: string;
  secretId: string;
  number: number;
};
export type Envelope = {
  format: number;
  keyId: string;
  nonce: Buffer;
  tag: Buffer;
  ciphertext: Buffer;
};

export function vaultCrypto(raw: Buffer) {
  if (raw.length !== 32) throw vaultUnavailable();
  const key = createSecretKey(raw);
  const keyId = createHash("sha256")
    .update("probu:vault:key-id:v1\0")
    .update(raw)
    .digest("hex");
  const derive = (purpose: string) =>
    createSecretKey(
      Buffer.from(hkdfSync("sha256", raw, "", `probu:vault:${purpose}:v1`, 32)),
    );
  const previewKey = derive("preview");
  const receiptKey = derive("receipt");
  function aad(context: Context) {
    return Buffer.from(
      JSON.stringify([
        "probu:vault:envelope:v1",
        keyId,
        context.projectId,
        context.environmentId,
        context.secretId,
        context.number,
      ]),
    );
  }
  return {
    keyId,
    nonce: () => randomBytes(12),
    mac(purpose: "preview" | "receipt", input: string) {
      return createHmac(
        "sha256",
        purpose === "preview" ? previewKey : receiptKey,
      )
        .update(input)
        .digest("base64url");
    },
    encrypt(context: Context, value: string, nonce: Buffer): Envelope {
      const cipher = createCipheriv("aes-256-gcm", key, nonce, {
        authTagLength: 16,
      });
      cipher.setAAD(aad(context));
      const ciphertext = Buffer.concat([
        cipher.update(value, "utf8"),
        cipher.final(),
      ]);
      return { format: 1, keyId, nonce, tag: cipher.getAuthTag(), ciphertext };
    },
    decrypt(context: Context, envelope: Envelope) {
      if (
        envelope.format !== 1 ||
        envelope.keyId !== keyId ||
        envelope.nonce.length !== 12 ||
        envelope.tag.length !== 16
      )
        throw vaultUnavailable();
      let block: Buffer | undefined;
      let final: Buffer | undefined;
      try {
        const cipher = createDecipheriv("aes-256-gcm", key, envelope.nonce, {
          authTagLength: 16,
        });
        cipher.setAAD(aad(context));
        cipher.setAuthTag(envelope.tag);
        block = cipher.update(envelope.ciphertext);
        final = cipher.final();
        return block.toString("utf8") + final.toString("utf8");
      } catch {
        throw vaultUnavailable();
      } finally {
        block?.fill(0);
        final?.fill(0);
      }
    },
  };
}
export type VaultCrypto = ReturnType<typeof vaultCrypto>;
