import { parseEnv } from "node:util";
import { vaultName } from "@probu/contracts";
import { ProjectError } from "../projects/service.js";

export function dotenvAssignment(name: string, value: string) {
  if (
    !vaultName.safeParse(name).success ||
    Buffer.byteLength(value) > 4096 ||
    /\0|[\uD800-\uDFFF]/u.test(value)
  )
    throw new ProjectError(400, "VAULT_VALUE_UNSUPPORTED");
  const candidates = [
    ...(!/[\r\n#"'\x60]/.test(value) && value.trim() === value ? [value] : []),
    ...["'", '"', "`"]
      .filter((quote) => !value.includes(quote))
      .map((quote) => quote + value + quote),
  ];
  for (const candidate of candidates) {
    const line = name + "=" + candidate;
    const result = parseEnv(line);
    if (Object.keys(result).length === 1 && result[name] === value) return line;
  }
  throw new ProjectError(400, "VAULT_VALUE_UNSUPPORTED");
}

export function parseVaultDotenv(source: string) {
  if (Buffer.byteLength(source) > 262144 || source.includes("\0"))
    throw new ProjectError(400, "INVALID_VAULT_IMPORT");
  const lines = source.replace(/^\uFEFF/, "").split(/\r?\n/);
  const result: { name: string; value: string; line: number }[] = [];
  for (let index = 0; index < lines.length; index++) {
    let record = lines[index]!;
    const line = index + 1;
    if (/^\s*(?:#.*)?$/.test(record)) continue;
    const header =
      /^[ \t]*(?:export[ \t]+)?([A-Za-z_][A-Za-z0-9_]*)[ \t]*=[ \t]*/.exec(
        record,
      );
    if (!header || !vaultName.safeParse(header[1]).success)
      throw new ProjectError(400, "INVALID_VAULT_IMPORT");
    const name = header[1]!;
    const start = header[0].length;
    const quote = record[start];
    if (quote === "'" || quote === '"' || quote === "`") {
      let end = record.indexOf(quote, start + 1);
      while (end === -1 && ++index < lines.length) {
        const offset = record.length;
        record += "\n" + lines[index];
        end = record.indexOf(quote, offset);
      }
      if (end === -1 || !/^[ \t]*(?:#.*)?$/.test(record.slice(end + 1)))
        throw new ProjectError(400, "INVALID_VAULT_IMPORT");
    }
    const parsed = parseEnv(record);
    if (Object.keys(parsed).length !== 1 || !Object.hasOwn(parsed, name))
      throw new ProjectError(400, "INVALID_VAULT_IMPORT");
    const value = parsed[name]!;
    dotenvAssignment(name, value);
    result.push({ name, value, line });
    if (result.length > 500)
      throw new ProjectError(400, "INVALID_VAULT_IMPORT");
  }
  return result;
}
