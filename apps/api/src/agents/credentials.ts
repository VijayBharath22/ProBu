import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { crc32 } from "node:zlib";

const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const format =
  /^probu_agt_([A-Z2-7]{16})_([A-Za-z0-9_-]{43})([A-Za-z0-9_-]{6})$/;

function checksum(value: string) {
  const bytes = Buffer.alloc(4);
  bytes.writeUInt32BE(crc32(value));
  return bytes.toString("base64url");
}

const hash = (secret: string) => createHash("sha256").update(secret).digest();

export function newAgentCredential() {
  const publicId = Array.from(
    randomBytes(16),
    (byte) => alphabet[byte & 31],
  ).join("");
  const secret = randomBytes(32).toString("base64url");
  const prefix = `probu_agt_${publicId}_${secret}`;
  return {
    publicId,
    secretHash: hash(secret),
    token: prefix + checksum(prefix),
  };
}

export function parseAgentCredential(token: string) {
  const parts = format.exec(token);
  if (!parts || checksum(token.slice(0, -6)) !== parts[3]) return null;
  return { publicId: parts[1]!, secretHash: hash(parts[2]!) };
}

export function matchesAgentCredential(actual: Buffer, expected: Buffer) {
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}
